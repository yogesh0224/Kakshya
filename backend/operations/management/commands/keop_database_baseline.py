"""Existing local PostgreSQL measurement only; never create a test database."""
import json
from datetime import datetime, timezone

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, connection, transaction

from operations.keop_db_baseline import collect


class Command(BaseCommand):
    help = "Read-only Class Memory volume and estimated SQL plans on the confirmed existing local PostgreSQL."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirm-local", action="store_true",
                            help="Confirm the configured default DB is the intended existing local database.")

    def handle(self, *args, **options):
        if not options["confirm_local"]:
            raise CommandError("Verify your local database target, then supply --confirm-local.")
        if connection.vendor != "postgresql" or not settings.DEBUG:
            raise CommandError("This diagnostic requires local DEBUG PostgreSQL configuration.")
        if str(connection.settings_dict.get("HOST") or "").lower() not in (
            "", "localhost", "127.0.0.1", "::1",
        ):
            raise CommandError("Refusing non-loopback database configuration.")
        if connection.in_atomic_block or not connection.get_autocommit():
            raise CommandError("Run outside an existing transaction.")
        try:
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                    cursor.execute("SET LOCAL statement_timeout = '5s'")
                    cursor.execute("SET LOCAL lock_timeout = '1s'")
                    result = collect(cursor)
        except (DatabaseError, ValueError, KeyError, TypeError, IndexError):
            # Driver error detail or a raw plan can expose identifiers.
            raise CommandError("Baseline unavailable: check schema, local DB health, or diagnostic timeout. No partial report.") from None
        self.stdout.write(json.dumps({
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "scope": "existing_local_postgresql",
            "read_only": True,
            "plan_mode": "estimated_only",
            "statement_timeout_ms": 5000,
            "lock_timeout_ms": 1000,
            **result,
        }, indent=2, allow_nan=False))
