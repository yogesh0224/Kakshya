"""Mock PostgreSQL cursor and local metadata tests; no Django or DB."""
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from backend.operations.keop_storage_reconciliation import (
    ASSET_SAMPLE_SQL, JSON_FIELDS, SAMPLE_LIMIT, TABLES, collect_database,
    local_file_size, summarize_local_assets,
)


class StorageReconciliationTests(unittest.TestCase):
    def test_database_aggregate_uses_bounded_samples_and_never_emits_keys(self):
        cursor = Mock()
        cursor.fetchone.side_effect = (
            [(1, 40, 1, 1, 0)] + [(100, 50, 150)] * len(TABLES)
            + [(2, 1, 20, 20, 20)] * len(JSON_FIELDS)
        )
        cursor.fetchall.return_value = [("resource-assets/private/a.pdf", "private/pptx-rendered/b.pdf", 40)]
        report, rows = collect_database(cursor)
        self.assertEqual(report["asset_metadata"]["declared_original_bytes"], 40)
        self.assertEqual(report["relation_allocation"]["class_memory"]["total_relation_bytes"], 150)
        self.assertEqual(report["recent_json_samples"]["moment_ink"]["non_null_rows"], 1)
        self.assertNotIn("private/a.pdf", json.dumps(report))
        self.assertEqual(len(rows), 1)
        cursor.execute.assert_any_call(ASSET_SAMPLE_SQL, (SAMPLE_LIMIT,))
        self.assertEqual(sum("pg_column_size" in call.args[0] for call in cursor.execute.call_args_list), 5)

    def test_distinct_keys_not_double_counted_and_missing_is_partial(self):
        rows = [("a", "d", 10), ("a", "d", 11), ("missing", "", 5)]
        inspect = Mock(side_effect=[("measured", 10), ("missing", None), ("measured", 20)])
        report = summarize_local_assets(rows, None, 3, inspect)
        self.assertEqual(report["status"], "PARTIAL")
        self.assertEqual(report["originals"]["measured_logical_bytes"], 10)
        self.assertEqual(report["originals"]["duplicate_references"], 1)
        self.assertEqual(report["originals"]["metadata_size_mismatch_rows"], 1)
        self.assertEqual(report["rendered_pdfs"]["measured_logical_bytes"], 20)
        self.assertEqual(inspect.call_count, 3)

    def test_truncated_sample_is_not_complete(self):
        report = summarize_local_assets([], None, 501, Mock())
        self.assertFalse(report["all_asset_rows_sampled"])
        self.assertEqual(report["status"], "PARTIAL")

    def test_local_stat_measures_only_regular_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / "resource-assets"
            folder.mkdir()
            (folder / "file.pdf").write_bytes(b"12345")
            self.assertEqual(local_file_size(root, "resource-assets/file.pdf", "resource-assets"), ("measured", 5))
            self.assertEqual(local_file_size(root, "resource-assets/no.pdf", "resource-assets"), ("missing", None))
            self.assertEqual(local_file_size(root, "resource-assets", "resource-assets"), ("unsafe", None))

    def test_unsafe_paths_rejected_before_stat(self):
        for key in ("../secret", "resource-assets/../secret", "resource-assets//file",
                    "resource-assets/C:secret", "resource-assets/a\\b", "resource-assets/a.",
                    "resource-assets/a\x00b", "/resource-assets/file"):
            with self.subTest(key=key), patch("pathlib.Path.lstat") as inspect:
                self.assertEqual(local_file_size(".", key, "resource-assets"), ("unsafe", None))
                inspect.assert_not_called()

    def test_link_and_windows_reparse_points_are_not_followed(self):
        for info in (SimpleNamespace(st_mode=0o120777),
                     SimpleNamespace(st_mode=0o040755, st_file_attributes=0x400)):
            with patch("pathlib.Path.lstat", return_value=info) as inspect:
                self.assertEqual(local_file_size(".", "resource-assets/file.pdf", "resource-assets"), ("unsafe", None))
                inspect.assert_called_once()
