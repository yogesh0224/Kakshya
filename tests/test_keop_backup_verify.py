"""Tiny synthetic file tests; never open a real backup or database."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from scripts.keop_backup_verify import (
    ARTIFACTS, MAX_ARTIFACT_BYTES, MAX_MANIFEST, validate_manifest, verify_bundle,
)

COMMIT = "a" * 40
NOW = datetime(2026, 11, 30, 16, tzinfo=timezone.utc)


class BackupVerifyTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name).resolve()
        self.data = {"format_version": 1, "backup_commit": COMMIT,
                     "captured_at_utc": NOW.isoformat(), "capture_consistency": "unverified",
                     "artifacts": {}}
        for label, (name, magic) in ARTIFACTS.items():
            raw = magic + b"synthetic bytes, not a real backup"
            (self.root / name).write_bytes(raw)
            self.data["artifacts"][label] = {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
        self.write_manifest()

    def write_manifest(self):
        (self.root / "manifest.json").write_text(json.dumps(self.data), encoding="utf-8")

    def verify(self):
        return verify_bundle(self.root, COMMIT, now=NOW)

    def test_paired_match_never_certifies_restore(self):
        report = self.verify()
        self.assertEqual(report["status"], "PASS_ARTIFACT_INTEGRITY_ONLY")
        self.assertEqual(report["restore_readiness"], "UNVERIFIED")
        self.assertEqual(report["capture_consistency_operator_declaration"], "unverified")
        self.assertNotIn(str(self.root), json.dumps(report))
        self.assertNotIn("synthetic bytes", json.dumps(report))
        for row in report["artifacts"].values():
            self.assertEqual(row["status"], "MATCH")

    def test_same_length_mutation_detected(self):
        path = self.root / "database.dump"
        raw = path.read_bytes()
        path.write_bytes(raw[:-1] + b"X")
        report = self.verify()
        self.assertEqual(report["status"], "FAIL_ARTIFACT_INTEGRITY")
        self.assertEqual(report["artifacts"]["database"]["status"], "DIGEST_MISMATCH")

    def test_missing_media_cannot_pass(self):
        (self.root / "private-media.tar.gz").unlink()
        self.assertEqual(self.verify()["artifacts"]["private_media"]["status"], "MISSING")

    def test_length_and_header_mismatch_detected(self):
        path = self.root / "database.dump"
        raw = path.read_bytes()
        path.write_bytes(raw + b"x")
        self.assertEqual(self.verify()["artifacts"]["database"]["status"], "SIZE_MISMATCH")
        path.write_bytes(b"X" + raw[1:])
        self.assertEqual(self.verify()["artifacts"]["database"]["status"], "HEADER_MISMATCH")

    def test_directory_instead_of_artifact_refused(self):
        path = self.root / "database.dump"
        path.unlink()
        path.mkdir()
        self.assertEqual(self.verify()["artifacts"]["database"]["status"],
                         "UNSAFE_UNREADABLE_OR_CHANGED")

    def test_manifest_cannot_select_arbitrary_paths_or_commit(self):
        self.data["artifacts"]["database"]["path"] = "../private"
        self.write_manifest()
        with self.assertRaises(ValueError):
            self.verify()
        del self.data["artifacts"]["database"]["path"]
        self.write_manifest()
        with self.assertRaises(ValueError):
            verify_bundle(self.root, "b" * 40, now=NOW)

    def test_timestamp_version_and_capture_mode_validation(self):
        for key, value in (
            ("captured_at_utc", "2026-11-30T16:00:01+00:00"),
            ("captured_at_utc", "2026-11-30T16:00:00"),
            ("format_version", True), ("capture_consistency", "secret"),
        ):
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                validate_manifest({**self.data, key: value}, COMMIT, NOW)

    def test_invalid_artifact_size_digest_and_duplicate_manifest_refused(self):
        for key, value in (("bytes", True), ("bytes", MAX_ARTIFACT_BYTES + 1), ("sha256", "private")):
            old = self.data["artifacts"]["database"][key]
            self.data["artifacts"]["database"][key] = value
            with self.assertRaises(ValueError):
                validate_manifest(self.data, COMMIT, NOW)
            self.data["artifacts"]["database"][key] = old
        (self.root / "manifest.json").write_text('{"format_version":1,"format_version":1}', encoding="utf-8")
        with self.assertRaises(ValueError):
            self.verify()
        (self.root / "manifest.json").write_bytes(b"x" * (MAX_MANIFEST + 1))
        with self.assertRaises(ValueError):
            self.verify()

    def test_empty_and_partial_manifest_cannot_pass(self):
        del self.data["artifacts"]["private_media"]
        self.write_manifest()
        with self.assertRaises(ValueError):
            self.verify()
