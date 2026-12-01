"""Synthetic backup checks; no real client, database, backups or extraction."""
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts.keop_backup_dump_inspect import inspect_dump
from scripts.keop_backup_inventory import read_inventory
from scripts.keop_backup_media_inspect import inspect_tar
from test_keop_backup_media_inspect import archive, file


def identity(raw):
    return len(raw), hashlib.sha256(raw).hexdigest()


class BackupCompletionTests(unittest.TestCase):
    def test_inventory_compares_exact_case_bytes_and_extra_files(self):
        expected = {"a": identity(b"abc"), "b": identity(b"good"), "c": identity(b"x")}
        result = inspect_tar(io.BytesIO(archive([file("a"), file("b", b"evil"), file("C", b"x")])),
                             expected_inventory=expected)["inventory_comparison"]
        self.assertEqual(result["status"], "FAIL_CAPTURE_INVENTORY")
        self.assertEqual((result["matched_files"], result["mismatched_files"],
                          result["missing_files"], result["unexpected_files"]), (1, 1, 1, 1))
        self.assertNotIn("evil", str(result))

    def test_inventory_exact_match_including_empty_bytes(self):
        result = inspect_tar(io.BytesIO(archive([file("./a"), file("b", b"")])),
                             expected_inventory={"a": identity(b"abc"), "b": identity(b"")})
        self.assertEqual(result["inventory_comparison"]["status"], "PASS_CAPTURE_INVENTORY_ONLY")
        self.assertEqual(result["restore_readiness"], "UNVERIFIED")

    def test_inventory_bound_to_manifest_and_independent_digest(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            manifest = {"backup_commit": "a" * 40, "artifacts": {
                "database": {"sha256": "b" * 64}, "private_media": {"sha256": "c" * 64}}}
            data = {"format_version": 1, "backup_commit": "a" * 40,
                    "database_sha256": "b" * 64, "private_media_sha256": "c" * 64,
                    "files": [{"key": "a", "bytes": 3, "sha256": identity(b"abc")[1]}]}
            def write():
                raw = json.dumps(data).encode()
                (root / "media-inventory.json").write_bytes(raw)
                return identity(raw)[1]
            digest = write()
            self.assertEqual(read_inventory(root, digest, manifest), {"a": identity(b"abc")})
            with self.assertRaises(ValueError):
                read_inventory(root, "d" * 64, manifest)
            data["database_sha256"] = "e" * 64
            with self.assertRaises(ValueError):
                read_inventory(root, write(), manifest)
            data["database_sha256"] = "b" * 64
            data["files"].append({**data["files"][0], "key": "A"})
            with self.assertRaises(ValueError):
                read_inventory(root, write(), manifest)

    def test_dump_client_only_list_and_suppressed_output(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            tool = root / "pg_restore.exe"
            tool.touch()
            raw = b"PGDMPsynthetic"
            (root / "database.dump").write_bytes(raw)
            expected = {"bytes": len(raw), "sha256": identity(raw)[1]}
            with patch("scripts.keop_backup_dump_inspect.subprocess.run") as run:
                def check_stdin(*args, **kwargs):
                    self.assertEqual(os.read(kwargs["stdin"].fileno(), 5), b"PGDMP")
                    return subprocess.CompletedProcess(args[0], 0)
                run.side_effect = check_stdin
                report = inspect_dump(root, expected, str(tool))
                self.assertEqual(report["status"], "PASS_DUMP_TOC_ONLY")
                args, kwargs = run.call_args
                self.assertEqual(args[0], [str(tool), "--list", "--format=custom"])
                self.assertFalse(kwargs["shell"])
                self.assertEqual(kwargs["stdout"], subprocess.DEVNULL)
                self.assertEqual(kwargs["stderr"], subprocess.DEVNULL)
                self.assertFalse(any(key.startswith("PG") for key in kwargs["env"]))
                self.assertEqual(kwargs["timeout"], 60)

    def test_dump_mismatch_and_untrusted_client_never_launch(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            tool = root / "pg_restore.exe"
            tool.touch()
            raw = b"PGDMPsynthetic"
            (root / "database.dump").write_bytes(raw)
            with patch("scripts.keop_backup_dump_inspect.subprocess.run") as run:
                self.assertEqual(inspect_dump(root, {}, "pg_restore")["status"],
                                 "INCONCLUSIVE_TRUSTED_CLIENT_REQUIRED")
                self.assertEqual(inspect_dump(root, {"bytes": len(raw), "sha256": "0" * 64},
                                              str(tool))["status"], "FAIL_OR_UNAVAILABLE_DUMP_TOC")
                run.assert_not_called()

    def test_dump_timeout_and_nonzero_are_not_pass(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            tool = root / "pg_restore.exe"
            tool.touch()
            raw = b"PGDMPsynthetic"
            (root / "database.dump").write_bytes(raw)
            expected = {"bytes": len(raw), "sha256": identity(raw)[1]}
            with patch("scripts.keop_backup_dump_inspect.subprocess.run") as run:
                run.return_value.returncode = 1
                self.assertEqual(inspect_dump(root, expected, str(tool))["status"], "FAIL_OR_UNSUPPORTED_DUMP_TOC")
                run.side_effect = subprocess.TimeoutExpired("synthetic", 60)
                self.assertEqual(inspect_dump(root, expected, str(tool))["status"], "INCONCLUSIVE_DUMP_TOC_TIMEOUT")
