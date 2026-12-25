"""Offline copy/compare of two explicitly selected, quiesced media roots.

No database, cloud calls, archive extraction, overwrites, deletes or config
switch. A matching copy is not proof of a complete database/media backup.
Only use trusted, quiet directories; this is not an adversarial filesystem.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import sys

from scripts.keop_backup_verify import ROOT, CHUNK, ordinary_file, unsafe_link
from scripts.keop_backup_media_inspect import canonical_name, MAX_MEMBERS, MAX_EXPANDED_BYTES


def directory(path):
    path = Path(os.path.abspath(path))
    for part in (*reversed(path.parents), path):
        info = part.lstat()
        if unsafe_link(info) or not stat.S_ISDIR(info.st_mode):
            raise ValueError("Require ordinary directories.")
    return path.resolve(strict=True)


def overlaps(a, b):
    return a == b or a in b.parents or b in a.parents


def source_root(path):
    root = directory(path)
    if root == ROOT or root in ROOT.parents or root == root.parent:
        raise ValueError("Select only the private media directory.")
    return root


def destination_path(path, source, *, existing):
    path = Path(os.path.abspath(path))
    canonical_name(path.name, True)
    root = directory(path) if existing else directory(path.parent) / path.name
    if overlaps(source, root) or overlaps(ROOT, root):
        raise ValueError("Require a separate destination outside the repository.")
    if not existing:
        try:
            root.lstat()
        except FileNotFoundError:
            pass
        else:
            raise ValueError("Destination must not exist.")
    return root


def hash_file(path, *, output=None, expected_size):
    if not 0 < expected_size <= MAX_EXPANDED_BYTES:
        raise ValueError("Empty or oversized media file.")
    digest = hashlib.sha256()
    count = 0
    with ordinary_file(path, expected_size) as (stream, length):
        if length != expected_size or path.lstat().st_nlink != 1:
            raise ValueError("File changed or is hard-linked.")
        while chunk := stream.read(CHUNK):
            count += len(chunk)
            if count > expected_size:
                raise ValueError("File grew during read.")
            digest.update(chunk)
            if output is not None:
                output.write(chunk)
    if count != expected_size:
        raise ValueError("File length changed.")
    return count, digest.hexdigest()


def inventory(root):
    """Return private in-memory keys only. No filenames in the public report."""
    root = directory(root)
    dirs = set()
    files = {}
    aliases = set()
    total = 0
    stack = [(root, "")]
    while stack:
        parent, prefix = stack.pop()
        with os.scandir(parent) as entries:
            for entry in entries:
                key = prefix + entry.name
                info = entry.stat(follow_symlinks=False)
                is_dir = stat.S_ISDIR(info.st_mode)
                alias = canonical_name(key, is_dir)
                if alias in aliases or unsafe_link(info):
                    raise ValueError("Unsafe or colliding media path.")
                aliases.add(alias)
                if len(aliases) > MAX_MEMBERS:
                    raise ValueError("Media entry budget exceeded.")
                if is_dir:
                    dirs.add(key)
                    stack.append((Path(entry.path), key + "/"))
                elif stat.S_ISREG(info.st_mode) and info.st_nlink == 1:
                    total += info.st_size
                    if total > MAX_EXPANDED_BYTES:
                        raise ValueError("Media byte budget exceeded.")
                    files[key] = hash_file(Path(entry.path), expected_size=info.st_size)
                else:
                    raise ValueError("Unsupported media entry.")
    if not files:
        raise ValueError("Empty source or destination; cannot certify a cutover.")
    return dirs, files


def copy_new(source, target, baseline):
    # Exclusive root creation; leave partial copies untouched on failure.
    target.mkdir(mode=0o700)
    dirs, files = baseline
    for key in sorted(dirs, key=lambda value: (value.count("/"), value)):
        (target / key).mkdir(mode=0o700)
    for key, expected in sorted(files.items()):
        flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0)
        flags |= getattr(os, "O_NOFOLLOW", 0)
        with os.fdopen(os.open(target / key, flags, 0o600), "wb") as output:
            actual = hash_file(source / key, output=output, expected_size=expected[0])
            output.flush()
            os.fsync(output.fileno())
        if actual != expected:
            raise ValueError("Source changed during copying.")


def run(source, destination, *, action="plan", confirm_quiesced=False):
    if action not in ("plan", "copy", "verify"):
        raise ValueError("Invalid action.")
    if action != "plan" and confirm_quiesced is not True:
        raise ValueError("Stop all source and destination writers first.")
    source = source_root(source)
    target = destination_path(destination, source, existing=action == "verify")
    baseline = inventory(source)
    dirs, files = baseline
    report = {
        "status": "PLAN_ONLY", "file_count": len(files),
        "directory_count": len(dirs), "bytes": sum(row[0] for row in files.values()),
        "release_status": "HOLD",
        "not_verified": ["database_references", "provider_persistence",
                         "provider_privacy", "backup_authenticity", "application_restore"],
    }
    if action == "plan":
        return report
    if action == "copy":
        copy_new(source, target, baseline)
    observed = inventory(target)
    if observed != baseline or inventory(source) != baseline:
        raise ValueError("Source or destination inventory mismatch.")
    report["status"] = "PASS_MEDIA_COPY_ONLY"
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True)
    parser.add_argument("--destination", required=True)
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument("--copy", action="store_true")
    actions.add_argument("--verify", action="store_true")
    parser.add_argument("--confirm-quiesced", action="store_true")
    args = parser.parse_args(argv)
    try:
        report = run(args.source, args.destination,
                     action="copy" if args.copy else "verify" if args.verify else "plan",
                     confirm_quiesced=args.confirm_quiesced)
    except (OSError, ValueError, RuntimeError, OverflowError):
        print(json.dumps({"status": "HOLD", "release_status": "HOLD",
                          "detail": "Media copy not certified. Review private roots and preserve all files."}),
              file=sys.stderr)
        return 2
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
