"""CI-only acceptance check: one Redis throttle budget shared by separate workers.

This checks the real anonymous class lookup HTTP endpoint, not just Redis ping.
It deliberately submits no class code, so successful unthrottled requests return
400 without reading or changing classroom records. Each request runs in a
fresh Python/Django process; the third must see the same shared limit (429).

Run only in a disposable environment with KAKSHYA_REDIS_URL configured.
"""

import os
import subprocess
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "kakshya.settings")

import django  # noqa: E402

django.setup()

from django.conf import settings  # noqa: E402
from django.core.cache import cache  # noqa: E402
from rest_framework.test import APIClient  # noqa: E402
from rest_framework.throttling import ScopedRateThrottle  # noqa: E402


def check_redis_configuration():
    expected = "django.core.cache.backends.redis.RedisCache"
    actual = settings.CACHES["default"]["BACKEND"]
    if not os.environ.get("KAKSHYA_REDIS_URL") or actual != expected:
        raise RuntimeError(
            "Shared-cache smoke test requires explicit RedisCache configuration; "
            f"got {actual!r}"
        )
    if settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["class_lookup"] != "2/min":
        raise RuntimeError("CI must set KAKSHYA_CLASS_LOOKUP_RATE=2/min")


def request_lookup(ip, expected_status):
    # Anonymous + missing code exercises the real DRF throttle before the
    # view validation branch. This has no database mutations.
    response = APIClient().get(
        "/api/classes/lookup/",
        REMOTE_ADDR=ip,
        HTTP_HOST="127.0.0.1",
    )
    actual = response.status_code
    if actual != expected_status:
        raise AssertionError(
            f"Anonymous lookup for {ip}: expected {expected_status}, got {actual}. "
            f"Body: {response.content[:400]!r}"
        )
    print(f"Worker PID {os.getpid()}: class lookup returned {actual}", flush=True)


def run_worker(ip, expected):
    subprocess.run(
        [sys.executable, __file__, "--request", ip, str(expected)],
        check=True,
        env=os.environ.copy(),
        timeout=25,
    )


def main():
    check_redis_configuration()
    if len(sys.argv) == 4 and sys.argv[1] == "--request":
        request_lookup(sys.argv[2], int(sys.argv[3]))
        return
    if len(sys.argv) != 1:
        raise SystemExit("Usage: redis_throttle_smoke.py [--request IP STATUS]")

    # Per-run TEST-NET IPs avoid collisions even when two CI jobs overlap.
    offset = uuid.uuid4().int % 220 + 1
    limited_ip = f"198.51.100.{offset}"
    independent_ip = f"203.0.113.{offset}"
    scope = "class_lookup"
    keys = [
        ScopedRateThrottle.cache_format % {"scope": scope, "ident": ip}
        for ip in (limited_ip, independent_ip)
    ]

    # Remove only keys belonging to this test; never cache.clear() Redis.
    for key in keys:
        cache.delete(key)
    try:
        # Each call starts a distinct Django worker process. If throttles use
        # per-process LocMemCache, the third request incorrectly returns 400.
        run_worker(limited_ip, 400)
        run_worker(limited_ip, 400)
        run_worker(limited_ip, 429)
        # A separate source IP should retain its independent allowance.
        run_worker(independent_ip, 400)
        print("PASS: independent Django workers share Redis class lookup throttling")
    finally:
        for key in keys:
            cache.delete(key)


if __name__ == "__main__":
    main()
