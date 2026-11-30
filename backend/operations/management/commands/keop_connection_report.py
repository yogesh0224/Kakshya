"""Aggregate existing local PostgreSQL client counts; no connection tuning."""
import json
from datetime import datetime, timezone

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, connection, transaction

from operations.keop_connection_budget import collect, scenario


class Command(BaseCommand):
    help = "Read-only local PostgreSQL connection inventory and optional direct-sync capacity scenario."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirm-local", action="store_true")
        for name in ("replicas", "workers", "threads", "rollout-extra-replicas",
                     "other-clients", "safety-headroom"):
            parser.add_argument("--" + name, type=int, default=None)

    def handle(self, *args, **options):
        if not options["confirm_local"]:
            raise CommandError("Verify your intended local database, then supply --confirm-local.")
        if connection.vendor != "postgresql" or not settings.DEBUG:
            raise CommandError("Require local DEBUG PostgreSQL.")
        if str(connection.settings_dict.get("HOST") or "").lower() not in (
            "", "localhost", "127.0.0.1", "::1",
        ):
            raise CommandError("Refusing non-loopback database configuration.")
        names = ("replicas", "workers", "threads", "rollout_extra_replicas",
                 "other_clients", "safety_headroom")
        supplied = {name: options[name] for name in names if options[name] is not None}
        if supplied:
            if len(supplied) != len(names):
                raise CommandError("Supply all six scenario values, or none.")
            try:
                scenario(0, **supplied)
            except ValueError as error:
                raise CommandError(str(error)) from None
        try:
            if connection.in_atomic_block or not connection.get_autocommit():
                raise CommandError("Run outside an existing transaction.")
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                    cursor.execute("SET LOCAL statement_timeout = '5s'")
                    cursor.execute("SET LOCAL lock_timeout = '1s'")
                    result = collect(cursor)
            modeled = scenario(result["ordinary_connection_ceiling"], **supplied) if supplied else None
        except (DatabaseError, ValueError, TypeError):
            raise CommandError("Connection report unavailable; check local database health or statistics access.") from None
        self.stdout.write(json.dumps({
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "scope": "existing_local_postgresql",
            "read_only": True,
            "statement_timeout_ms": 5000,
            "lock_timeout_ms": 1000,
            "connection_max_age_seconds": connection.settings_dict.get("CONN_MAX_AGE", 0),
            "connection_health_checks": bool(connection.settings_dict.get("CONN_HEALTH_CHECKS", False)),
            **result,
            "scenario": modeled,
        }, indent=2, allow_nan=False))
