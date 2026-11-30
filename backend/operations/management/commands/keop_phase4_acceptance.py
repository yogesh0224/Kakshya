"""Read-only bounded local storage/reference acceptance."""
import json
from datetime import datetime, timezone
from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage, storages
from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, connection, transaction

from operations.keop_storage_acceptance import collect


class Command(BaseCommand):
    help = "Reconcile existing original assets, quota receipts and recent historical references; no mutations."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirm-local", action="store_true")

    def handle(self, *args, **options):
        if not options["confirm_local"]:
            raise CommandError("Verify your intended local database and media root, then supply --confirm-local.")
        if connection.vendor != "postgresql" or not settings.DEBUG:
            raise CommandError("Require local DEBUG PostgreSQL.")
        if str(connection.settings_dict.get("HOST") or "").lower() not in (
            "", "localhost", "127.0.0.1", "::1",
        ):
            raise CommandError("Refusing non-loopback database configuration.")
        if settings.STORAGES.get("default", {}).get("BACKEND") != (
            "django.core.files.storage.FileSystemStorage"
        ):
            raise CommandError("Require trusted local FileSystemStorage.")
        try:
            storage = storages["default"]
            if not isinstance(storage, FileSystemStorage):
                raise CommandError("Require trusted local FileSystemStorage.")
            root = Path(storage.location).resolve(strict=True)
            if not root.is_dir():
                raise CommandError("Local media root unavailable.")
            if connection.in_atomic_block or not connection.get_autocommit():
                raise CommandError("Run outside an existing transaction.")
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                    cursor.execute("SET LOCAL statement_timeout = '5s'")
                    cursor.execute("SET LOCAL lock_timeout = '1s'")
                report = collect(connection, root, settings.KAKSHYA_TEACHER_ASSET_QUOTA_BYTES)
        except (DatabaseError, OSError, RuntimeError, ValueError, TypeError, KeyError, AttributeError):
            raise CommandError("Storage acceptance unavailable; check local schema, storage and diagnostic limits.") from None
        self.stdout.write(json.dumps({
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "scope": "existing_local_postgresql_and_referenced_local_file_metadata",
            "read_only": True,
            **report,
        }, indent=2, allow_nan=False))
        if report["status"] != "PASS_BOUNDED_BASELINE":
            raise CommandError("Storage baseline " + report["status"] + "; review aggregate evidence.")
