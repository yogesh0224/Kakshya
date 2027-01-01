"""Optional rolling sign-in limits for verified, dedicated school egress addresses."""
import hashlib
import hmac
import secrets

from django.conf import settings
from django.core.cache import caches
from django.core.cache.backends.redis import RedisCache
from rest_framework.exceptions import APIException, Throttled
from rest_framework.throttling import ScopedRateThrottle


class Unavailable(APIException):
    status_code = 503
    default_detail = "Sign-in is temporarily unavailable. Please try again later."
    default_code = "sign_in_unavailable"


# Count every admission for 60s. Until a login succeeds it also occupies
# a normal attempt slot. Redis TIME keeps workers on a common clock.
RESERVE = """
local clock = redis.call('TIME')
local now = clock[1] * 1000 + math.floor(clock[2] / 1000)
local wait = 0
for i, key in ipairs(KEYS) do
    redis.call('ZREMRANGEBYSCORE', key, '-inf', now - 60000)
    if redis.call('ZCARD', key) >= tonumber(ARGV[i]) then
        local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
        wait = math.max(wait, math.ceil((tonumber(oldest[2]) + 60000 - now) / 1000))
    end
end
if wait > 0 then return wait end
for _, key in ipairs(KEYS) do
    redis.call('ZADD', key, now, ARGV[3])
    redis.call('EXPIRE', key, 61)
end
return 0
"""


def reserve(address, maximum):
    backend = caches["default"]
    if not isinstance(backend, RedisCache):
        raise Unavailable()
    digest = hmac.new(settings.SECRET_KEY.encode(), address.encode(), hashlib.sha256).hexdigest()
    prefix = "school-login:v1:{" + digest + "}:"
    pending, total = [backend.make_and_validate_key(prefix + label) for label in ("pending", "total")]
    # Use the same Django RedisCache primary adapter as classroom_access.
    client = backend._cache.get_client(pending, write=True)
    token = secrets.token_hex(16)
    wait = client.eval(RESERVE, 2, pending, total, maximum, 2 * maximum, token)
    if type(wait) is not int or not 0 <= wait <= 60:
        raise Unavailable()
    if wait:
        raise Throttled(wait=wait)
    return client, pending, token


class LoginThrottle(ScopedRateThrottle):
    def allow_request(self, request, view):
        address = getattr(request, "kakshya_verified_client_ip", None)
        if request.method != "POST" or address not in settings.KAKSHYA_SCHOOL_LOGIN_IPS:
            return super().allow_request(request, view)
        try:
            self.scope = view.throttle_scope
            maximum, seconds = self.parse_rate(self.get_rate())
            if seconds != 60 or not 1 <= maximum <= 120:
                raise Unavailable()
            request.school_reservation = reserve(address, maximum)
        except Throttled:
            raise
        except Exception:
            raise Unavailable() from None
        return True


def finish_success(request):
    reservation = getattr(request, "school_reservation", None)
    if reservation:
        client, key, token = reservation
        try:
            client.zrem(key, token)
        except Exception:
            # Preserve the completed login. The outstanding slot expires.
            pass
