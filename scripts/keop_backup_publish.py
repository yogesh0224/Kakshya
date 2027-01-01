"""Seal an existing quiet capture and verify a separate mounted archive.

Only use trusted private directories with a single writer. No database access,
network setup, pruning, key generation, decryption or scheduling.
"""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from scripts import keop_backup_archive as archive
from scripts import keop_backup_seal as seal


def publish(*, source, staging, destination, ledger, commit, inventory_sha256,
            signer, recipient, writer, verifier, initialize=False, previous=None,
            previous_sha256=None, now=None):
    audit_time = now
    now = now or datetime.now(timezone.utc)
    source, staging, destination = map(seal.root_dir, (source, staging, destination))
    ledger = Path(os.path.abspath(ledger))
    ledger_root = seal.root_dir(ledger.parent)
    seal.separate(source, staging, destination, ledger_root, writer.home, verifier.home)
    if os.path.lexists(ledger):
        raise FileExistsError("Choose a new ledger snapshot.")
    expected = set()
    rows = []
    if initialize:
        if previous is not None or previous_sha256 is not None:
            raise ValueError("Unexpected previous ledger.")
    else:
        if not previous or not previous_sha256:
            raise ValueError("Previous ledger and independent digest required.")
        prior = archive.ledger_path(previous, destination, verifier)
        rows = archive.read_index(prior, previous_sha256, now)["generations"]
        if len(rows) >= archive.MAX_GENERATIONS:
            raise ValueError("Archive generation limit reached.")
        expected = {row["generation"] for row in rows}
    if {entry.name for entry in destination.iterdir()} != expected:
        raise ValueError("Reconcile missing or unregistered generations first.")
    with TemporaryDirectory(dir=staging) as scratch:
        sealed = Path(scratch) / "sealed"
        seal.seal(source, sealed, commit, inventory_sha256, writer, signer, recipient, now)
        seal.monitor(sealed, commit, verifier, signer, recipient, now=now)
        if rows:
            _, _, stamp = seal.checked_receipt(sealed, commit, verifier, signer, recipient, now)
            if stamp <= seal.timestamp(rows[-1]["captured_at_utc"], now):
                raise ValueError("Capture must be newer than the previous generation.")
        copied = archive.replicate(sealed, destination, commit, verifier, signer, recipient, now)
    generation = copied["generation"]
    index = archive.record(destination, generation, ledger, commit, verifier, signer,
                           recipient, initialize=initialize, previous=previous,
                           previous_sha256=previous_sha256, now=now)
    # Audit every generation. Historical retention is an independent policy.
    report = archive.audit(destination, ledger, index["index_sha256"], verifier,
                           daily_days=0, weekly_weeks=0, monthly_months=0,
                           now=audit_time)
    if report["status"] != "PASS_ARCHIVE_COVERAGE_ONLY":
        raise ValueError("Archive verification failed.")
    return {"status": "PASS_ENCRYPTED_COPY_ONLY", "generation": generation,
            "captured_at_utc": copied["captured_at_utc"],
            "index_sha256": index["index_sha256"],
            "verified_generations": report["verified_generations"],
            "restore_readiness": "UNVERIFIED"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("source", "staging", "destination", "ledger", "commit", "inventory-sha256",
                 "signer", "recipient", "gpg", "writer", "verifier"):
        parser.add_argument("--" + name, required=True)
    parser.add_argument("--initialize", action="store_true")
    parser.add_argument("--previous")
    parser.add_argument("--previous-sha256")
    args = vars(parser.parse_args())
    try:
        exe = args.pop("gpg")
        for key in ("writer", "verifier"):
            args[key] = seal.GPG(exe, args[key])
        result = publish(**args)
    except (OSError, ValueError, TypeError, KeyError, RuntimeError,
            OverflowError, subprocess.SubprocessError):
        print('{"status":"HOLD","restore_readiness":"UNVERIFIED"}', file=sys.stderr)
        return 1
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
