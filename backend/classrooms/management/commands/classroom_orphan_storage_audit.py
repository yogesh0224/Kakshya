"""Bounded, read-only scan of likely orphaned LOCAL Kakshya Library objects.

This intentionally has no deletion option. Neither a missing ResourceAsset
row nor a snapshot projection is proof that an object can safely be erased:
legacy imports, backups, ongoing uploads and other references need review.
Only scan Kakshya-owned original and rendered Library subtrees, never MEDIA_ROOT
at large. S3-compatible buckets require separate, provider-specific inventory.
"""
import os
from datetime import timedelta
from pathlib import Path

from django.core.files.storage import FileSystemStorage, storages
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q
from django.utils import timezone

from classrooms.models import ResourceAsset


# No user-controlled arbitrary prefix or storage bucket traversal.
SCAN_PREFIXES = ("resource-assets", "private/pptx-rendered")


class Command(BaseCommand):
    help = "Read-only candidate orphan report for bounded local Library directories."

    def add_arguments(self, parser):
        parser.add_argument(
            "--max-files", type=int, default=1000,
            help="Maximum scanned files across both directories (1-10000).",
        )
        parser.add_argument(
            "--min-age-hours", type=int, default=48,
            help="Ignore files newer than this many hours (48-8760).",
        )

    def handle(self, *args, **options):
        limit = options["max_files"]
        hours = options["min_age_hours"]
        if not 1 <= limit <= 10_000:
            raise CommandError("--max-files must be between 1 and 10000.")
        if not 48 <= hours <= 8760:
            raise CommandError("--min-age-hours must be between 48 and 8760.")

        storage = storages["default"]
        if not isinstance(storage, FileSystemStorage):
            raise CommandError(
                "This report supports local FileSystemStorage only; "
                "use a reviewed provider-specific inventory for S3."
            )
        root = Path(storage.location).resolve()
        cutoff = (timezone.now() - timedelta(hours=hours)).timestamp()
        inspected = 0
        seen_recent = 0
        old_files = {}
        reached_limit = False

        for prefix in SCAN_PREFIXES:
            directory = root / prefix
            # Do not follow symlinks, including a linked top-level subtree.
            if directory.is_symlink():
                continue
            if not directory.is_dir():
                continue
            for current_dir, dirs, filenames in os.walk(directory, followlinks=False):
                dirs[:] = [d for d in dirs if not (Path(current_dir) / d).is_symlink()]
                for filename in filenames:
                    path = Path(current_dir) / filename
                    if path.is_symlink() or not path.is_file():
                        continue
                    if inspected >= limit:
                        reached_limit = True
                        break
                    inspected += 1
                    try:
                        info = path.stat()
                    except OSError:
                        continue
                    if info.st_mtime > cutoff:
                        seen_recent += 1
                        continue
                    storage_key = path.relative_to(root).as_posix()
                    old_files[storage_key] = info.st_size
                if reached_limit:
                    break
            if reached_limit:
                break

        # This bounded query checks metadata still pointing to scanned
        # objects, including imported/legacy assets sharing physical keys.
        references = set()
        if old_files:
            for original, rendered in ResourceAsset.objects.filter(
                Q(file__in=old_files) | Q(rendered_pdf__in=old_files)
            ).values_list("file", "rendered_pdf").iterator(chunk_size=500):
                if original in old_files:
                    references.add(original)
                if rendered in old_files:
                    references.add(rendered)

        candidates = set(old_files).difference(references)
        self.stdout.write("Kakshya local Library reconciliation — READ ONLY")
        self.stdout.write(f"Inspected files: {inspected}")
        self.stdout.write(f"Recent files skipped: {seen_recent}")
        self.stdout.write(f"Old files with ResourceAsset references: {len(references)}")
        self.stdout.write(f"Potential orphan candidates: {len(candidates)}")
        self.stdout.write(
            f"Potential candidate bytes: {sum(old_files[name] for name in candidates)}"
        )
        self.stdout.write(f"Scan truncated at --max-files: {'yes' if reached_limit else 'no'}")
        self.stdout.write(
            "No file keys, paths, filenames or content shown; nothing deleted. "
            "Candidates are NOT proof that deletion is safe. Review historical "
            "Class Memory, ongoing uploads and backups before any cleanup design."
        )
