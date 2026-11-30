"""Existing-data read-only parity and SQL execution checks, not HTTP acceptance."""
import json
from datetime import datetime, timezone

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, connection, transaction

from operations.keop_read_acceptance import collect


class Command(BaseCommand):
    help = "Compare optimized institution read projections with independent references on existing local PostgreSQL."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirm-local", action="store_true")

    def handle(self, *args, **options):
        if not options["confirm_local"]:
            raise CommandError("Verify the intended local database, then supply --confirm-local.")
        if connection.vendor != "postgresql" or not settings.DEBUG:
            raise CommandError("Require local DEBUG PostgreSQL.")
        if str(connection.settings_dict.get("HOST") or "").lower() not in (
            "", "localhost", "127.0.0.1", "::1",
        ):
            raise CommandError("Refusing non-loopback database configuration.")
        try:
            if connection.in_atomic_block or not connection.get_autocommit():
                raise CommandError("Run outside an existing transaction.")
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                    cursor.execute("SET LOCAL statement_timeout = '5s'")
                    cursor.execute("SET LOCAL lock_timeout = '1s'")
                report = collect(connection)
        except (DatabaseError, ValueError, TypeError, KeyError, AttributeError):
            raise CommandError("Acceptance report unavailable. Check local schema, database health or diagnostic timeout.") from None
        self.stdout.write(json.dumps({
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "scope": "existing_local_postgresql_read_projection_only",
            "read_only": True,
            **report,
        }, indent=2, allow_nan=False))
        if report["status"] != "PASS":
            raise CommandError("Read projection acceptance " + report["status"] + "; review aggregate evidence.")
