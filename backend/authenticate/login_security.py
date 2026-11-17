"""Conservative login abuse budget for one identifier on one network address.

The existing DRF auth_login throttle covers IP-wide traffic. This extra gate
returns a throttle response after repeated failed passwords from that pair.
A correct password must never be blocked by another caller's failures.
Use Django's shared default cache in a multi-worker deployment.
"""
import hashlib
import hmac

from django.conf import settings
from django.core.cache import cache
from rest_framework.exceptions import Throttled


LOGIN_PAIR_MAX_REQUESTS = 12
LOGIN_PAIR_WINDOW_SECONDS = 300


def record_failed_login_attempt(*, identifier, remote_addr):
    # Do not store account names or addresses in the cache key. The HMAC key
    # is server-only; a low-entropy username cannot be guessed from its digest.
    normalized = identifier.strip().casefold()
    network_address = str(remote_addr or "unknown")[:128]
    raw = (normalized + "\x00" + network_address).encode("utf-8")
    key = "auth:login-pair:v1:" + hmac.new(
        settings.SECRET_KEY.encode("utf-8"), raw, hashlib.sha256,
    ).hexdigest()
    if cache.add(key, 1, timeout=LOGIN_PAIR_WINDOW_SECONDS):
        return
    try:
        attempts = cache.incr(key)
    except ValueError:
        # Eviction or expiry between add and increment; restart the window.
        cache.add(key, 1, timeout=LOGIN_PAIR_WINDOW_SECONDS)
        return
    if attempts > LOGIN_PAIR_MAX_REQUESTS:
        raise Throttled(detail="Too many failed sign-in attempts. Try again shortly.")
