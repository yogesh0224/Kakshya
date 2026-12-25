"""Synthetic capture tests; no production credentials, databases or PostgreSQL clients."""
import hashlib
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts import keop_backup_capture as capture
from scripts import keop_backup_seal as seal
from scripts.keop_backup_verify import verify_bundle
from test_keop_backup_seal import FakeGPG, SIGNER, RECIPIENT, COMMIT

DUMP = b"PGDMP synthetic custom format header only"
PASS_TOC = {"status": "PASS_DUMP_TOC_ONLY"}


class CaptureTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.media = self.root / "media"
        self.media.mkdir()
        (self.media / "resource-assets").mkdir()
        (self.media / "resource-assets" / "private.pdf").write_bytes(b"private fixture")
        (self.media / "empty-directory").mkdir()
        self.creds = self.root / "credentials"
        self.creds.mkdir(mode=0o700)
        self.passfile = self.creds / "pgpass"
        with seal.exclusive(self.passfile) as out:
            out.write(b"127.0.0.1:5433:kakshya_test:fixture:synthetic-only\n")
        self.bin = self.root / "bin"
        self.bin.mkdir()
        self.pg_dump = self.bin / "pg_dump"
        self.pg_restore = self.bin / "pg_restore"
        self.pg_dump.touch()
        self.pg_restore.touch()
        self.destination = self.root / "capture"
        self.args = dict(media=self.media, destination=self.destination, commit=COMMIT,
                         database="kakshya_test", username="fixture", port=5433,
                         passfile=self.passfile, pg_dump=self.pg_dump, pg_restore=self.pg_restore,
                         confirm_local_quiesced=True)

    def invoke(self, *, dump_side_effect=None, toc=PASS_TOC, **overrides):
        def write_dump(executable, args, env, output):
            self.assertEqual(executable, self.pg_dump)
            self.assertIn("--host=127.0.0.1", args)
            self.assertIn("--dbname=kakshya_test", args)
            self.assertIn("--no-password", args)
            self.assertNotIn("PGPASSWORD", env)
            self.assertNotIn("DATABASE_URL", env)
            output.write(DUMP)
        with patch.object(capture, "stream_dump", side_effect=dump_side_effect or write_dump), \
                patch.object(capture, "inspect_dump", return_value=toc):
            return capture.capture(**{**self.args, **overrides})

    def test_capture_verifies_and_can_feed_sealing_stage(self):
        result = self.invoke()
        self.assertEqual(result["status"], "PASS_LOCAL_CAPTURE_ARTIFACTS_ONLY")
        self.assertEqual(result["restore_readiness"], "UNVERIFIED")
        self.assertEqual(result["media_files"], 1)
        self.assertNotIn("private.pdf", str(result))
        self.assertNotIn("synthetic-only", str(result))
        self.assertEqual({p.name for p in self.destination.iterdir()}, set(seal.FILES))
        raw = (self.destination / "media-inventory.json").read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), result["inventory_sha256"])
        verified = verify_bundle(self.destination, COMMIT, inspect_media=True,
                                 inventory_sha256=result["inventory_sha256"])
        self.assertEqual(verified["media_structure"]["inventory_comparison"]["status"],
                         "PASS_CAPTURE_INVENTORY_ONLY")
        self.assertEqual(seal.seal(self.destination, self.root / "sealed", COMMIT,
                                   result["inventory_sha256"], FakeGPG(self.root / "keys"),
                                   SIGNER, RECIPIENT)["status"], "PASS_SEALED_BACKUP_ONLY")

    def test_refuse_nonlocal_and_connection_string_before_destination(self):
        for invalid in ("postgresql://host/db", "host=localhost dbname=kakshya", "production", "kakshya;"):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                self.invoke(database=invalid)
        with self.assertRaises(ValueError):
            self.invoke(confirm_local_quiesced=False)
        with self.assertRaises(ValueError):
            self.invoke(username="user=admin")
        self.assertFalse(self.destination.exists())

    def test_environment_sanitized(self):
        with patch.dict(os.environ, {"PGHOST": "external.invalid", "PGPASSWORD": "fixture",
                                     "PGSERVICE": "external", "PGOPTIONS": "-c unknown=value",
                                     "DATABASE_URL": "synthetic", "PGSSLCERT": "external"}):
            args, env, path = capture.local_options("kakshya", "fixture", 5433, self.passfile)
        self.assertEqual(path, self.passfile)
        self.assertIn("--host=127.0.0.1", args)
        self.assertEqual(set(k for k in env if k.startswith("PG")),
                         {"PGPASSFILE", "PGCONNECT_TIMEOUT", "PGSSLMODE", "PGGSSENCMODE"})

    def test_failed_toc_and_dump_leave_incomplete_marker(self):
        with self.assertRaisesRegex(capture.CaptureFailure, "DUMP_TOC_UNVERIFIED"):
            self.invoke(toc={"status": "FAIL_OR_UNSUPPORTED_DUMP_TOC"})
        self.assertTrue((self.destination / capture.MARKER).exists())
        self.assertFalse((self.destination / "manifest.json").exists())
        other = self.root / "failed-dump"
        with self.assertRaises(capture.CaptureFailure):
            self.invoke(destination=other, dump_side_effect=capture.CaptureFailure("DUMP_FAILED"))
        self.assertTrue((other / capture.MARKER).exists())

    def test_capture_cannot_be_overwritten_or_nested(self):
        self.invoke()
        before = (self.destination / "database.dump").read_bytes()
        with self.assertRaises(ValueError):
            self.invoke()
        with self.assertRaises(ValueError):
            self.invoke(destination=self.media / "out")
        self.assertEqual((self.destination / "database.dump").read_bytes(), before)

    def test_media_changes_during_dump_fail(self):
        def change(executable, args, env, output):
            output.write(DUMP)
            (self.media / "resource-assets" / "private.pdf").write_bytes(b"changed data")
        with self.assertRaises((capture.CaptureFailure, ValueError)):
            self.invoke(dump_side_effect=change)
        self.assertTrue((self.destination / capture.MARKER).exists())

    def test_new_media_during_dump_fails_even_when_existing_files_match(self):
        def change(executable, args, env, output):
            output.write(DUMP)
            (self.media / "new.pdf").write_bytes(b"new")
        with self.assertRaisesRegex(capture.CaptureFailure, "MEDIA_CHANGED"):
            self.invoke(dump_side_effect=change)
        self.assertTrue((self.destination / capture.MARKER).exists())

    def test_seal_rejects_complete_looking_capture_with_marker(self):
        result = self.invoke()
        (self.destination / capture.MARKER).write_bytes(b"incomplete")
        output = self.root / "sealed"
        with self.assertRaisesRegex(seal.BackupFailure, "INCOMPLETE_OR_UNEXPECTED_CAPTURE"):
            seal.seal(self.destination, output, COMMIT, result["inventory_sha256"],
                      FakeGPG(self.root / "keys"), SIGNER, RECIPIENT)
        self.assertFalse(output.exists())

    def test_real_subprocess_stream_bounds_and_failure(self):
        # These are actual local child processes with synthetic bytes,
        # not PostgreSQL. No shell, no network and no real credentials.
        exe = Path(sys.executable)
        target = self.root / "stream"
        env = {key: os.environ[key] for key in ("SystemRoot", "WINDIR", "SYSTEMROOT")
               if key in os.environ}
        with target.open("wb") as out:
            capture.stream_dump(exe, ["-c", "import sys;sys.stdout.buffer.write(b'PGDMP')"],
                                env, out, limit=5, timeout=10)
        self.assertEqual(target.read_bytes(), b"PGDMP")
        for program, limit, timeout, reason in (
            ("import sys;sys.stdout.buffer.write(b'x'*100)", 10, 10, "DUMP_SIZE_LIMIT"),
            ("import sys;sys.exit(3)", 10, 10, "DUMP_FAILED"),
            ("import time;time.sleep(5)", 10, 0.1, "DUMP_TIMEOUT"),
        ):
            with self.subTest(reason=reason), target.open("wb") as out:
                with self.assertRaisesRegex(capture.CaptureFailure, reason):
                    capture.stream_dump(exe, ["-c", program], env, out, limit=limit, timeout=timeout)
            self.assertLessEqual(target.stat().st_size, limit)


if __name__ == "__main__":
    unittest.main()
