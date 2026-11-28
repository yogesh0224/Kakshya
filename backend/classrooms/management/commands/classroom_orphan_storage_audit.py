"""Read-only local Library candidate audit, not a cleanup or deletion tool."""
import os
import stat
from datetime import timedelta
from pathlib import Path

from django.core.files.storage import FileSystemStorage, storages
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q
from django.utils import timezone

from classrooms.models import Resource, ResourceAsset

SCAN_PREFIXES = ("resource-assets", "private/pptx-rendered")


def is_link_or_reparse(info):
    # Windows junctions and other reparse points must not expand our scope.
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0)
        & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    )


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
        inspected = entries = recent = errors = links = 0
        old_files = {}
        file_limit = entry_limit = False
        pending = []

        # Check every component of each fixed prefix. Checking only the
        # final directory would miss a symlink/junction in its parent.
        for prefix in reversed(SCAN_PREFIXES):
            directory = root
            try:
                for component in Path(prefix).parts:
                    directory = directory / component
                    info = directory.lstat()
                    if is_link_or_reparse(info):
                        links += 1
                        break
                    if not stat.S_ISDIR(info.st_mode):
                        break
                else:
                    pending.append(directory)
            except FileNotFoundError:
                continue
            except OSError:
                errors += 1

        while pending and not (file_limit or entry_limit):
            directory = pending.pop()
            try:
                info = directory.lstat()
                if is_link_or_reparse(info):
                    links += 1
                    continue
                if not stat.S_ISDIR(info.st_mode):
                    errors += 1
                    continue
                with os.scandir(directory) as children:
                    for child in children:
                        if entries >= entries_limit:
                            entry_limit = True
                            break
                        entries += 1
                        try:
                            info = child.stat(follow_symlinks=False)
                        except OSError:
                            errors += 1
                            continue
                        if is_link_or_reparse(info):
                            links += 1
                            continue
                        if stat.S_ISDIR(info.st_mode):
                            pending.append(Path(child.path))
                            continue
                        if not stat.S_ISREG(info.st_mode):
                            continue
                        if inspected >= limit:
                            file_limit = True
                            break
                        inspected += 1
                        if info.st_mtime > cutoff:
                            recent += 1
                            continue
                        key = Path(child.path).relative_to(root).as_posix()
                        old_files[key] = info.st_size
            except OSError:
                errors += 1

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
