"""Read-only local Library candidate audit, not a cleanup or deletion tool."""
from datetime import timedelta
from pathlib import Path

from django.core.files.storage import FileSystemStorage, storages
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q
from django.utils import timezone

from classrooms.models import Resource, ResourceAsset

from classrooms.orphan_reconciliation import scan_old_files


def find_direct_references(old_files):
    # Chunk both sides of OR to stay below SQLite's parameter limit and
    # avoid a huge IN expression. Include direct legacy resource keys.
    asset_refs = set()
    legacy_refs = set()
    keys = list(old_files)
    for offset in range(0, len(keys), 200):
        batch = keys[offset:offset + 200]
        batch_set = set(batch)
        rows = ResourceAsset.objects.filter(
            Q(file__in=batch) | Q(rendered_pdf__in=batch)
        ).values_list("file", "rendered_pdf")
        for original, rendered in rows.iterator(chunk_size=200):
            asset_refs.update(batch_set.intersection((original, rendered)))
        legacy_refs.update(Resource.objects.filter(storage_key__in=batch)
                           .values_list("storage_key", flat=True).iterator(chunk_size=200))

    return asset_refs, legacy_refs


class Command(BaseCommand):
    help = "Read-only candidate orphan report for bounded local Library directories."

    def add_arguments(self, parser):
        parser.add_argument("--max-files", type=int, default=1000,
                            help="Maximum inspected regular files (1-10000).")
        parser.add_argument("--max-entries", type=int, default=50000,
                            help="Maximum directory entries visited, including links (1-100000).")
        parser.add_argument("--min-age-hours", type=int, default=48,
                            help="Ignore files newer than this many hours (48-8760).")

    def handle(self, *args, **options):
        limit = options["max_files"]
        entries_limit = options["max_entries"]
        hours = options["min_age_hours"]
        if not 1 <= limit <= 10000:
            raise CommandError("--max-files must be between 1 and 10000.")
        if not 1 <= entries_limit <= 100000:
            raise CommandError("--max-entries must be between 1 and 100000.")
        if not 48 <= hours <= 8760:
            raise CommandError("--min-age-hours must be between 48 and 8760.")

        storage = storages["default"]
        if not isinstance(storage, FileSystemStorage):
            raise CommandError("This report supports local FileSystemStorage only; "
                               "use a reviewed provider-specific inventory for S3.")
        root = Path(storage.location).resolve()
        cutoff = (timezone.now() - timedelta(hours=hours)).timestamp()
        old_files, scan = scan_old_files(root, cutoff, limit, entries_limit)
        inspected, entries, recent = (scan[k] for k in ("inspected", "entries", "recent"))
        errors, links, file_limit, entry_limit = (scan[k] for k in ("errors", "links", "file_limit", "entry_limit"))
        asset_refs, legacy_refs = find_direct_references(old_files)
        candidates = set(old_files) - asset_refs - legacy_refs
        self.stdout.write("Kakshya local Library reconciliation — READ ONLY")
        self.stdout.write(f"Inspected files: {inspected}")
        self.stdout.write(f"Directory entries visited: {entries}")
        self.stdout.write(f"Recent files skipped: {recent}")
        self.stdout.write(f"Links/reparse points skipped: {links}")
        self.stdout.write(f"Unreadable or changed entries: {errors}")
        self.stdout.write(f"Old files with ResourceAsset references: {len(asset_refs)}")
        self.stdout.write(f"Old files with legacy Resource storage keys: {len(legacy_refs)}")
        self.stdout.write(f"Potential orphan candidates: {len(candidates)}")
        self.stdout.write(f"Potential candidate bytes: {sum(old_files[key] for key in candidates)}")
        self.stdout.write(f"Scan truncated at --max-files: {'yes' if file_limit else 'no'}")
        self.stdout.write(f"Scan truncated at --max-entries: {'yes' if entry_limit else 'no'}")
        if errors or links or file_limit or entry_limit:
            self.stdout.write("Partial scan: skipped, unreadable or unvisited entries are not classified.")
        self.stdout.write("No file keys, paths, filenames or content shown; nothing deleted. "
                          "Candidates are NOT proof that deletion is safe. Review historical "
                          "Class Memory, ongoing uploads and backups before any cleanup design.")
