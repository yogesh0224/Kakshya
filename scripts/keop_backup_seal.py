"""Local OpenPGP sealing and monitoring of an independently captured backup.

Never captures a production database, schedules jobs, extracts archives or restores SQL.
Use trusted, quiet local directories on encrypted storage; keyrings are operator managed.
"""
import argparse
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

from scripts.keop_backup_verify import (
    ROOT, CHUNK, COMMIT, SHA, MAX_MANIFEST, MAX_ARTIFACT_BYTES,
    ordinary_file, safe_dir, verify_bundle,
)
from scripts.keop_backup_inventory import MAX_INVENTORY_BYTES
from scripts.keop_cost_model import unique_object

FILES = {
    "manifest.json": MAX_MANIFEST,
    "database.dump": MAX_ARTIFACT_BYTES,
    "private-media.tar.gz": MAX_ARTIFACT_BYTES,
    "media-inventory.json": MAX_INVENTORY_BYTES,
}
RECEIPT = "receipt.json"
SIGNATURE = "receipt.sig"
FPR = re.compile(r"(?:[0-9A-F]{40}|[0-9A-F]{64})\Z")
MAX_SIGNATURE = 64 * 1024
OVERHEAD = 16 * 1024**2
SEALED = {name + ".gpg" for name in FILES} | {RECEIPT, SIGNATURE}
TIMEOUT = 3600


class BackupFailure(ValueError):
    """Stable non-sensitive reason for monitoring and alert routing."""


def fingerprint(value):
    if not isinstance(value, str) or not FPR.fullmatch(value):
        raise ValueError("Require an exact uppercase key fingerprint.")
    return value


def timestamp(value, now):
    if not isinstance(value, str) or len(value) > 64:
        raise ValueError("Invalid capture timestamp.")
    stamp = datetime.fromisoformat(value)
    if stamp.utcoffset() is None or stamp > now:
        raise ValueError("Invalid capture timestamp.")
    return stamp


def root_dir(path):
    root = safe_dir(path)
    if root in ROOT.parents:
        raise ValueError("Keep backups separate from the repository.")
    return root


def separate(*paths):
    for i, a in enumerate(paths):
        for b in paths[i+1:]:
            if a == b or a in b.parents or b in a.parents:
                raise ValueError("Require separate nonoverlapping directories.")


def private_destination(path, *others):
    path = Path(os.path.abspath(path))
    parent = safe_dir(path.parent)
    path = parent / path.name
    separate(path, ROOT, *others)
    # No overwrite; parent must already exist and be operator-controlled.
    path.mkdir(mode=0o700)
    return path


@contextmanager
def exclusive(path):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL |
                 getattr(os, "O_BINARY", 0), 0o600)
    with os.fdopen(fd, "wb") as stream:
        yield stream
        stream.flush()
        os.fsync(stream.fileno())


def digest_stream(stream, size):
    digest = hashlib.sha256()
    remaining = size
    while remaining:
        block = stream.read(min(CHUNK, remaining))
        if not block:
            raise ValueError("File changed during hashing.")
        digest.update(block)
        remaining -= len(block)
    if stream.read(1):
        raise ValueError("File grew during hashing.")
    stream.seek(0)
    return {"bytes": size, "sha256": digest.hexdigest()}


def file_digest(path, limit):
    with ordinary_file(path, limit) as (stream, size):
        return digest_stream(stream, size)


def read_small(path, limit):
    with ordinary_file(path, limit) as (stream, size):
        data = stream.read(size + 1)
        if len(data) != size:
            raise ValueError("File changed during reading.")
        return data


def parse_receipt(raw, expected_commit, recipient, now):
    data = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object)
    if not isinstance(data, dict) or set(data) != {
        "format_version", "backup_commit", "captured_at_utc",
        "recipient_fingerprint", "inventory_sha256", "artifacts",
    }:
        raise ValueError("Invalid receipt.")
    if type(data["format_version"]) is not int or data["format_version"] != 1:
        raise ValueError("Unsupported receipt version.")
    if not COMMIT.fullmatch(expected_commit) or data["backup_commit"] != expected_commit:
        raise ValueError("Backup commit mismatch.")
    if data["recipient_fingerprint"] != fingerprint(recipient):
        raise ValueError("Recipient mismatch.")
    if not isinstance(data["inventory_sha256"], str) or not SHA.fullmatch(data["inventory_sha256"]):
        raise ValueError("Invalid inventory digest.")
    stamp = timestamp(data["captured_at_utc"], now)
    rows = data["artifacts"]
    if not isinstance(rows, dict) or set(rows) != set(FILES):
        raise ValueError("Incomplete receipt.")
    for name, row in rows.items():
        if (not isinstance(row, dict) or set(row) != {"bytes", "sha256"}
                or type(row["bytes"]) is not int
                or not 0 < row["bytes"] <= FILES[name] + OVERHEAD
                or not isinstance(row["sha256"], str) or not SHA.fullmatch(row["sha256"])):
            raise ValueError("Invalid ciphertext metadata.")
    return data, stamp


class GPG:
    def __init__(self, executable, home):
        exe = Path(executable)
        if not exe.is_absolute() or not exe.is_file():
            raise ValueError("Specify a trusted absolute GPG executable.")
        self.home = root_dir(home)
        if os.name == "posix" and self.home.stat().st_mode & 0o077:
            raise ValueError("Require a private GPG home.")
        self.base = [str(exe), "--no-options", "--homedir", str(self.home),
                     "--batch", "--no-tty", "--no-auto-key-retrieve",
                     "--no-auto-key-locate", "--pinentry-mode", "error"]

    def run(self, args, *, source=None, data=None, output=None):
        # Do not emit GPG diagnostics, user IDs, key material or paths in logs.
        kwargs = {"stdin": source} if data is None else {"input": data}
        result = subprocess.run(self.base + args, **kwargs,
                                stdout=output if output is not None else subprocess.PIPE,
                                stderr=subprocess.DEVNULL, timeout=TIMEOUT, check=False)
        if result.returncode:
            raise ValueError("OpenPGP operation failed.")
        return result.stdout

    def encrypt(self, source, output, recipient):
        self.run(["--trust-model", "always", "--recipient", fingerprint(recipient) + "!",
                  "--cipher-algo", "AES256", "--compress-algo", "none", "--force-mdc",
                  "--output", "-", "--encrypt"], source=source, output=output)

    def sign(self, raw, output, signer):
        self.run(["--local-user", fingerprint(signer) + "!", "--digest-algo", "SHA256",
                  "--output", "-", "--detach-sign"], data=raw, output=output)

    def verify(self, raw, signature, signer):
        with ordinary_file(signature, MAX_SIGNATURE):
            status = self.run(["--status-fd", "1", "--verify", str(signature), "-"], data=raw)
        valid = []
        forbidden = {"BADSIG", "ERRSIG", "EXPSIG", "EXPKEYSIG", "REVKEYSIG",
                     "KEYEXPIRED", "SIGEXPIRED", "KEYREVOKED", "NO_PUBKEY"}
        for line in status.decode("ascii", errors="replace").splitlines():
            if not line.startswith("[GNUPG:] "):
                continue
            fields = line.split()
            if fields[1] in forbidden:
                raise ValueError("Invalid signature status.")
            if fields[1] == "VALIDSIG":
                valid.append(fields[2])
        if valid != [fingerprint(signer)]:
            raise ValueError("Receipt signer mismatch.")

    def decrypt(self, source, output, limit):
        self.run(["--max-output", str(limit), "--output", "-", "--decrypt"],
                 source=source, output=output)


def check_plain(root, commit, inventory, now):
    report = verify_bundle(root, commit, now, inspect_media=True, inventory_sha256=inventory)
    if (report["status"] != "PASS_ARTIFACT_INTEGRITY_ONLY"
            or report["media_structure"]["status"] != "PASS_MEDIA_STRUCTURE_ONLY"
            or report["media_structure"].get("inventory_comparison", {}).get("status")
                != "PASS_CAPTURE_INVENTORY_ONLY"
            or report["capture_consistency_operator_declaration"] == "unverified"):
        raise ValueError("Plain backup checks did not pass.")
    return report


def seal(source, destination, commit, inventory, gpg, signer, recipient, now=None):
    now = now or datetime.now(timezone.utc)
    fingerprint(signer)
    fingerprint(recipient)
    if signer == recipient:
        raise ValueError("Signing and recovery keys must be distinct.")
    if not isinstance(inventory, str) or not SHA.fullmatch(inventory):
        raise ValueError("Require independently recorded inventory digest.")
    source = root_dir(source)
    separate(source, gpg.home)
    if {p.name for p in source.iterdir()} != set(FILES):
        raise BackupFailure("INCOMPLETE_OR_UNEXPECTED_CAPTURE")
    initial = {name: file_digest(source / name, limit) for name, limit in FILES.items()}
    report = check_plain(source, commit, inventory, now)
    destination = private_destination(destination, source, gpg.home)
    artifacts = {}
    for name, limit in FILES.items():
        output = destination / (name + ".gpg")
        with ordinary_file(source / name, limit) as (stream, size):
            if digest_stream(stream, size) != initial[name]:
                raise ValueError("Plain backup changed after verification.")
            with exclusive(output) as target:
                gpg.encrypt(stream, target, recipient)
        artifacts[name] = file_digest(output, limit + OVERHEAD)
    receipt = {"format_version": 1, "backup_commit": commit,
               "captured_at_utc": report["captured_at_utc"], "recipient_fingerprint": recipient,
               "inventory_sha256": inventory, "artifacts": artifacts}
    raw = (json.dumps(receipt, sort_keys=True, separators=(",", ":")) + "\n").encode()
    # A partial destination deliberately has no complete valid receipt.
    with exclusive(destination / SIGNATURE) as target:
        gpg.sign(raw, target, signer)
    with exclusive(destination / RECEIPT) as target:
        target.write(raw)
    checked_receipt(destination, commit, gpg, signer, recipient, now)
    return {"status": "PASS_SEALED_BACKUP_ONLY", "encrypted_artifacts": len(FILES),
            "restore_readiness": "UNVERIFIED"}


def checked_receipt(source, commit, gpg, signer, recipient, now):
    source = root_dir(source)
    separate(source, gpg.home)
    if {p.name for p in source.iterdir()} != SEALED:
        raise BackupFailure("INCOMPLETE_GENERATION")
    raw = read_small(source / RECEIPT, MAX_MANIFEST)
    try:
        gpg.verify(raw, source / SIGNATURE, signer)
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        raise BackupFailure("SIGNATURE_UNVERIFIED") from exc
    try:
        receipt, stamp = parse_receipt(raw, commit, recipient, now)
    except (ValueError, TypeError, OverflowError) as exc:
        raise BackupFailure("INVALID_RECEIPT") from exc
    for name, limit in FILES.items():
        if file_digest(source / (name + ".gpg"), limit + OVERHEAD) != receipt["artifacts"][name]:
            raise BackupFailure("CIPHERTEXT_MISMATCH")
    return source, receipt, stamp


def monitor(source, commit, gpg, signer, recipient, max_age_hours=26,
            min_captured_at=None, now=None):
    now = now or datetime.now(timezone.utc)
    if type(max_age_hours) is not int or not 1 <= max_age_hours <= 8760:
        raise ValueError("Invalid freshness limit.")
    _, _, stamp = checked_receipt(source, commit, gpg, signer, recipient, now)
    if now - stamp > timedelta(hours=max_age_hours):
        raise BackupFailure("STALE_BACKUP")
    if min_captured_at is not None and stamp < timestamp(min_captured_at, now):
        raise BackupFailure("OLDER_GENERATION")
    return {"status": "PASS_SIGNED_CIPHERTEXT_FRESHNESS_ONLY",
            "age_seconds": int((now - stamp).total_seconds()), "encrypted_artifacts": len(FILES),
            "restore_readiness": "UNVERIFIED"}


def unseal(source, destination, commit, gpg, signer, recipient, now=None):
    now = now or datetime.now(timezone.utc)
    source, receipt, stamp = checked_receipt(source, commit, gpg, signer, recipient, now)
    destination = private_destination(destination, source, gpg.home)
    for name, limit in FILES.items():
        with ordinary_file(source / (name + ".gpg"), limit + OVERHEAD) as (stream, size):
            if digest_stream(stream, size) != receipt["artifacts"][name]:
                raise ValueError("Ciphertext changed before decryption.")
            with exclusive(destination / name) as target:
                gpg.decrypt(stream, target, limit)
    report = check_plain(destination, commit, receipt["inventory_sha256"], now)
    if timestamp(report["captured_at_utc"], now) != stamp:
        raise ValueError("Plain capture timestamp differs from receipt.")
    return {"status": "PASS_DECRYPTED_ARTIFACT_VERIFICATION_ONLY",
            "verified_artifacts": len(FILES), "restore_readiness": "UNVERIFIED"}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="operation", required=True)
    for operation in ("seal", "monitor", "unseal"):
        command = commands.add_parser(operation)
        for arg in ("source", "expected-commit", "gpg", "keyring", "signer", "recipient"):
            command.add_argument("--" + arg, required=True)
        if operation != "monitor":
            command.add_argument("--destination", required=True)
        if operation == "seal":
            command.add_argument("--inventory-sha256", required=True)
        if operation == "monitor":
            command.add_argument("--max-age-hours", type=int, default=26)
            command.add_argument("--min-captured-at")
    args = parser.parse_args(argv)
    try:
        gpg = GPG(args.gpg, args.keyring)
        if args.operation == "seal":
            result = seal(args.source, args.destination, args.expected_commit, args.inventory_sha256,
                          gpg, args.signer, args.recipient)
        elif args.operation == "monitor":
            result = monitor(args.source, args.expected_commit, gpg, args.signer, args.recipient,
                             args.max_age_hours, args.min_captured_at)
        else:
            result = unseal(args.source, args.destination, args.expected_commit, gpg,
                            args.signer, args.recipient)
    except BackupFailure as exc:
        print(json.dumps({"status": "FAIL_BACKUP_CHECK", "operation": args.operation,
                          "reason": str(exc), "restore_readiness": "UNVERIFIED"}))
        return 1
    except (OSError, ValueError, TypeError, KeyError, IndexError, RuntimeError,
            RecursionError, OverflowError, subprocess.SubprocessError):
        print(json.dumps({"status": "FAIL_BACKUP_CHECK", "operation": args.operation,
                          "reason": "UNAVAILABLE_OR_INVALID_INPUT",
                          "restore_readiness": "UNVERIFIED"}))
        return 1
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
