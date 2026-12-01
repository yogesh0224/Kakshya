"""Explicit opt-in probe of an existing local Redis using expiring synthetic keys."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
from uuid import uuid4

from django.conf import settings
from django.core.cache import caches
from django.core.management.base import BaseCommand, CommandError
from django.test.utils import override_settings

from classroom_access.attempt_throttle import (
    AttemptBudgetThrottle, AttemptBudgetUnavailable, count_attempt,
)
from operations.keop_cache_report import REDIS_BACKEND, local_redis_url


def attempt(key, maximum=5):
    try:
        count_attempt(key, maximum, seconds=60)
        return "allowed"
    except AttemptBudgetThrottle:
        return "limited"
    except AttemptBudgetUnavailable:
        return "unavailable"


def probe():
    # The override namespace is unique to this run. Only three known keys;
    # every key expires naturally even if the command is interrupted.
    key = "concurrent"
    backend = caches["default"]
    if attempt(key) != "allowed":
        raise RuntimeError("Initial reservation failed.")
    namespaced = backend.make_and_validate_key(key)
    client = backend._cache.get_client(namespaced, write=True)
    ttl_before = client.pttl(namespaced)
    with ThreadPoolExecutor(max_workers=8) as executor:
        outcomes = list(executor.map(lambda _: attempt(key), range(31)))
    outcomes.insert(0, "allowed")
    ttl_after = client.pttl(namespaced)
    count = backend.get(key)
    independent = attempt("independent")
    backend.set("malformed", "synthetic-not-an-integer", timeout=60)
    malformed = attempt("malformed")
    return {
        "attempts": len(outcomes),
        "allowed": outcomes.count("allowed"),
        "limited": outcomes.count("limited"),
        "unavailable": outcomes.count("unavailable"),
        "counter_exact": type(count) is int and count == 32,
        "expiry_preserved": 0 < ttl_after <= ttl_before <= 60000,
        "independent_budget_allowed": independent == "allowed",
        "malformed_budget_refused": malformed == "unavailable",
        "malformed_value_preserved": backend.get("malformed") == "synthetic-not-an-integer",
    }


def passed(report):
    return (
        report["attempts"] == 32
        and report["allowed"] == 5
        and report["limited"] == 27
        and report["unavailable"] == 0
        and all(report[name] is True for name in (
            "counter_exact", "expiry_preserved", "independent_budget_allowed",
            "malformed_budget_refused", "malformed_value_preserved",
        ))
    )


class Command(BaseCommand):
    help = "Verify classroom atomic attempt counters on existing local Redis (synthetic expiring keys)."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirm-local", action="store_true",
                            help="Confirm intended existing local Redis, no tunnel or production target.")

    def handle(self, *args, **options):
        config = settings.CACHES.get("default", {})
        report = {
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "status": "HOLD",
            "scope": "synthetic_local_redis_concurrent_threads_only",
            "release_status": "HOLD",
        }
        def finish(reason):
            report["reason"] = reason
            self.stdout.write(json.dumps(report, indent=2, allow_nan=False))
            if report["status"] != "PASS_SYNTHETIC_REDIS_ATTEMPTS_ONLY":
                raise CommandError("Redis attempt acceptance incomplete; no production approval.")

        if not options["confirm_local"] or not settings.DEBUG:
            return finish("Require DEBUG and explicit confirmation of intended local Redis.")
        if config.get("BACKEND") != REDIS_BACKEND:
            return finish("Existing default cache is not configured as Redis.")
        location = config.get("LOCATION")
        if not local_redis_url(location) or config.get("OPTIONS"):
            return finish("Require one explicit loopback Redis URL without query overrides or custom options.")
        try:
            from redis.backoff import NoBackoff
            from redis.retry import Retry

            # Same local endpoint and Django RedisCache implementation, isolated
            # per-run key prefix and bounded network timeouts. No host config edits.
            with override_settings(
                CACHES={"default": {
                    "BACKEND": REDIS_BACKEND, "LOCATION": location,
                    "KEY_PREFIX": "keop-atomic-probe-" + uuid4().hex,
                    "OPTIONS": {
                        "socket_connect_timeout": 2, "socket_timeout": 2,
                        "retry": Retry(NoBackoff(), 0),
                    },
                }},
            ):
                # No ORM or application records are accessed in this probe.
                report["checks"] = probe()
            if passed(report["checks"]):
                report["status"] = "PASS_SYNTHETIC_REDIS_ATTEMPTS_ONLY"
        except Exception:
            # Never echo endpoint, credentials, key names or exception contents.
            return finish("Probe unavailable or incomplete.")
        return finish("Synthetic concurrent attempt checks only; no HTTP/DB/presence or release certification.")
