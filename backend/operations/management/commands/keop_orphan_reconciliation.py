"""Read-only bounded local file and historical-reference reconciliation."""
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage, storages
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

from classrooms.management.commands.classroom_orphan_storage_audit import find_direct_references
from classrooms.memory_references import resource_in_committed_snapshot
from classrooms.models import Resource
from classrooms.orphan_reconciliation import scan_old_files, summarize_candidates
from operations.keop_local_acceptance import local_postgres_config
from operations.keop_history_reconciliation import (
    DEFAULT_SNAPSHOT_LIMIT, MAX_SNAPSHOT_LIMIT, PAGE_SIZE, PAIR_LIMIT,
    HISTORY_PAGE_SQL, reconcile_history,
)
from operations.keop_memory_growth import MAX_TEXT_BYTES


class Command(BaseCommand):
    help = "Read-only local orphan candidates and bounded Class Memory reference review; never cleanup."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirm-local", action="store_true")
        parser.add_argument("--max-files", type=int, default=1000)
        parser.add_argument("--max-entries", type=int, default=50000)
        parser.add_argument("--min-age-hours", type=int, default=48)
        parser.add_argument("--max-snapshots", type=int, default=DEFAULT_SNAPSHOT_LIMIT)

    def handle(self, *args, **options):
        if not options["confirm_local"] or not settings.DEBUG or not local_postgres_config(
                settings.DATABASES["default"], os.environ):
            raise CommandError("Require confirmed existing local DEBUG PostgreSQL; no tunnel or override.")
        if settings.STORAGES.get("default", {}).get("BACKEND") != "django.core.files.storage.FileSystemStorage":
            raise CommandError("Require trusted existing local FileSystemStorage.")
        limit, entries_limit, hours = (options[key] for key in ("max_files", "max_entries", "min_age_hours"))
        if not 1 <= limit <= 10000 or not 1 <= entries_limit <= 100000 or not 48 <= hours <= 8760:
            raise CommandError("Invalid file, entry or age bounds.")
        max_snapshots = options["max_snapshots"]
        if not 1 <= max_snapshots <= MAX_SNAPSHOT_LIMIT:
            raise CommandError("Invalid snapshot limit.")
        now = datetime.now(timezone.utc)
        try:
            storage = storages["default"]
            if not isinstance(storage, FileSystemStorage):
                raise ValueError()
            root = Path(storage.location).resolve(strict=True)
            if not root.is_dir():
                raise ValueError()
            # Filesystem and database observations are not one atomic snapshot.
            old_files, scan = scan_old_files(root, (now - timedelta(hours=hours)).timestamp(),
                                             limit, entries_limit)
            if connection.in_atomic_block or not connection.get_autocommit():
                raise ValueError()
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                    cursor.execute("SET LOCAL statement_timeout = '5s'")
                    cursor.execute("SET LOCAL lock_timeout = '1s'")
                    cursor.execute("SELECT COUNT(*) FROM teaching_classmemory")
                    total = int(cursor.fetchone()[0])
                def read_page(offset, limit):
                    with connection.cursor() as cursor:
                        cursor.execute(HISTORY_PAGE_SQL, (limit, offset, MAX_TEXT_BYTES))
                        return cursor.fetchall()
                asset_refs, legacy_refs = find_direct_references(old_files)
                history = reconcile_history(
                    total, read_page,
                    lambda ids: {str(row.pk): row for row in Resource.objects.filter(pk__in=ids)
                                 .select_related("asset")},
                    resource_in_committed_snapshot, max_snapshots=max_snapshots,
                )
            report = summarize_candidates(old_files, asset_refs, legacy_refs, scan, history)
        except Exception:
            raise CommandError("Reconciliation incomplete; inspect local configuration and diagnostic bounds.") from None
        self.stdout.write(json.dumps({
            "observed_at_utc": now.isoformat(),
            "scope": "bounded_local_file_metadata_and_known_historical_resource_ids",
            "read_only": True,
            "minimum_age_hours": hours,
            "limits": {"files": limit, "entries": entries_limit, "snapshots": max_snapshots,
                       "history_page_size": PAGE_SIZE, "snapshot_text_bytes": MAX_TEXT_BYTES,
                       "class_resource_pairs": PAIR_LIMIT},
            **report,
        }, indent=2, allow_nan=False))
