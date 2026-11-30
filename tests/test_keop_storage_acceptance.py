"""Standalone acceptance policy tests, without Django or DB."""
import json
import unittest
from types import SimpleNamespace
from unittest.mock import Mock

from backend.operations.keop_storage_acceptance import (
    REFERENCE_LIMIT, compare_history, file_acceptance, historical_ids,
    quota_comparison, section_status,
)
from backend.operations.keop_storage_reconciliation import summarize_local_assets

RID = "12121212-1212-4212-8212-121212121212"
OTHER = "34343434-3434-4434-8434-343434343434"


def resource(**changes):
    return SimpleNamespace(**{
        "classroom_id": "class", "kind": "pdf", "asset_id": "asset",
        "asset": SimpleNamespace(uploaded_by_id="owner"), "uploaded_by_id": "owner",
        **changes,
    })


class StorageAcceptanceTests(unittest.TestCase):
    def test_no_coverage_or_partial_cannot_pass_and_failures_override(self):
        self.assertEqual(section_status(failures=0, covered=False), "INCONCLUSIVE")
        self.assertEqual(section_status(failures=0, covered=True, partial=True), "INCONCLUSIVE")
        self.assertEqual(section_status(failures=1, covered=False, partial=True), "FAIL")
        self.assertEqual(section_status(failures=0, covered=True), "PASS")

    def test_quota_parity_includes_over_quota_without_calling_it_a_failure(self):
        usage = {"asset_count": 1, "original_upload_bytes": 120,
                 "original_upload_quota_bytes": 100, "original_upload_remaining_bytes": 0}
        read = Mock(return_value=usage)
        result = quota_comparison([("owner", 1, 120)], 1, 100, read)
        self.assertEqual(result["status"], "PASS")
        self.assertEqual(result["at_or_above_quota"], 1)
        self.assertEqual(quota_comparison([("owner", 1, 120)], 2, 100, read)["status"], "INCONCLUSIVE")
        self.assertEqual(quota_comparison([("owner", 1, 120)], 1, 99, read)["status"], "FAIL")
        self.assertNotIn('"owner"', json.dumps(result))

    def test_legacy_reference_shapes_are_exact_and_do_not_scan_arbitrary_text(self):
        refs, malformed = historical_ids({"trace": [
            {"kind": "resource", "resource": {"id": RID}},
            {"kind": "resource", "resourceId": RID},
            {"kind": "resource", "resource_id": OTHER},
            {"kind": "whiteboard", "resource_id": "private"},
            {"kind": "resource", "resourceId": "bad-id"},
        ], "annotations": [{"resource_id": OTHER}], "text": "private"})
        self.assertEqual(refs, {RID, OTHER})
        self.assertEqual(malformed, 1)

    def test_history_guard_positive_and_wrong_class_cases(self):
        raw = json.dumps({"annotations": [{"resource_id": RID}]})
        read = Mock(return_value={RID: resource()})
        guard = Mock(return_value=True)
        out = compare_history([("class", raw)], read, guard)
        self.assertEqual(out["status"], "PASS")
        self.assertEqual(out["pairs_checked"], 1)
        self.assertNotIn(RID, json.dumps(out))
        guard.return_value = False
        self.assertEqual(compare_history([("class", raw)], read, guard)["status"], "FAIL")
        read.return_value = {RID: resource(classroom_id="other")}
        self.assertEqual(compare_history([("class", raw)], read, guard)["wrong_class_resources"], 1)
        read.return_value = {}
        self.assertEqual(compare_history([("class", raw)], read, guard)["missing_resources"], 1)

    def test_history_provenance_and_unmeasured_legacy_material(self):
        raw = json.dumps({"trace": [{"kind": "resource", "resource_id": RID}]})
        guard = Mock(return_value=True)
        out = compare_history([("class", raw)], lambda _: {
            RID: resource(uploaded_by_id="someone-else"),
        }, guard)
        self.assertEqual(out["invalid_asset_provenance"], 1)
        self.assertEqual(out["status"], "FAIL")
        out = compare_history([("class", raw)], lambda _: {
            RID: resource(asset_id=None, asset=None),
        }, guard)
        self.assertEqual(out["status"], "INCONCLUSIVE")

    def test_history_pair_budget_and_missing_snapshot_skip(self):
        rows = [(str(i), json.dumps({"annotations": [{"resource_id": RID}]}))
                for i in range(REFERENCE_LIMIT + 1)]
        read = Mock()
        out = compare_history(rows, read, Mock())
        self.assertTrue(out["reference_limit_exceeded"])
        self.assertEqual(out["status"], "INCONCLUSIVE")
        read.assert_not_called()
        out = compare_history([("class", None)], read, Mock())
        self.assertEqual(out["snapshots_skipped"], 1)
        self.assertEqual(out["status"], "INCONCLUSIVE")

    def test_file_acceptance_missing_derivative_coverage_not_a_pass(self):
        metadata = {"empty_original_references": 0}
        files = summarize_local_assets([("original", "", 10)], None, 1,
                                       Mock(return_value=("measured", 10)))
        out = file_acceptance(metadata, files, 0, 0)
        self.assertEqual(out["originals_status"], "PASS")
        self.assertEqual(out["derivatives_status"], "INCONCLUSIVE")
        self.assertEqual(file_acceptance(metadata, files, 0, 1)["derivatives_status"], "FAIL")
        self.assertEqual(file_acceptance(metadata, files, 1, 0)["originals_status"], "FAIL")
        files = summarize_local_assets([("original", "", 10)], None, 1,
                                       Mock(return_value=("measured", 11)))
        self.assertEqual(file_acceptance(metadata, files, 0, 0)["originals_status"], "FAIL")
