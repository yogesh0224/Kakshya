"""Offline verification of an existing paired local backup.

No archive extraction, SQL execution, database, network, backup creation,
deletion or restore. Optional trusted pg_restore TOC listing only. Only trusted, quiet local directories.
"""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys

from scripts.keop_cost_model import unique_object

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = "manifest.json"
MAX_MANIFEST = 16 * 1024
MAX_ARTIFACT_BYTES = 128 * 1024**3
CHUNK = 1024**2
ARTIFACTS = {
    "database": ("database.dump", b"PGDMP"),
    "private_media": ("private-media.tar.gz", b"\x1f\x8b"),
}
SHA = re.compile(r"[0-9a-f]{64}\Z")
COMMIT = re.compile(r"[0-9a-f]{40}\Z")
CAPTURE_MODES = ("quiesced", "provider-coordinated", "unverified")


def safe_dir(root):
    # Reject symlinks/junctions in all components before resolving. This
    # cannot establish a trusted mount or prevent concurrent parent renames.
    root = Path(os.path.abspath(root))
    for path in (*reversed(root.parents), root):
        info = path.lstat()
        if unsafe_link(info) or not stat.S_ISDIR(info.st_mode):
            raise ValueError("Require an ordinary local directory.")
    resolved = root.resolve(strict=True)
    if resolved == ROOT or ROOT in resolved.parents:
        raise ValueError("Keep private backups outside the repository.")
    return resolved


def unsafe_link(info):
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, "st_file_attributes", 0)
        & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    )


def signature(info):
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


@contextmanager
def ordinary_file(path, max_size):
    before = path.lstat()
    if (unsafe_link(before) or not stat.S_ISREG(before.st_mode)
            or not 0 < before.st_size <= max_size):
        raise ValueError("Require a bounded regular file.")
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0)
    flags |= getattr(os, "O_NONBLOCK", 0)
    fd = os.open(path, flags)
    try:
        with os.fdopen(fd, "rb", closefd=False) as stream:
            opened = os.fstat(fd)
            if not stat.S_ISREG(opened.st_mode) or signature(opened) != signature(before):
                raise ValueError("File changed during open.")
            yield stream, opened.st_size
            after = path.lstat()
            if (unsafe_link(after) or signature(os.fstat(fd)) != signature(opened)
                    or signature(after) != signature(opened)):
                raise ValueError("File changed during verification.")
    finally:
        os.close(fd)


def validate_manifest(data, expected_commit, now):
    if not isinstance(expected_commit, str) or not COMMIT.fullmatch(expected_commit):
        raise ValueError("Expected a full lowercase backup commit.")
    if not isinstance(data, dict) or set(data) != {
        "format_version", "backup_commit", "captured_at_utc", "capture_consistency", "artifacts",
    }:
        raise ValueError("Invalid backup manifest fields.")
    if type(data["format_version"]) is not int or data["format_version"] != 1:
        raise ValueError("Unsupported manifest version.")
    if data["backup_commit"] != expected_commit:
        raise ValueError("Backup commit mismatch.")
    captured = data["captured_at_utc"]
    if not isinstance(captured, str) or len(captured) > 64:
        raise ValueError("Invalid capture timestamp.")
    stamp = datetime.fromisoformat(captured)
    if stamp.utcoffset() is None or stamp > now:
        raise ValueError("Require a nonfuture offset-aware capture timestamp.")
    mode = data["capture_consistency"]
    if not isinstance(mode, str) or mode not in CAPTURE_MODES:
        raise ValueError("Unknown capture consistency declaration.")
    artifacts = data["artifacts"]
    if not isinstance(artifacts, dict) or set(artifacts) != set(ARTIFACTS):
        raise ValueError("Require paired database and private media artifacts.")
    for label, row in artifacts.items():
        if not isinstance(row, dict) or set(row) != {"bytes", "sha256"}:
            raise ValueError("Invalid artifact metadata.")
        size, digest = row["bytes"], row["sha256"]
        if type(size) is not int or not 0 < size <= MAX_ARTIFACT_BYTES:
            raise ValueError("Invalid artifact size.")
        if not isinstance(digest, str) or not SHA.fullmatch(digest):
            raise ValueError("Invalid artifact digest.")
    return stamp, mode


def inspect_artifact(root, label, expected):
    filename, magic = ARTIFACTS[label]
    try:
        with ordinary_file(root / filename, MAX_ARTIFACT_BYTES) as (stream, size):
            if size != expected["bytes"]:
                return {"status": "SIZE_MISMATCH", "measured_bytes": size}
            prefix = stream.read(len(magic))
            if prefix != magic:
                return {"status": "HEADER_MISMATCH", "measured_bytes": size}
            digest = hashlib.sha256(prefix)
            measured = len(prefix)
            while measured < size:
                block = stream.read(min(CHUNK, size - measured))
                if not block:
                    break
                digest.update(block)
                measured += len(block)
            if measured != size or stream.read(1):
                raise ValueError("File changed during read.")
            status = "MATCH" if digest.hexdigest() == expected["sha256"] else "DIGEST_MISMATCH"
        return {"status": status, "measured_bytes": measured}
    except FileNotFoundError:
        return {"status": "MISSING", "measured_bytes": None}
    except (OSError, ValueError):
        return {"status": "UNSAFE_UNREADABLE_OR_CHANGED", "measured_bytes": None}


def verify_bundle(root, expected_commit, now=None, *, inspect_media=False,
                  pg_restore=None, inventory_sha256=None):
    now = now or datetime.now(timezone.utc)
    root = safe_dir(root)
    with ordinary_file(root / MANIFEST, MAX_MANIFEST) as (stream, size):
        raw = stream.read(MAX_MANIFEST + 1)
        if len(raw) != size:
            raise ValueError("Manifest changed during read.")
        data = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique_object)
    stamp, mode = validate_manifest(data, expected_commit, now)
    artifacts = {label: inspect_artifact(root, label, data["artifacts"][label])
                 for label in ARTIFACTS}
    matched = all(row["status"] == "MATCH" for row in artifacts.values())
    media = {"status": "NOT_REQUESTED"}
    dump = {"status": "NOT_REQUESTED"}
    if inspect_media or inventory_sha256 is not None:
        if matched:
            from scripts.keop_backup_media_inspect import inspect_media_artifact
            inventory = None
            if inventory_sha256 is not None:
                from scripts.keop_backup_inventory import read_inventory
                inventory = read_inventory(root, inventory_sha256, data)
            media = inspect_media_artifact(root, data["artifacts"]["private_media"],
                                           expected_inventory=inventory)
        else:
            media = {"status": "NOT_RUN_ARTIFACT_MISMATCH"}
    if pg_restore is not None:
        if matched:
            from scripts.keop_backup_dump_inspect import inspect_dump
            dump = inspect_dump(root, data["artifacts"]["database"], pg_restore)
        else:
            dump = {"status": "NOT_RUN_ARTIFACT_MISMATCH"}
    return {
        "status": "PASS_ARTIFACT_INTEGRITY_ONLY" if matched else "FAIL_ARTIFACT_INTEGRITY",
        "media_structure": media,
        "database_toc": dump,
        "scope": "offline_existing_local_paired_backup_bytes",
        "evaluated_at_utc": now.isoformat(),
        "backup_commit": expected_commit,
        "captured_at_utc": stamp.astimezone(timezone.utc).isoformat(),
        "capture_consistency_operator_declaration": mode,
        "artifacts": artifacts,
        "restore_readiness": "UNVERIFIED",
        "not_certified": ["manifest_authenticity", "archive_contents_or_completeness",
                          "database_media_point_in_time_consistency", "encryption_and_retention",
                          "roles_secrets_and_schema_compatibility", "isolated_restore_and_replay",
                          "rpo_rto_or_rollback_safety"],
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", required=True, help="Existing trusted local directory outside Git checkout")
    parser.add_argument("--expected-commit", required=True, help="Reviewed full backup source commit")
    parser.add_argument("--inspect-media", action="store_true",
                        help="Also inspect strict gzip/tar structure offline; no extraction.")
    parser.add_argument("--pg-restore", help="Absolute path to trusted installed pg_restore; TOC listing only.")
    parser.add_argument("--inventory-sha256", help="Independently recorded SHA-256 of capture-time media-inventory.json.")
    args = parser.parse_args(argv)
    try:
        report = verify_bundle(args.bundle, args.expected_commit, inspect_media=args.inspect_media,
                               pg_restore=args.pg_restore, inventory_sha256=args.inventory_sha256)
    except (OSError, ValueError, TypeError, RecursionError, OverflowError, RuntimeError):
        print("Backup verification unavailable; review trusted bundle, manifest and expected commit.", file=sys.stderr)
        return 1
    print(json.dumps(report, indent=2, allow_nan=False))
    if report["status"] != "PASS_ARTIFACT_INTEGRITY_ONLY":
        return 2
    if (args.inspect_media or args.inventory_sha256 is not None) and report["media_structure"]["status"] != "PASS_MEDIA_STRUCTURE_ONLY":
        return 2
    if args.inventory_sha256 is not None and report["media_structure"].get("inventory_comparison", {}).get("status") != "PASS_CAPTURE_INVENTORY_ONLY":
        return 2
    if args.pg_restore is not None and report["database_toc"]["status"] != "PASS_DUMP_TOC_ONLY":
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
