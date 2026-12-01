"""Configuration-only by default; explicit local Redis INFO opt-in."""
import json
from datetime import datetime, timezone

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from kakshya.redis_policy import matches_redis_options, redis_options, supported_redis_url

from operations.keop_cache_report import (
    REDIS_BACKEND, cache_configuration, collect_info, local_redis_url,
)


class Command(BaseCommand):
    help = "Sanitized cache configuration and optional existing local Redis INFO; no key operations."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--redis", action="store_true",
                            help="Read three INFO sections from the existing local Redis.")
        parser.add_argument("--confirm-local", action="store_true")

    def handle(self, *args, **options):
        config = settings.CACHES.get("default", {})
        backend = config.get("BACKEND")
        report = {
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "configuration": cache_configuration(
                backend, getattr(settings, "KAKSHYA_CLASSROOM_LOBBY_ENABLED", False), settings.DEBUG,
            ),
            "redis": {"status": "NOT_REQUESTED"},
        }
        report["configuration"]["bounded_client_policy_configured"] = (
            backend == REDIS_BACKEND
            and supported_redis_url(config.get("LOCATION"))
            and matches_redis_options(config.get("OPTIONS"))
        )
        if options["redis"]:
            if not options["confirm_local"] or not settings.DEBUG:
                raise CommandError("Verify the intended local Redis target; require DEBUG and --confirm-local.")
            if backend != REDIS_BACKEND:
                report["redis"] = {"status": "NOT_CONFIGURED"}
            else:
                location = config.get("LOCATION")
                if (not local_redis_url(location) or not supported_redis_url(location)
                        or not matches_redis_options(config.get("OPTIONS"))):
                    raise CommandError("Require one supported loopback Redis URL and application client policy.")
                client = None
                try:
                    from redis import Redis
                    client = Redis.from_url(location, **redis_options(), decode_responses=True)
                    report["redis"] = collect_info(client)
                except Exception:
                    report["redis"] = {"status": "UNAVAILABLE"}
                finally:
                    if client is not None:
                        try:
                            client.close()
                        except Exception:
                            pass
        self.stdout.write(json.dumps(report, indent=2, allow_nan=False))
        if report["redis"]["status"] in ("PARTIAL_OR_UNAVAILABLE", "UNAVAILABLE"):
            raise CommandError("Redis INFO incomplete; review aggregate coverage without changing permissions.")
