"""Bounded local read-only repetition sample and optional synthetic matrix."""
import json
from datetime import datetime, timezone

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, connection, transaction

from operations.keop_memory_growth import collect, synthetic_matrix


class Command(BaseCommand):
    help = "Measure repeated stroke tokens in recent Class Memories without rewriting history."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirm-local", action="store_true")
        parser.add_argument("--synthetic", action="store_true",
                            help="Include nine bounded in-memory synthetic cases; no database fixtures.")

    def handle(self, *args, **options):
        if not options["confirm_local"]:
            raise CommandError("Verify your intended local database and supply --confirm-local.")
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
                    result = collect(cursor)
            matrix = synthetic_matrix() if options["synthetic"] else []
        except (DatabaseError, ValueError, TypeError, KeyError, RecursionError, OverflowError):
            raise CommandError("Memory growth report unavailable; check local schema and diagnostic limits.") from None
        self.stdout.write(json.dumps({
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "read_only": True,
            "local_sample": result,
            "synthetic_cases": matrix,
            "interpretation": "Repeated exact stroke tokens, not removable bytes or PostgreSQL savings.",
        }, indent=2, allow_nan=False))
