"""Standalone synthetic temp-directory tests; no application media or database."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import time
import unittest

from backend.classrooms.orphan_reconciliation import scan_old_files, summarize_candidates


class OrphanReconciliationTests(unittest.TestCase):
    def test_bounded_scan_counts_old_recent_and_ignores_other_prefixes(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            for key, data, old in (
                ("resource-assets/a.pdf", b"a", True),
                ("private/pptx-rendered/b.pdf", b"", True),
                ("resource-assets/recent.pdf", b"new", False),
                ("unrelated/private.pdf", b"outside", True),
            ):
                path = root / key
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
                if old:
                    os.utime(path, (time.time() - 86400 * 7,) * 2)
            old, scan = scan_old_files(root, time.time() - 86400 * 2, 100, 100)
            self.assertEqual(old, {"resource-assets/a.pdf": 1, "private/pptx-rendered/b.pdf": 0})
            self.assertEqual(scan["inspected"], 3)
            self.assertEqual(scan["recent"], 1)
            report = summarize_candidates(old, {"resource-assets/a.pdf"}, set(), scan, {"status": "PASS"})
            self.assertEqual(report["status"], "REVIEW_REQUIRED")
            self.assertEqual(report["by_prefix"]["private/pptx-rendered"]["zero_byte_unmatched_files"], 1)
            self.assertFalse(report["deletion_authorized"])
            self.assertTrue((root / "private/pptx-rendered/b.pdf").exists())

    def test_direct_legacy_and_asset_keys_both_protected(self):
        scan = dict(inspected=2, errors=0, links=0, file_limit=False, entry_limit=False)
        report = summarize_candidates({"resource-assets/a": 1, "resource-assets/b": 2},
                                      {"resource-assets/a"}, {"resource-assets/b"}, scan, {"status": "PASS"})
        self.assertEqual(report["unmatched_files"], 0)
        self.assertEqual(report["status"], "NO_UNMATCHED_IN_BOUNDED_SCAN")
        self.assertFalse(report["deletion_authorized"])

    def test_partial_or_absent_history_never_certifies_coverage(self):
        scan = dict(inspected=1, errors=0, links=0, file_limit=False, entry_limit=False)
        for patch, history in (({"file_limit": True}, "PASS"), ({"inspected": 0}, "PASS"),
                               ({}, "INCONCLUSIVE"), ({}, "FAIL")):
            report = summarize_candidates({}, set(), set(), {**scan, **patch}, {"status": history})
            self.assertEqual(report["status"], "REVIEW_REQUIRED" if history == "FAIL" else "INCONCLUSIVE")

    def test_directory_entry_limit_and_file_limit(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            prefix = root / "resource-assets"
            prefix.mkdir()
            for i in range(4):
                (prefix / str(i)).write_bytes(b"x")
            _, scan = scan_old_files(root, time.time(), 2, 100)
            self.assertEqual(scan["inspected"], 2)
            self.assertTrue(scan["file_limit"])
            _, scan = scan_old_files(root, time.time(), 100, 2)
            self.assertEqual(scan["entries"], 2)
            self.assertTrue(scan["entry_limit"])

    def test_invalid_caps_fail_before_scan(self):
        for limit, entries in ((0, 1), (1, 0), (True, 5), (10001, 5)):
            with self.assertRaises(ValueError):
                scan_old_files("unused", 0, limit, entries)

    def test_prefix_symlink_is_not_followed(self):
        with TemporaryDirectory() as directory, TemporaryDirectory() as outside:
            root = Path(directory)
            (Path(outside) / "pptx-rendered").mkdir()
            (Path(outside) / "pptx-rendered" / "private.pdf").write_bytes(b"private")
            try:
                (root / "private").symlink_to(outside, target_is_directory=True)
            except (OSError, NotImplementedError):
                self.skipTest("symlink unavailable")
            old, scan = scan_old_files(root, time.time(), 10, 10)
            self.assertEqual(old, {})
            self.assertEqual(scan["links"], 1)
