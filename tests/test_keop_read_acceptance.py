"""Independent reference/coverage tests with no Django or database."""
import unittest
from backend.operations.keop_read_acceptance import reference_ids, reference_trace, section_status

A = "12121212-1212-4212-8212-121212121212"
B = "23232323-2323-4232-8232-232323232323"


def resource(identifier):
    return {"kind": "resource", "resource": {"id": identifier}}


class ReadAcceptanceTests(unittest.TestCase):
    def test_reference_ids_ignore_malformed_and_nonresource_moments(self):
        self.assertEqual(reference_ids({"trace": [
            resource(A), resource(A), resource(B), resource("invalid"),
            None, {"kind": "whiteboard", "resource": {"id": B}},
            {"kind": "resource", "resource": []},
        ]}), {A, B})

    def test_reference_trace_preserves_exact_visible_order_and_duplicates(self):
        board = {"kind": "whiteboard", "whiteboard": {"id": "board"}}
        snapshot = {"trace": [resource(B), resource(A), board, resource(A)]}
        self.assertEqual(reference_trace(snapshot, {A}), [resource(A), board, resource(A)])

    def test_reference_trace_rejects_missing_boards_and_ungranted_resources(self):
        self.assertEqual(reference_trace({"trace": [
            resource(A), {"kind": "whiteboard", "whiteboard": {}},
            {"kind": "resource", "resource": {"id": "invalid"}},
            "untrusted", {"kind": "unknown", "resource": {"id": B}},
        ]}, {B}), [])

    def test_malformed_snapshot_shapes_are_empty(self):
        for snapshot in (None, [], {"trace": {}}, {"trace": "raw"}, {"trace": None}):
            self.assertEqual(reference_ids(snapshot), set())
            self.assertEqual(reference_trace(snapshot, {A}), [])

    def test_coverage_gate_never_passes_empty_partial_or_skipped(self):
        valid = dict(sampled=4, compared=4, mismatches=0, query_budget_failures=0, skipped=0)
        self.assertEqual(section_status(**valid), "PASS")
        for change in (dict(sampled=0, compared=0), dict(compared=3), dict(skipped=1)):
            self.assertEqual(section_status(**{**valid, **change}), "INCONCLUSIVE")

    def test_correctness_and_query_budget_failures_override_coverage(self):
        valid = dict(sampled=4, compared=3, mismatches=0, query_budget_failures=0, skipped=1)
        self.assertEqual(section_status(**{**valid, "mismatches": 1}), "FAIL")
        self.assertEqual(section_status(**{**valid, "query_budget_failures": 1}), "FAIL")
