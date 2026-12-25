"""Synthetic archive and retention tests; no real keys/cloud/production data."""
from datetime import datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts import keop_backup_archive as archive
from scripts import keop_backup_seal as seal
from test_keop_backup_seal import COMMIT, NOW, SIGNER, RECIPIENT, FakeGPG, fixture


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.gpg = FakeGPG(self.root / "keys")
        self.archive = self.root / "archive"
        self.archive.mkdir()
        self.ledger = self.root / "ledger"
        self.ledger.mkdir()

    def source(self, name, stamp=NOW, commit=COMMIT, signer=SIGNER, recipient=RECIPIENT):
        src = self.root / (name + "-plain")
        sealed = self.root / (name + "-sealed")
        digest = fixture(src, stamp)
        if commit != COMMIT:
            # A synthetic generation from a different reviewed commit.
            for filename in ("manifest.json", "media-inventory.json"):
                path = src / filename
                data = json.loads(path.read_bytes())
                data["backup_commit"] = commit
                path.write_bytes(json.dumps(data).encode())
            digest = hashlib.sha256((src / "media-inventory.json").read_bytes()).hexdigest()
        seal.seal(src, sealed, commit, digest, self.gpg, signer, recipient, NOW)
        return sealed

    def replicate(self, name, stamp=NOW, commit=COMMIT, signer=SIGNER, recipient=RECIPIENT):
        source = self.source(name, stamp, commit, signer, recipient)
        result = archive.replicate(source, self.archive, commit, self.gpg, signer, recipient, NOW)
        self.assertEqual(result["status"], "PASS_SEPARATE_COPY_BYTES_ONLY")
        self.assertEqual(result["immutability"], "UNVERIFIED")
        return source, result["generation"]

    def record(self, generation, name, previous=None, digest=None, commit=COMMIT,
               signer=SIGNER, recipient=RECIPIENT):
        target = self.ledger / name
        report = archive.record(self.archive, generation, target, commit, self.gpg, signer, recipient,
                                initialize=previous is None, previous=previous,
                                previous_sha256=digest, now=NOW)
        return target, report["index_sha256"]

    def audit(self, path, digest, **kwargs):
        return archive.audit(self.archive, path, digest, self.gpg,
                             daily_days=kwargs.pop("daily_days", 0),
                             weekly_weeks=kwargs.pop("weekly_weeks", 0),
                             monthly_months=kwargs.pop("monthly_months", 0),
                             now=kwargs.pop("now", NOW), **kwargs)

    def test_separate_copy_survives_source_loss_and_cannot_overwrite(self):
        source, generation = self.replicate("one")
        destination = self.archive / generation
        for name in seal.SEALED:
            self.assertEqual((source / name).read_bytes(), (destination / name).read_bytes())
        with self.assertRaises(FileExistsError):
            archive.replicate(source, self.archive, COMMIT, self.gpg, SIGNER, RECIPIENT, NOW)
        path, digest = self.record(generation, "index-1")
        shutil.rmtree(source)  # disposable synthetic source only
        result = self.audit(path, digest)
        self.assertEqual(result["status"], "PASS_ARCHIVE_COVERAGE_ONLY")
        self.assertEqual(result["verified_generations"], 1)
        self.assertEqual(result["restore_readiness"], "UNVERIFIED")

    def test_deleted_generation_detected_even_with_newer_valid_copy(self):
        _, first = self.replicate("old", NOW - timedelta(days=1))
        path, digest = self.record(first, "index-1")
        _, second = self.replicate("new")
        latest, latest_digest = self.record(second, "index-2", path, digest)
        shutil.rmtree(self.archive / first)
        report = self.audit(latest, latest_digest)
        self.assertEqual(report["status"], "HOLD")
        self.assertIn("RECORDED_GENERATION_MISSING", report["reasons"])
        self.assertEqual(report["verified_generations"], 1)
        self.assertEqual(report["missing_generations"], 1)

    def test_unregistered_and_partial_entries_are_not_healthy(self):
        _, generation = self.replicate("one")
        path, digest = self.record(generation, "index-1")
        (self.archive / "unrecorded").mkdir()
        report = self.audit(path, digest)
        self.assertIn("UNREGISTERED_ARCHIVE_ENTRY", report["reasons"])
        self.assertEqual(report["unregistered_entries"], 1)

    def test_changed_ciphertext_and_invalid_signature(self):
        _, first = self.replicate("first", NOW - timedelta(days=1))
        path, digest = self.record(first, "index-1")
        _, second = self.replicate("second")
        latest, latest_digest = self.record(second, "index-2", path, digest)
        (self.archive / first / "database.dump.gpg").write_bytes(b"altered")
        (self.archive / second / seal.SIGNATURE).write_bytes(b"altered")
        report = self.audit(latest, latest_digest)
        self.assertEqual(report["invalid_generations"], 2)
        self.assertIn("GENERATION_INTEGRITY_FAILED", report["reasons"])
        self.assertIn("STALE_OR_NO_VERIFIED_BACKUP", report["reasons"])

    def test_ledger_rollback_tampering_and_no_overwrite(self):
        _, first = self.replicate("first", NOW - timedelta(days=1))
        path, digest = self.record(first, "index-1")
        _, second = self.replicate("second")
        latest, latest_digest = self.record(second, "index-2", path, digest)
        # The monitor must receive the newest digest independently.
        with self.assertRaisesRegex(seal.BackupFailure, "INDEX_DIGEST_MISMATCH"):
            self.audit(path, latest_digest)
        original = latest.read_bytes()
        with self.assertRaises((FileExistsError, ValueError)):
            self.record(second, "index-2", path, digest)
        self.assertEqual(latest.read_bytes(), original)
        latest.write_bytes(original + b" ")
        with self.assertRaisesRegex(seal.BackupFailure, "INDEX_DIGEST_MISMATCH"):
            self.audit(latest, latest_digest)

    def test_append_requires_previous_anchor_and_monotonic_time(self):
        _, first = self.replicate("first")
        path, digest = self.record(first, "index-1")
        _, older = self.replicate("older", NOW - timedelta(days=2))
        with self.assertRaisesRegex(seal.BackupFailure, "NONMONOTONIC_INDEX"):
            self.record(older, "index-2", path, digest)
        with self.assertRaisesRegex(seal.BackupFailure, "PREVIOUS_INDEX_REQUIRED"):
            archive.record(self.archive, first, self.ledger / "new", COMMIT, self.gpg,
                           SIGNER, RECIPIENT, now=NOW)
        with self.assertRaisesRegex(seal.BackupFailure, "INDEX_DIGEST_MISMATCH"):
            self.record(older, "index-3", path, "0" * 64)

    def test_ledger_binds_generation_key_pins_and_commit_across_rotation(self):
        _, first = self.replicate("first", NOW - timedelta(days=1))
        path, digest = self.record(first, "index-1")
        commit, signer, recipient = "b" * 40, "C" * 40, "D" * 40
        _, second = self.replicate("second", commit=commit, signer=signer, recipient=recipient)
        latest, latest_digest = self.record(second, "index-2", path, digest,
                                            commit=commit, signer=signer, recipient=recipient)
        report = self.audit(latest, latest_digest)
        self.assertEqual(report["verified_generations"], 2)
        self.assertEqual(report["status"], "PASS_ARCHIVE_COVERAGE_ONLY")
        with self.assertRaisesRegex(seal.BackupFailure, "SIGNATURE_UNVERIFIED"):
            self.record(second, "wrong", path, digest, commit=commit,
                        signer=SIGNER, recipient=recipient)

    def test_stale_and_missing_coverage_fail_closed(self):
        _, gen = self.replicate("one", NOW - timedelta(days=2))
        path, digest = self.record(gen, "index-1")
        result = self.audit(path, digest, daily_days=7, weekly_weeks=4, monthly_months=3)
        self.assertIn("STALE_OR_NO_VERIFIED_BACKUP", result["reasons"])
        self.assertIn("RETENTION_COVERAGE_GAP", result["reasons"])
        self.assertEqual(result["retention_utc_closed_periods"]["daily"],
                         {"required": 7, "covered": 1, "missing": 6})

    def test_calendar_boundaries_and_distinct_periods(self):
        now = datetime(2027, 1, 1, 10, tzinfo=timezone.utc)
        stamps = [datetime(2026, 12, 31, 23, tzinfo=timezone.utc),
                  datetime(2026, 12, 31, 12, tzinfo=timezone.utc),
                  datetime(2026, 12, 30, 12, tzinfo=timezone.utc),
                  datetime(2026, 12, 22, 12, tzinfo=timezone.utc),
                  datetime(2026, 11, 1, 12, tzinfo=timezone.utc), now]
        result = archive.coverage(stamps, now, 2, 1, 2)
        self.assertEqual(result["daily"]["missing"], 0)
        self.assertEqual(result["weekly"]["missing"], 0)
        self.assertEqual(result["monthly"]["missing"], 0)
        self.assertEqual(result["daily"]["covered"], 2)

    def test_archive_overlap_traversal_and_bad_index_fail(self):
        source = self.source("one")
        with self.assertRaises(ValueError):
            archive.replicate(source, source, COMMIT, self.gpg, SIGNER, RECIPIENT, NOW)
        with self.assertRaisesRegex(seal.BackupFailure, "INVALID_GENERATION_ID"):
            self.record("../outside", "index")
        _, generation = self.replicate("two")
        path, digest = self.record(generation, "index-1")
        with self.assertRaises(ValueError):
            archive.audit(self.archive, self.archive / "ledger.json", digest, self.gpg, now=NOW)
        data = json.loads(path.read_bytes())
        data["generations"][0]["generation"] = "../outside"
        raw = json.dumps(data).encode()
        with self.assertRaisesRegex(seal.BackupFailure, "INVALID_INDEX"):
            archive.validate_index(raw, NOW)

    def test_interrupted_copy_never_registered_or_overwritten(self):
        source = self.source("one")
        original = archive.exclusive
        def broken(path):
            if path.name == seal.RECEIPT:
                raise OSError("synthetic interruption")
            return original(path)
        with patch.object(archive, "exclusive", side_effect=broken):
            with self.assertRaises(OSError):
                archive.replicate(source, self.archive, COMMIT, self.gpg, SIGNER, RECIPIENT, NOW)
        generation = archive.generation_id((source / seal.RECEIPT).read_bytes())
        self.assertFalse((self.archive / generation / seal.RECEIPT).exists())
        with self.assertRaises((OSError, ValueError)):
            self.record(generation, "partial")
        with self.assertRaises(FileExistsError):
            archive.replicate(source, self.archive, COMMIT, self.gpg, SIGNER, RECIPIENT, NOW)

    def test_independent_watchdog_detects_missing_stale_failed_and_older_audit(self):
        _, gen = self.replicate("one")
        ledger, digest = self.record(gen, "index-1")
        report = self.audit(ledger, digest)
        heartbeat = self.ledger / "slot-001.json"
        with self.assertRaisesRegex(seal.BackupFailure, "AUDIT_HEARTBEAT_MISSING"):
            archive.watchdog(heartbeat, digest, now=NOW)
        archive.write_heartbeat(heartbeat, self.archive, ledger, self.gpg, digest, report, NOW)
        self.assertEqual(archive.watchdog(heartbeat, digest, now=NOW)["status"],
                         "PASS_AUDIT_HEARTBEAT_ONLY")
        with self.assertRaisesRegex(seal.BackupFailure, "AUDIT_OF_OLDER_OR_UNKNOWN_INDEX"):
            archive.watchdog(heartbeat, "0" * 64, now=NOW)
        with self.assertRaisesRegex(seal.BackupFailure, "AUDIT_HEARTBEAT_STALE"):
            archive.watchdog(heartbeat, digest, now=NOW + timedelta(minutes=121))
        with self.assertRaises(FileExistsError):
            archive.write_heartbeat(heartbeat, self.archive, ledger, self.gpg, digest, report, NOW)
        with self.assertRaises(ValueError):
            archive.write_heartbeat(self.archive / "heartbeat", self.archive, ledger,
                                    self.gpg, digest, report, NOW)
        failed = self.ledger / "slot-002.json"
        archive.write_heartbeat(failed, self.archive, ledger, self.gpg, digest,
                                {"status": "HOLD"}, NOW)
        with self.assertRaisesRegex(seal.BackupFailure, "LAST_AUDIT_FAILED"):
            archive.watchdog(failed, digest, now=NOW)


if __name__ == "__main__":
    unittest.main()
