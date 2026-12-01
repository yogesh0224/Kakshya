"""Offline integration of real Django cache types and DRF response mapping."""
from unittest.mock import patch

import django
from django.conf import settings

settings.configure(
    SECRET_KEY="offline-adapter-only-not-a-runtime-secret",
    INSTALLED_APPS=[],
    DATABASES={"default": {"ENGINE": "django.db.backends.dummy"}},
    CACHES={"default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "offline-attempt-adapter",
    }},
    REST_FRAMEWORK={"UNAUTHENTICATED_USER": None},
)
django.setup()

from django.core.cache import caches
from django.test.utils import override_settings
from rest_framework.response import Response
from rest_framework.test import APIRequestFactory
from rest_framework.views import APIView

from classroom_access.attempt_throttle import AttemptBudgetResponseMixin, count_attempt
from kakshya.redis_policy import matches_redis_options, redis_options
from redis.exceptions import TimeoutError as RedisTimeoutError


class Probe(AttemptBudgetResponseMixin, APIView):
    authentication_classes = []
    permission_classes = []
    throttle_classes = []

    def post(self, request):
        count_attempt("offline-synthetic", 2, seconds=60)
        return Response({"accepted": True})


def request():
    return Probe.as_view()(APIRequestFactory().post("/synthetic/", {}))


def require_error(response, status):
    if response.status_code != status or response.get("Cache-Control") != "private, no-store":
        raise RuntimeError("Attempt adapter error contract changed.")
    if response.get("Pragma") != "no-cache":
        raise RuntimeError("Attempt adapter cache-control contract changed.")


def main():
    if request().status_code != 200 or request().status_code != 200:
        raise RuntimeError("Local attempt allowance failed.")
    require_error(request(), 429)

    with override_settings(CACHES={"default": {
        "BACKEND": "django.core.cache.backends.dummy.DummyCache",
    }}):
        require_error(request(), 503)

    with override_settings(CACHES={"default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": "redis://127.0.0.1:1/0",
        "KEY_PREFIX": "offline-prefix",
        "VERSION": 3,
        "OPTIONS": redis_options(),
    }}):
        backend = caches["default"]
        key = backend.make_and_validate_key("offline-synthetic")
        # Construct the real pool/connection without calling connect. This
        # checks Django's OPTIONS propagation through pinned redis-py.
        actual = backend._cache.get_client(key, write=True)
        connection = actual.connection_pool.make_connection()
        assert connection.socket_connect_timeout == 2
        assert connection.socket_timeout == 2
        assert connection.retry.get_retries() == 0
        assert matches_redis_options(redis_options())
        from unittest.mock import Mock
        operation = Mock(side_effect=RedisTimeoutError("synthetic"))
        try:
            connection.retry.call_with_retry(operation, lambda _: None)
        except RedisTimeoutError:
            operation.assert_called_once_with()
        else:
            raise RuntimeError("Redis transport retried or swallowed an ambiguous failure.")
        connection.disconnect()
        actual.close()
        print("PASS_OFFLINE_REDIS_CLIENT_POLICY")
        with patch.object(backend._cache, "get_client") as get_client:
            client = get_client.return_value
            client.eval.return_value = 1
            if request().status_code != 200:
                raise RuntimeError("Redis adapter rejected valid reservation.")
            get_client.assert_called_once_with(key, write=True)
            from classroom_access.attempt_budget import REDIS_RESERVE
            client.eval.assert_called_once_with(REDIS_RESERVE, 1, key, 60)
            client.eval.return_value = 3
            require_error(request(), 429)
            client.eval.return_value = -1
            require_error(request(), 503)
            client.eval.side_effect = TimeoutError("private-test-sentinel")
            response = request()
            require_error(response, 503)
            if "private-test-sentinel" in str(response.data):
                raise RuntimeError("Attempt adapter leaked exception text.")
    print("PASS_OFFLINE_ATTEMPT_ADAPTER: local, namespace/primary Redis mock, 429/503/no-store; no database or live Redis.")

    # Real Django HttpResponse and request factory, no URLconf/ORM needed.
    from django.http import HttpResponse
    from kakshya.api_timing import ApiTimingMiddleware
    with override_settings(KAKSHYA_API_TIMING_LOG_ENABLED=True,
                           KAKSHYA_API_BENCHMARK_SQL_ENABLED=False):
        req = APIRequestFactory().post("/api/synthetic/", {})
        expected = HttpResponse(b"unchanged")
        with patch("kakshya.api_timing.route_template", return_value="/api/auth/login/"), \
                patch("kakshya.api_timing.logger.info", side_effect=OSError("synthetic sink")):
            if ApiTimingMiddleware(lambda _: expected)(req) is not expected:
                raise RuntimeError("Telemetry changed the response.")
            def fail(_):
                raise RuntimeError("original-synthetic-error")
            try:
                ApiTimingMiddleware(fail)(req)
            except RuntimeError as exc:
                if str(exc) != "original-synthetic-error":
                    raise
            else:
                raise RuntimeError("Telemetry masked the application exception.")
        with patch("kakshya.api_timing.route_template", return_value="/api/classroom-access/shifts/<uuid:shift_id>/teaching/memory/"), \
                patch("kakshya.api_timing.logger.info") as log:
            ApiTimingMiddleware(lambda _: expected)(req)
            import json
            event = json.loads(log.call_args.args[1])
            if event["workload"] != "board_checkpoint" or event["status"] != 200:
                raise RuntimeError("Core telemetry classification failed.")
    print("PASS_OFFLINE_API_TIMING_ISOLATION")


if __name__ == "__main__":
    main()
