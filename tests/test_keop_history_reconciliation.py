"""Synthetic pagination and coverage tests; no database or application media."""
import json
from types import SimpleNamespace
import unittest
from unittest.mock import Mock
from uuid import UUID

from backend.operations.keop_history_reconciliation import (
    HISTORY_PAGE_SQL, MAX_SNAPSHOT_LIMIT, PAIR_LIMIT, reconcile_history,
)

RID = str(UUID(int=1))
RAW = json.dumps({"trace": [{"kind": "resource", "resource": {"id": RID}}]})


def resource():
    return SimpleNamespace(classroom_id="class", kind="pdf", asset_id="asset",
                           asset=SimpleNamespace(uploaded_by_id="owner"), uploaded_by_id="owner")


class HistoryReconciliationTests(unittest.TestCase):
    def run_rows(self, rows, **kwargs):
        read = Mock(side_effect=lambda offset, limit: rows[offset:offset + limit])
        resources = Mock(return_value={RID: resource()})
        guard = Mock(return_value=True)
        report = reconcile_history(len(rows), read, resources, guard, **kwargs)
        return report, read, resources, guard

    def test_all_seventy_rows_four_pages_and_global_deduplication(self):
        report, read, resources, guard = self.run_rows([("class", RAW)] * 70)
        self.assertEqual([call.args for call in read.call_args_list],
                         [(0, 20), (20, 20), (40, 20), (60, 10)])
        self.assertEqual(report["status"], "PASS")
        self.assertEqual(report["snapshots_sampled"], 70)
        self.assertTrue(report["all_snapshot_rows_parsed"])
        self.assertEqual(report["distinct_class_resource_pairs"], 1)
        resources.assert_called_once_with([RID])
        guard.assert_called_once()

    def test_cap_and_short_page_cannot_pass(self):
        report, *_ = self.run_rows([("class", RAW)] * 70, max_snapshots=25)
        self.assertEqual(report["status"], "INCONCLUSIVE")
        self.assertTrue(report["snapshot_limit_exceeded"])
        self.assertEqual(report["snapshots_sampled"], 25)
        short = reconcile_history(70, lambda o, n: [("class", RAW)],
                                  lambda ids: {RID: resource()}, lambda row: True)
        self.assertEqual(short["status"], "INCONCLUSIVE")
        self.assertFalse(short["all_snapshots_sampled"])

    def test_failure_in_older_page_overrides_partial_coverage(self):
        rows = [("class", RAW)] * 40 + [("wrong-class", RAW)] * 30
        report, *_ = self.run_rows(rows, max_snapshots=60)
        self.assertEqual(report["wrong_class_resources"], 1)
        self.assertEqual(report["status"], "FAIL")
        self.assertFalse(report["all_snapshots_sampled"])

    def test_skipped_and_unknown_shapes_never_pass(self):
        rows = [("class", RAW), ("class", None), ("class", "{}"),
                ("class", "not-json"), ("class", "x" * (1024 * 1024 + 1))]
        report, *_ = self.run_rows(rows)
        self.assertTrue(report["all_snapshots_sampled"])
        self.assertFalse(report["all_snapshot_rows_parsed"])
        self.assertEqual(report["snapshots_skipped"], 3)
        self.assertEqual(report["malformed_references_or_rows"], 1)
        self.assertEqual(report["status"], "INCONCLUSIVE")

    def test_global_reference_budget_is_bounded_and_explicit(self):
        rows = [(str(i), RAW) for i in range(1)] + [
            ("class", json.dumps({"annotations": [
                {"resource_id": str(UUID(int=i + 2))} for i in range(PAIR_LIMIT + 10)
            ]}))
        ]
        report, _, resources, guard = self.run_rows(rows)
        self.assertEqual(report["distinct_class_resource_pairs"], PAIR_LIMIT + 1)
        self.assertFalse(report["distinct_pair_count_exact"])
        self.assertTrue(report["reference_limit_exceeded"])
        self.assertEqual(report["status"], "INCONCLUSIVE")
        resources.assert_not_called()
        guard.assert_not_called()

    def test_empty_history_and_invalid_bounds(self):
        report, read, *_ = self.run_rows([])
        self.assertEqual(report["status"], "INCONCLUSIVE")
        read.assert_not_called()
        for limit in (0, True, MAX_SNAPSHOT_LIMIT + 1):
            with self.assertRaises(ValueError):
                self.run_rows([], max_snapshots=limit)

    def test_page_sql_is_deterministic_and_bounds_expanded_text(self):
        self.assertEqual(HISTORY_PAGE_SQL.count("ORDER BY created_at DESC, id DESC"), 2)
        self.assertIn("LIMIT %s OFFSET %s", HISTORY_PAGE_SQL)
        self.assertIn("octet_length(snapshot::text) <= %s", HISTORY_PAGE_SQL)
        with self.assertRaises(ValueError):
            reconcile_history(1, lambda o, n: [("class", RAW)] * 2,
                              Mock(), Mock())
