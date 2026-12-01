"""Django/DRF adapter for the classroom attempt budget."""
from django.core.cache import caches
from django.core.cache.backends.locmem import LocMemCache
from django.core.cache.backends.redis import RedisCache
from rest_framework.exceptions import APIException, Throttled

from .attempt_budget import BudgetUnavailable, reserve_local, reserve_redis


class AttemptBudgetUnavailable(APIException):
    status_code = 503
    default_detail = "Classroom access temporarily unavailable. Try again later."
    default_code = "classroom_attempt_budget_unavailable"


class AttemptBudgetThrottle(Throttled):
    pass


class AttemptBudgetResponseMixin:
    def handle_exception(self, exc):
        response = super().handle_exception(exc)
        if isinstance(exc, (AttemptBudgetUnavailable, AttemptBudgetThrottle)):
            response["Cache-Control"] = "private, no-store"
            response["Pragma"] = "no-cache"
        return response


def count_attempt(key, maximum, seconds=900):
    try:
        if type(maximum) is not int or maximum < 1:
            raise BudgetUnavailable("Invalid attempt limit.")
        backend = caches["default"]
        if isinstance(backend, RedisCache):
            # Django 5.2 RedisCache adapter: reuse its exact key namespace and
            # configured primary connection/pool. _cache/get_client are private
            # Django internals; revalidate this adapter on Django upgrades.
            redis_key = backend.make_and_validate_key(key)
            client = backend._cache.get_client(redis_key, write=True)
            count = reserve_redis(client, redis_key, seconds)
        elif isinstance(backend, LocMemCache):
            # Existing local development/test backend. Production lobby settings
            # require Redis; this does not provide distributed enforcement.
            count = reserve_local(backend, key, seconds)
        else:
            raise BudgetUnavailable("Unsupported attempt cache.")
    except Exception:
        # A missing, malformed, denied or unreachable counter cannot grant an
        # attempt. Do not expose Redis URLs, key names or exception text.
        raise AttemptBudgetUnavailable() from None
    if count > maximum:
        raise AttemptBudgetThrottle(detail="Try again later.")
