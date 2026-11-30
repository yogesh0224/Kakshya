"""Existing local database and optional local referenced file accounting."""
import json
from datetime import datetime, timezone
from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage, storages
from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, connection, transaction

from operations.keop_storage_reconciliation import collect_database, summarize_local_assets


class Command(BaseCommand):
    help = "Read-only aggregate storage reconciliation; no object reads or cleanup."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirm-local", action="store_true")
        parser.add_argument("--local-files", action="store_true",
                            help="Inspect referenced file lengths on trusted local FileSystemStorage only.")

    def handle(self, *args, **options):
        if not options["confirm_local"]:
            raise CommandError("Verify the intended local database and storage before supplying --confirm-local.")
        if connection.vendor != "postgresql" or not settings.DEBUG:
            raise CommandError("Require local DEBUG PostgreSQL.")
        if str(connection.settings_dict.get("HOST") or "").lower() not in (
            "", "localhost", "127.0.0.1", "::1",
        ):
            raise CommandError("Refusing non-loopback database configuration.")
        root = None
        if options["local_files"]:
            # Reject provider backends before constructing a remote storage.
            if settings.STORAGES.get("default", {}).get("BACKEND") != (
                "django.core.files.storage.FileSystemStorage"
            ):
                raise CommandError("Local file accounting requires local FileSystemStorage.")
            storage = storages["default"]
            if not isinstance(storage, FileSystemStorage):
                raise CommandError("Local file accounting requires local FileSystemStorage.")
            try:
                root = Path(storage.location).resolve(strict=True)
                if not root.is_dir():
                    raise OSError()
            except (OSError, RuntimeError, ValueError):
                raise CommandError("Local storage root unavailable.") from None
        try:
            if connection.in_atomic_block or not connection.get_autocommit():
                raise CommandError("Run outside an existing transaction.")
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                    cursor.execute("SET LOCAL statement_timeout = '5s'")
                    cursor.execute("SET LOCAL lock_timeout = '1s'")
                    report, assets = collect_database(cursor)
            files = (
                summarize_local_assets(assets, root, report["asset_metadata"]["asset_rows"])
                if root is not None else {"status": "NOT_MEASURED"}
            )
        except (DatabaseError, ValueError, TypeError, KeyError, OSError, AttributeError):
            raise CommandError("Storage report unavailable; check local schema, database health or diagnostic limits.") from None
        self.stdout.write(json.dumps({
            "observed_at_utc": datetime.now(timezone.utc).isoformat(),
            "scope": "existing_local_postgresql",
            "read_only": True,
            **report,
            "local_referenced_files": files,
            "not_measured": ["provider_billing", "object_versions", "backup_storage",
                             "orphan_objects", "legacy_resource_files", "egress"],
        }, indent=2, allow_nan=False))
