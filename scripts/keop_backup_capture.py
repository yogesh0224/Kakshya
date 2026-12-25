"""Create a paired backup from a quiesced, explicitly local development database.

No production targets, service stopping, SQL restore, network storage or scheduling.
The operator stops every writer (including workers) throughout this operation.
Use trusted quiet directories, an installed PostgreSQL client and encrypted local storage.
"""
import argparse
from datetime import datetime, timezone
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import threading

from scripts.keop_backup_dump_inspect import inspect_dump
from scripts.keop_backup_inventory import MAX_INVENTORY_BYTES
from scripts.keop_backup_seal import exclusive, file_digest, separate, check_plain
from scripts.keop_backup_verify import (
    ROOT, CHUNK, COMMIT, MAX_ARTIFACT_BYTES, MAX_MANIFEST, ordinary_file,
    safe_dir,
)
from scripts.keop_backup_media_inspect import MAX_EXPANDED_BYTES
from scripts.keop_media_cutover import source_root, inventory, destination_path

LOCAL_DB = re.compile(r"kakshya(?:_dev|_local|_test|_restore_[0-9_]+)?\Z")
USER = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,62}\Z")
MARKER = ".capture-incomplete"
MAX_PGPASS = 64 * 1024
DUMP_TIMEOUT = 3600


class CaptureFailure(ValueError):
    """Safe reason code for automation; never include paths or credentials."""


def client(path, name):
    tool = Path(path)
    if not tool.is_absolute() or tool.name.lower() not in (name, name + ".exe") or not tool.is_file():
        raise ValueError("Use a trusted absolute PostgreSQL client executable.")
    return tool


def local_options(database, username, port, passfile):
    if not isinstance(database, str) or not LOCAL_DB.fullmatch(database):
        raise ValueError("Require a specifically named local Kakshya database.")
    if not isinstance(username, str) or not USER.fullmatch(username):
        raise ValueError("Invalid PostgreSQL role.")
    if type(port) is not int or not 1 <= port <= 65535:
        raise ValueError("Invalid local port.")
    path = Path(os.path.abspath(passfile))
    parent = safe_dir(path.parent)
    path = parent / path.name
    if path.parent in ROOT.parents:
        # A password file must be in its own private directory, not a broad
        # parent shared with the project.
        raise ValueError("Use a dedicated private credential directory.")
    with ordinary_file(path, MAX_PGPASS):
        if os.name == "posix" and path.stat().st_mode & 0o077:
            raise ValueError("Password file must be private.")
    env = {key: os.environ[key] for key in ("SystemRoot", "WINDIR", "SYSTEMROOT")
           if key in os.environ}
    # No inherited PGHOST, DATABASE_URL, PGSERVICE, PGOPTIONS, PGPASSWORD,
    # SSH configuration, TLS private key selection, or connection URI.
    env.update({"LC_ALL": "C", "PGPASSFILE": str(path), "PGCONNECT_TIMEOUT": "10",
                "PGSSLMODE": "disable", "PGGSSENCMODE": "disable"})
    args = ["--host=127.0.0.1", "--port=" + str(port),
            "--username=" + username, "--dbname=" + database,
            "--no-password", "--format=custom", "--lock-wait-timeout=5s"]
    return args, env, path


def stream_dump(executable, args, env, target, *, limit=MAX_ARTIFACT_BYTES, timeout=DUMP_TIMEOUT):
    """Bound stdout, time and disk use; discard all client diagnostics."""
    expired = threading.Event()
    def stop(process):
        expired.set()
        try:
            process.kill()
        except OSError:
            pass

    with subprocess.Popen([str(executable), *args], stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          env=env, cwd=str(executable.parent), shell=False) as process:
        timer = threading.Timer(timeout, stop, args=(process,))
        timer.daemon = True
        timer.start()
        remaining = limit
        try:
            while block := process.stdout.read(min(CHUNK, remaining + 1)):
                if len(block) > remaining:
                    raise CaptureFailure("DUMP_SIZE_LIMIT")
                target.write(block)
                remaining -= len(block)
            code = process.wait()
            if expired.is_set():
                raise CaptureFailure("DUMP_TIMEOUT")
            if code or remaining == limit:
                raise CaptureFailure("DUMP_FAILED")
        finally:
            timer.cancel()
            timer.join()
            if process.poll() is None:
                process.kill()
                process.wait()


class HashReader:
    def __init__(self, stream):
        self.stream = stream
        self.digest = hashlib.sha256()
        self.size = 0

    def read(self, size):
        raw = self.stream.read(size)
        self.size += len(raw)
        self.digest.update(raw)
        return raw


def archive_media(root, target, baseline):
    dirs, files = baseline
    # Stable archive metadata; no filesystem ownership, mtime or user names.
    with gzip.GzipFile(filename="", mode="wb", fileobj=target, mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode="w|", format=tarfile.USTAR_FORMAT) as tar:
            for key in sorted(dirs):
                item = tarfile.TarInfo(key)
                item.type = tarfile.DIRTYPE
                item.mode = 0o700
                tar.addfile(item)
            for key, (size, expected_hash) in sorted(files.items()):
                item = tarfile.TarInfo(key)
                item.size = size
                item.mode = 0o600
                path = root / key
                with ordinary_file(path, MAX_EXPANDED_BYTES) as (stream, actual):
                    if actual != size or path.lstat().st_nlink != 1:
                        raise CaptureFailure("MEDIA_CHANGED")
                    reader = HashReader(stream)
                    tar.addfile(item, reader)
                    if (reader.size != size or reader.digest.hexdigest() != expected_hash
                            or stream.read(1)):
                        raise CaptureFailure("MEDIA_CHANGED")


def json_bytes(data, limit):
    raw = (json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=True) + "\n").encode()
    if len(raw) > limit:
        raise CaptureFailure("METADATA_SIZE_LIMIT")
    return raw


def capture(*, media, destination, commit, database, username, port, passfile,
            pg_dump, pg_restore, confirm_local_quiesced=False, now=None):
    if not confirm_local_quiesced:
        raise ValueError("Confirm a local database and stop all writers first.")
    if not isinstance(commit, str) or not COMMIT.fullmatch(commit):
        raise ValueError("Require exact reviewed source commit.")
    dump = client(pg_dump, "pg_dump")
    restore = client(pg_restore, "pg_restore")
    args, env, credential = local_options(database, username, port, passfile)
    source = source_root(media)
    separate(source, credential)
    captured = now or datetime.now(timezone.utc)
    if captured.utcoffset() is None or captured > datetime.now(timezone.utc):
        raise ValueError("Require a nonfuture aware capture timestamp.")
    baseline = inventory(source)
    target = destination_path(destination, source, existing=False)
    separate(target, credential, dump, restore)
    target.mkdir(mode=0o700)
    marker = target / MARKER
    with exclusive(marker) as output:
        output.write(b"Incomplete; do not seal or publish.\n")
    with exclusive(target / "database.dump") as output:
        # Explicit local-only target, no stdin or interactive prompt.
        with ordinary_file(credential, MAX_PGPASS):
            stream_dump(dump, args, env, output)
    database_meta = file_digest(target / "database.dump", MAX_ARTIFACT_BYTES)
    if inspect_dump(target, database_meta, str(restore))["status"] != "PASS_DUMP_TOC_ONLY":
        raise CaptureFailure("DUMP_TOC_UNVERIFIED")
    with exclusive(target / "private-media.tar.gz") as output:
        archive_media(source, output, baseline)
    if inventory(source) != baseline:
        raise CaptureFailure("MEDIA_CHANGED")
    media_meta = file_digest(target / "private-media.tar.gz", MAX_ARTIFACT_BYTES)
    manifest = {"format_version": 1, "backup_commit": commit,
                "captured_at_utc": captured.astimezone(timezone.utc).isoformat(),
                "capture_consistency": "quiesced",
                "artifacts": {"database": database_meta, "private_media": media_meta}}
    media_inventory = {"format_version": 1, "backup_commit": commit,
                       "database_sha256": database_meta["sha256"],
                       "private_media_sha256": media_meta["sha256"],
                       "files": [{"key": key, "bytes": size, "sha256": digest}
                                 for key, (size, digest) in sorted(baseline[1].items())]}
    raw = json_bytes(media_inventory, MAX_INVENTORY_BYTES)
    inventory_sha = hashlib.sha256(raw).hexdigest()
    with exclusive(target / "media-inventory.json") as output:
        output.write(raw)
    with exclusive(target / "manifest.json") as output:
        output.write(json_bytes(manifest, MAX_MANIFEST))
    check_plain(target, commit, inventory_sha, datetime.now(timezone.utc))
    # Remove only our own marker, after every required check has passed.
    marker.unlink()
    return {"status": "PASS_LOCAL_CAPTURE_ARTIFACTS_ONLY",
            "backup_commit": commit, "captured_at_utc": manifest["captured_at_utc"],
            "inventory_sha256": inventory_sha, "media_files": len(baseline[1]),
            "database_toc": "PASS_DUMP_TOC_ONLY", "restore_readiness": "UNVERIFIED",
            "capture_consistency": "OPERATOR_DECLARED_QUIESCED"}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("media", "destination", "commit", "database", "username",
                 "passfile", "pg-dump", "pg-restore"):
        parser.add_argument("--" + name, required=True)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--confirm-local-quiesced", action="store_true")
    args = parser.parse_args(argv)
    try:
        result = capture(**vars(args))
    except CaptureFailure as exc:
        print(json.dumps({"status": "HOLD", "reason": str(exc), "restore_readiness": "UNVERIFIED"}))
        return 1
    except (OSError, ValueError, TypeError, RuntimeError, OverflowError, tarfile.TarError,
            subprocess.SubprocessError):
        print(json.dumps({"status": "HOLD", "reason": "UNAVAILABLE_OR_INVALID_INPUT",
                          "restore_readiness": "UNVERIFIED"}))
        return 1
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
