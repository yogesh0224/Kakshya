"""Offline independent-copy and retention audit for encrypted backups.

Append-only behavior is a tool rule, NOT an OS or provider immutability
guarantee. Keep the ledger snapshot digest independently of the backup
writer and archive. No network, deletion, scheduling, storage provisioning,
decryption or SQL execution. Use only trusted, quiet private directories.
"""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

from scripts.keop_backup_seal import (
    BackupFailure, FILES, SEALED, RECEIPT, SIGNATURE, MAX_SIGNATURE, OVERHEAD,
    GPG, checked_receipt, exclusive, file_digest, fingerprint, read_small,
    root_dir, separate, timestamp,
)
from scripts.keop_backup_verify import ROOT, CHUNK, COMMIT, SHA, MAX_MANIFEST, ordinary_file
from scripts.keop_cost_model import unique_object

GENERATION = re.compile(r"gen-[0-9a-f]{64}\Z")
MAX_GENERATIONS = 400
MAX_INDEX = 512 * 1024
MAX_HEARTBEAT = 4096
LIMITS = {name + ".gpg": limit + OVERHEAD for name, limit in FILES.items()}
LIMITS.update({RECEIPT: MAX_MANIFEST, SIGNATURE: MAX_SIGNATURE})


def generation_id(raw):
    return "gen-" + hashlib.sha256(raw).hexdigest()


def verified_generation(path, commit, gpg, signer, recipient, now):
    path = root_dir(path)
    raw = read_small(path / RECEIPT, MAX_MANIFEST)
    signature = file_digest(path / SIGNATURE, MAX_SIGNATURE)
    _, receipt, stamp = checked_receipt(path, commit, gpg, signer, recipient, now)
    if (raw != read_small(path / RECEIPT, MAX_MANIFEST)
            or signature != file_digest(path / SIGNATURE, MAX_SIGNATURE)):
        raise BackupFailure("RECEIPT_CHANGED")
    row = {"generation": generation_id(raw), "backup_commit": commit,
           "captured_at_utc": receipt["captured_at_utc"],
           "signer_fingerprint": fingerprint(signer),
           "recipient_fingerprint": fingerprint(recipient)}
    identities = {name + ".gpg": meta for name, meta in receipt["artifacts"].items()}
    identities[RECEIPT] = {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
    identities[SIGNATURE] = signature
    return row, identities, stamp


def replicate(source, archive, commit, gpg, signer, recipient, now=None):
    now = now or datetime.now(timezone.utc)
    source, archive = root_dir(source), root_dir(archive)
    separate(source, archive, gpg.home)
    row, expected, _ = verified_generation(source, commit, gpg, signer, recipient, now)
    target = archive / row["generation"]
    target.mkdir(mode=0o700)  # exclusive; never replace or clean up older copies
    for name in sorted(SEALED - {RECEIPT, SIGNATURE}) + [SIGNATURE, RECEIPT]:
        with ordinary_file(source / name, LIMITS[name]) as (stream, size):
            if size != expected[name]["bytes"]:
                raise BackupFailure("SOURCE_CHANGED")
            digest = hashlib.sha256()
            remaining = size
            with exclusive(target / name) as output:
                while remaining:
                    raw = stream.read(min(CHUNK, remaining))
                    if not raw:
                        raise BackupFailure("SOURCE_CHANGED")
                    digest.update(raw)
                    output.write(raw)
                    remaining -= len(raw)
                if stream.read(1) or digest.hexdigest() != expected[name]["sha256"]:
                    raise BackupFailure("SOURCE_CHANGED")
    observed, actual, _ = verified_generation(target, commit, gpg, signer, recipient, now)
    if observed != row or actual != expected:
        raise BackupFailure("COPY_MISMATCH")
    if verified_generation(source, commit, gpg, signer, recipient, now)[:2] != (row, expected):
        raise BackupFailure("SOURCE_CHANGED")
    return {"status": "PASS_SEPARATE_COPY_BYTES_ONLY", "generation": row["generation"],
            "captured_at_utc": row["captured_at_utc"], "files_copied": len(SEALED),
            "immutability": "UNVERIFIED", "restore_readiness": "UNVERIFIED"}


def ledger_path(path, archive, gpg):
    path = Path(os.path.abspath(path))
    parent = root_dir(path.parent)
    path = parent / path.name
    separate(path, archive, gpg.home, ROOT)
    return path


def validate_index(raw, now):
    data = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object)
    if (not isinstance(data, dict) or set(data) != {"format_version", "previous_index_sha256", "generations"}
            or type(data["format_version"]) is not int or data["format_version"] != 1):
        raise BackupFailure("INVALID_INDEX")
    previous = data["previous_index_sha256"]
    if previous is not None and (not isinstance(previous, str) or not SHA.fullmatch(previous)):
        raise BackupFailure("INVALID_INDEX")
    rows = data["generations"]
    if (not isinstance(rows, list) or not 1 <= len(rows) <= MAX_GENERATIONS
            or (previous is None) != (len(rows) == 1)):
        raise BackupFailure("INVALID_INDEX")
    ids = set()
    last = None
    for row in rows:
        if (not isinstance(row, dict) or set(row) != {
            "generation", "backup_commit", "captured_at_utc", "signer_fingerprint", "recipient_fingerprint",
        } or not isinstance(row["generation"], str) or not GENERATION.fullmatch(row["generation"])
                or not isinstance(row["backup_commit"], str) or not COMMIT.fullmatch(row["backup_commit"])
                or row["generation"] in ids):
            raise BackupFailure("INVALID_INDEX")
        if fingerprint(row["signer_fingerprint"]) == fingerprint(row["recipient_fingerprint"]):
            raise BackupFailure("INVALID_INDEX")
        stamp = timestamp(row["captured_at_utc"], now)
        if last is not None and stamp <= last:
            raise BackupFailure("NONMONOTONIC_INDEX")
        last = stamp
        ids.add(row["generation"])
    return data


def read_index(path, expected, now):
    if not isinstance(expected, str) or not SHA.fullmatch(expected):
        raise BackupFailure("INDEPENDENT_INDEX_DIGEST_REQUIRED")
    raw = read_small(path, MAX_INDEX)
    if hashlib.sha256(raw).hexdigest() != expected:
        raise BackupFailure("INDEX_DIGEST_MISMATCH")
    return validate_index(raw, now)


def record(archive, generation, destination, commit, gpg, signer, recipient, *,
           initialize=False, previous=None, previous_sha256=None, now=None):
    now = now or datetime.now(timezone.utc)
    archive = root_dir(archive)
    separate(archive, gpg.home)
    if not isinstance(generation, str) or not GENERATION.fullmatch(generation):
        raise BackupFailure("INVALID_GENERATION_ID")
    destination = ledger_path(destination, archive, gpg)
    if initialize:
        if previous is not None or previous_sha256 is not None:
            raise BackupFailure("INVALID_INDEX_INITIALIZATION")
        rows = []
    else:
        if previous is None or previous_sha256 is None:
            raise BackupFailure("PREVIOUS_INDEX_REQUIRED")
        previous = ledger_path(previous, archive, gpg)
        separate(previous, destination)
        rows = read_index(previous, previous_sha256, now)["generations"]
    row, _, _ = verified_generation(archive / generation, commit, gpg, signer, recipient, now)
    if row["generation"] != generation:
        raise BackupFailure("GENERATION_ID_MISMATCH")
    data = {"format_version": 1, "previous_index_sha256": previous_sha256,
            "generations": rows + [row]}
    raw = (json.dumps(data, sort_keys=True, separators=(",", ":")) + "\n").encode()
    if len(raw) > MAX_INDEX:
        raise BackupFailure("INDEX_SIZE_LIMIT")
    validate_index(raw, now)
    with exclusive(destination) as output:
        output.write(raw)
    digest = hashlib.sha256(raw).hexdigest()
    read_index(destination, digest, now)
    return {"status": "PASS_INDEX_SNAPSHOT_ONLY", "index_sha256": digest,
            "recorded_generations": len(data["generations"]),
            "latest_captured_at_utc": row["captured_at_utc"],
            "immutability": "UNVERIFIED", "restore_readiness": "UNVERIFIED"}


def coverage(stamps, now, days, weeks, months):
    # Previous CLOSED UTC periods: current partial day/week/month cannot
    # make a policy fail early. Freshness is checked separately.
    for value, maximum in ((days, 31), (weeks, 52), (months, 24)):
        if type(value) is not int or not 0 <= value <= maximum:
            raise ValueError("Invalid retention policy.")
    today = now.astimezone(timezone.utc).date()
    dates = {stamp.astimezone(timezone.utc).date() for stamp in stamps}
    week = today - timedelta(days=today.weekday())
    month = today.year * 12 + today.month - 1
    observed_weeks = {day - timedelta(days=day.weekday()) for day in dates}
    observed_months = {day.year * 12 + day.month - 1 for day in dates}
    required = {
        "daily": ({today - timedelta(days=i) for i in range(1, days + 1)}, dates),
        "weekly": ({week - timedelta(weeks=i) for i in range(1, weeks + 1)}, observed_weeks),
        "monthly": ({month - i for i in range(1, months + 1)}, observed_months),
    }
    return {name: {"required": len(wanted), "covered": len(wanted & observed),
                   "missing": len(wanted - observed)}
            for name, (wanted, observed) in required.items()}


def audit(archive, ledger, digest, gpg, *, max_age_hours=26, daily_days=7,
          weekly_weeks=4, monthly_months=3, now=None):
    now = now or datetime.now(timezone.utc)
    if type(max_age_hours) is not int or not 1 <= max_age_hours <= 8760:
        raise ValueError("Invalid freshness budget.")
    coverage([], now, daily_days, weekly_weeks, monthly_months)  # validate before I/O
    archive = root_dir(archive)
    separate(archive, gpg.home)
    rows = read_index(ledger_path(ledger, archive, gpg), digest, now)["generations"]
    expected = {row["generation"] for row in rows}
    actual = set()
    with os.scandir(archive) as entries:
        for entry in entries:
            actual.add(entry.name)
            if len(actual) > MAX_GENERATIONS:
                raise BackupFailure("ARCHIVE_ENTRY_LIMIT")
    stamps = []
    invalid = 0
    for row in rows:
        if row["generation"] not in actual:
            continue
        try:
            verified, _, stamp = verified_generation(
                archive / row["generation"], row["backup_commit"], gpg,
                row["signer_fingerprint"], row["recipient_fingerprint"], now)
            if verified != row:
                raise BackupFailure("GENERATION_ID_MISMATCH")
            stamps.append(stamp)
        except (OSError, ValueError, TypeError, KeyError, RuntimeError, OverflowError,
                subprocess.SubprocessError):
            invalid += 1
    counts = coverage(stamps, now, daily_days, weekly_weeks, monthly_months)
    age = int((now - max(stamps)).total_seconds()) if stamps else None
    # Compare exact timedelta; integer rounding must not let stale copies pass.
    stale = not stamps or now - max(stamps) > timedelta(hours=max_age_hours)
    reasons = []
    if expected - actual:
        reasons.append("RECORDED_GENERATION_MISSING")
    if actual - expected:
        reasons.append("UNREGISTERED_ARCHIVE_ENTRY")
    if invalid:
        reasons.append("GENERATION_INTEGRITY_FAILED")
    if stale:
        reasons.append("STALE_OR_NO_VERIFIED_BACKUP")
    if any(item["missing"] for item in counts.values()):
        reasons.append("RETENTION_COVERAGE_GAP")
    return {"status": "HOLD" if reasons else "PASS_ARCHIVE_COVERAGE_ONLY",
            "reasons": reasons, "recorded_generations": len(rows), "verified_generations": len(stamps),
            "missing_generations": len(expected - actual), "unregistered_entries": len(actual - expected),
            "invalid_generations": invalid, "latest_verified_age_seconds": age,
            "retention_utc_closed_periods": counts,
            "immutability": "UNVERIFIED", "restore_readiness": "UNVERIFIED"}



def write_heartbeat(path, archive, ledger, gpg, digest, report, now=None):
    """Monitor-owned completion receipt. Not a cryptographic signature."""
    now = now or datetime.now(timezone.utc)
    archive = root_dir(archive)
    ledger = ledger_path(ledger, archive, gpg)
    path = ledger_path(path, archive, gpg)
    separate(path, ledger)
    if not isinstance(digest, str) or not SHA.fullmatch(digest):
        raise BackupFailure("INDEPENDENT_INDEX_DIGEST_REQUIRED")
    status = report["status"]
    if status not in ("HOLD", "PASS_ARCHIVE_COVERAGE_ONLY"):
        raise BackupFailure("INVALID_AUDIT_STATUS")
    data = {"format_version": 1, "checked_at_utc": now.astimezone(timezone.utc).isoformat(),
            "index_sha256": digest, "audit_status": status}
    raw = (json.dumps(data, sort_keys=True, separators=(",", ":")) + "\n").encode()
    with exclusive(path) as output:
        output.write(raw)


def watchdog(path, expected, *, max_age_minutes=120, now=None):
    """Independent scheduler checks the expected audit slot, not a mutable latest pointer."""
    now = now or datetime.now(timezone.utc)
    if (not isinstance(expected, str) or not SHA.fullmatch(expected)
            or type(max_age_minutes) is not int or not 1 <= max_age_minutes <= 10080):
        raise ValueError("Invalid independent watchdog policy.")
    path = Path(os.path.abspath(path))
    try:
        path = root_dir(path.parent) / path.name
        raw = read_small(path, MAX_HEARTBEAT)
    except FileNotFoundError as exc:
        raise BackupFailure("AUDIT_HEARTBEAT_MISSING") from exc
    data = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object)
    if (not isinstance(data, dict) or set(data) != {
        "format_version", "checked_at_utc", "index_sha256", "audit_status",
    } or type(data["format_version"]) is not int or data["format_version"] != 1
            or data["audit_status"] not in ("HOLD", "PASS_ARCHIVE_COVERAGE_ONLY")):
        raise BackupFailure("INVALID_AUDIT_HEARTBEAT")
    if data["index_sha256"] != expected:
        raise BackupFailure("AUDIT_OF_OLDER_OR_UNKNOWN_INDEX")
    stamp = timestamp(data["checked_at_utc"], now)
    if now - stamp > timedelta(minutes=max_age_minutes):
        raise BackupFailure("AUDIT_HEARTBEAT_STALE")
    if data["audit_status"] != "PASS_ARCHIVE_COVERAGE_ONLY":
        raise BackupFailure("LAST_AUDIT_FAILED")
    return {"status": "PASS_AUDIT_HEARTBEAT_ONLY", "age_seconds": int((now - stamp).total_seconds()),
            "restore_readiness": "UNVERIFIED"}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="operation", required=True)
    for operation in ("replicate", "record", "audit"):
        sub = commands.add_parser(operation)
        for arg in ("archive", "gpg", "keyring"):
            sub.add_argument("--" + arg, required=True)
        if operation in ("replicate", "record"):
            for arg in ("expected-commit", "signer", "recipient"):
                sub.add_argument("--" + arg, required=True)
        if operation == "replicate":
            sub.add_argument("--source", required=True)
        elif operation == "record":
            sub.add_argument("--generation", required=True)
            sub.add_argument("--destination", required=True)
            sub.add_argument("--initialize", action="store_true")
            sub.add_argument("--previous")
            sub.add_argument("--previous-sha256")
        else:
            sub.add_argument("--ledger", required=True)
            sub.add_argument("--index-sha256", required=True)
            sub.add_argument("--max-age-hours", type=int, default=26)
            sub.add_argument("--daily-days", type=int, default=7)
            sub.add_argument("--weekly-weeks", type=int, default=4)
            sub.add_argument("--monthly-months", type=int, default=3)
    commands.choices["audit"].add_argument("--heartbeat")
    watch = commands.add_parser("watchdog")
    watch.add_argument("--heartbeat", required=True)
    watch.add_argument("--index-sha256", required=True)
    watch.add_argument("--max-age-minutes", type=int, default=120)
    args = parser.parse_args(argv)
    gpg = None
    try:
        if args.operation != "watchdog":
            gpg = GPG(args.gpg, args.keyring)
        if args.operation == "replicate":
            result = replicate(args.source, args.archive, args.expected_commit, gpg,
                               args.signer, args.recipient)
        elif args.operation == "record":
            result = record(args.archive, args.generation, args.destination, args.expected_commit,
                            gpg, args.signer, args.recipient, initialize=args.initialize,
                            previous=args.previous, previous_sha256=args.previous_sha256)
        elif args.operation == "audit":
            result = audit(args.archive, args.ledger, args.index_sha256, gpg,
                           max_age_hours=args.max_age_hours, daily_days=args.daily_days,
                           weekly_weeks=args.weekly_weeks, monthly_months=args.monthly_months)
        else:
            result = watchdog(args.heartbeat, args.index_sha256, max_age_minutes=args.max_age_minutes)
    except BackupFailure as exc:
        result = {"status": "HOLD", "reasons": [str(exc)], "restore_readiness": "UNVERIFIED"}
    except (OSError, ValueError, TypeError, KeyError, IndexError, RuntimeError, OverflowError,
            subprocess.SubprocessError):
        result = {"status": "HOLD", "reasons": ["UNAVAILABLE_OR_INVALID_INPUT"],
                  "restore_readiness": "UNVERIFIED"}
    if args.operation == "audit" and args.heartbeat:
        try:
            if gpg is None:
                raise ValueError("Monitor keyring unavailable.")
            write_heartbeat(args.heartbeat, args.archive, args.ledger, gpg,
                            args.index_sha256, result)
        except (OSError, ValueError, TypeError, KeyError, RuntimeError):
            result["status"] = "HOLD"
            result.setdefault("reasons", []).append("HEARTBEAT_WRITE_FAILED")
    print(json.dumps(result, indent=2))
    return 2 if result["status"] == "HOLD" else 0


if __name__ == "__main__":
    sys.exit(main())
