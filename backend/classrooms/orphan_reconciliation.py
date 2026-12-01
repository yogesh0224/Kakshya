"""Bounded local metadata scan; no Django, content reads or cleanup."""
import os
import stat
from pathlib import Path

SCAN_PREFIXES = ("resource-assets", "private/pptx-rendered")


def is_link_or_reparse(info):
    # Windows junctions and other reparse points must not expand our scope.
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0)
        & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    )



def scan_old_files(root, cutoff, limit, entries_limit):
    """Return private in-process key map and aggregate coverage; quiet trusted root only."""
    if (type(limit) is not int or not 1 <= limit <= 10000
            or type(entries_limit) is not int or not 1 <= entries_limit <= 100000):
        raise ValueError("Invalid scan bounds.")
    root = Path(root)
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
                    errors += 1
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

    return old_files, {
        "inspected": inspected, "entries": entries, "recent": recent,
        "errors": errors, "links": links, "file_limit": file_limit, "entry_limit": entry_limit,
    }


def summarize_candidates(old_files, asset_refs, legacy_refs, scan, history):
    # Exact DB keys, not physical identity (case aliases/hard links) or proof
    # that historical JSON can be reconstructed if its resource row is gone.
    candidates = set(old_files) - set(asset_refs) - set(legacy_refs)
    groups = {}
    for prefix in SCAN_PREFIXES:
        keys = {key for key in candidates if key.startswith(prefix + "/")}
        groups[prefix] = {
            "unmatched_files": len(keys),
            "unmatched_bytes": sum(old_files[key] for key in keys),
            "zero_byte_unmatched_files": sum(old_files[key] == 0 for key in keys),
        }
    partial = any(scan[k] for k in ("errors", "links", "file_limit", "entry_limit"))
    return {
        "status": "REVIEW_REQUIRED" if candidates or history["status"] == "FAIL" else
                  "INCONCLUSIVE" if partial or history["status"] != "PASS"
                  or not scan["inspected"] else "NO_UNMATCHED_IN_BOUNDED_SCAN",
        "scan": scan,
        "partial_filesystem_scan": bool(partial),
        "old_files": len(old_files),
        "asset_referenced_files": len(set(old_files) & set(asset_refs)),
        "legacy_referenced_files": len(set(old_files) & set(legacy_refs)),
        "unmatched_files": len(candidates),
        "unmatched_bytes": sum(old_files[key] for key in candidates),
        "by_prefix": groups,
        "historical_references": history,
        "deletion_authorized": False,
        "release_status": "HOLD",
        "not_certified": [
            "historical_file_identity_after_missing_resource_row",
            "filesystem_aliases_and_hard_links", "concurrent_uploads_and_imports",
            "provider_inventory", "backup_restore", "safe_deletion",
        ],
    }
