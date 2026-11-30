"""Standalone repetition measurements; no Django or database access."""
import json
import unittest
from unittest.mock import Mock

from backend.operations.keop_memory_growth import (
    SAMPLE_SQL, SAMPLE_LIMIT, MAX_TEXT_BYTES, collect, compact,
    measure_snapshot, synthetic_snapshot, synthetic_matrix,
)


class MemoryGrowthTests(unittest.TestCase):
    def test_repeat_counts_are_exact_and_target_scoped(self):
        stroke = {"id": "s", "points": [{"x": 1, "y": 2}]}
        snap = {"schema_version": 1, "trace": [
            {"kind": "resource", "resource": {"id": "private", "position": p},
             "strokes_snapshot": [stroke]} for p in (1, 1, 2)
        ], "annotations": []}
        out = measure_snapshot(snap)
        self.assertEqual(out["stroke_occurrences"], 3)
        self.assertEqual(out["unique_target_stroke_tokens"], 2)
        self.assertEqual(out["repeated_stroke_token_bytes"], len(compact(stroke)))
        self.assertNotIn("private", json.dumps(out))

    def test_changed_ink_and_final_annotation_are_distinct_or_exact(self):
        snap = synthetic_snapshot(10, 2)
        out = measure_snapshot(snap)
        self.assertEqual(out["stroke_occurrences"], 25)
        self.assertEqual(out["unique_target_stroke_tokens"], 10)
        snap["annotations"][0]["strokes"] = [
            {**snap["annotations"][0]["strokes"][0], "width": 8}
        ]
        self.assertEqual(measure_snapshot(snap)["unique_target_stroke_tokens"], 11)

    def test_null_empty_missing_and_unsupported_are_separate(self):
        snap = {"schema_version": 1, "trace": [
            {"kind": "whiteboard", "whiteboard": {"id": "a"}, **fields}
            for fields in ({}, {"strokes_snapshot": None}, {"strokes_snapshot": []},
                           {"strokes_snapshot": [None]})
        ], "annotations": []}
        out = measure_snapshot(snap)
        for field in ("null_ink_fields", "empty_ink_fields", "missing_ink_fields", "unsupported_rows"):
            self.assertEqual(out[field], 1)
        self.assertEqual(out["stroke_occurrences"], 0)

    def test_invalid_snapshot_versions_and_shapes_not_measured(self):
        for snap in (None, {}, {"schema_version": True, "trace": [], "annotations": []},
                     {"schema_version": 2, "trace": [], "annotations": []},
                     {"schema_version": 1, "trace": {}, "annotations": []}):
            self.assertIsNone(measure_snapshot(snap))

    def test_read_only_sample_skips_oversize_and_unknown_without_exporting_contents(self):
        raw = json.dumps(synthetic_snapshot(10, 1))
        cursor = Mock()
        cursor.fetchall.return_value = [(123, len(raw), raw),
                                       (100, MAX_TEXT_BYTES + 1, None),
                                       (50, 2, "{}")]
        result = collect(cursor)
        cursor.execute.assert_called_once_with(SAMPLE_SQL, (SAMPLE_LIMIT, MAX_TEXT_BYTES))
        self.assertEqual(result["measured"], 1)
        self.assertEqual(result["oversized_skipped"], 1)
        self.assertEqual(result["unsupported_snapshots_skipped"], 1)
        self.assertEqual(result["measured_postgres_datum_bytes"], 123)
        self.assertEqual(result["status"], "PARTIAL_OR_EMPTY")
        self.assertNotIn("synthetic-", json.dumps(result))

    def test_synthetic_matrix_covers_fixed_density_and_revisit_cases(self):
        rows = synthetic_matrix()
        self.assertEqual(len(rows), 9)
        for row in rows:
            self.assertEqual(row["unique_target_stroke_tokens"], row["moments"])
            expected = row["moments"] * (row["visits_per_target"] + 3) // 2
            self.assertEqual(row["stroke_occurrences"], expected)
            self.assertGreater(row["compact_snapshot_bytes"], row["gzip_snapshot_bytes"])
        self.assertGreater(rows[-1]["repeated_stroke_token_bytes"], rows[-3]["repeated_stroke_token_bytes"])
