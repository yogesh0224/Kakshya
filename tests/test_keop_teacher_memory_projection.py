"""Pure teacher replay authorization regression tests."""
import unittest

from backend.teaching.teacher_memory_projection import (
    teacher_resource_ids, project_teacher_snapshot,
)

OWN = "12121212-1212-4212-8212-121212121212"
FOREIGN = "34343434-3434-4434-8434-343434343434"


def moment(resource):
    return {"kind": "resource", "resource": {"id": resource}, "strokes_snapshot": []}


def annotation(resource):
    return {"target_kind": "resource", "resource_id": resource,
            "target_key": f"resource:{resource}:1", "strokes": [{"ink": resource}]}


class TeacherMemoryProjectionTests(unittest.TestCase):
    def test_annotation_only_foreign_reference_never_passes_trace_fast_path(self):
        snapshot = {"trace": [moment(OWN)], "annotations": [annotation(FOREIGN)]}
        self.assertEqual(teacher_resource_ids(snapshot), {OWN, FOREIGN})
        result = project_teacher_snapshot(snapshot, {OWN})
        self.assertEqual(result["trace"], [moment(OWN)])
        self.assertEqual(result["annotations"], [])

    def test_owned_annotation_only_and_known_flattened_legacy_rows_preserved(self):
        trace = [{"kind": "resource", "resourceId": OWN, "strokes_snapshot": None},
                 {"kind": "resource", "resource_id": FOREIGN}]
        annotations = [{"resource_id": OWN, "strokes": []}, annotation(FOREIGN)]
        snapshot = {"trace": trace, "annotations": annotations}
        self.assertEqual(teacher_resource_ids(snapshot), {OWN, FOREIGN})
        self.assertEqual(project_teacher_snapshot(snapshot, {OWN})["trace"], trace[:1])
        self.assertEqual(project_teacher_snapshot(snapshot, {OWN})["annotations"], annotations[:1])
        self.assertEqual(project_teacher_snapshot({"annotations": [annotation(OWN)]}, {OWN})[
            "annotations"], [annotation(OWN)])

    def test_conflicting_and_malformed_refs_do_not_create_grants(self):
        snapshot = {"trace": [
            {**moment(OWN), "resource_id": FOREIGN},
            moment("bad-id"), moment(OWN.upper().replace("1", "a", 1)),
            {"kind": "resource", "resource": []},
            {"kind": "whiteboard", "whiteboard": {"id": "board"}, "resource_id": FOREIGN},
        ], "annotations": [
            {**annotation(OWN), "target_key": f"resource:{FOREIGN}:1"},
            {"target_kind": "resource", "target_key": f"resource:{OWN}:1"},
            {**annotation(OWN), "target_key": f"resource:{OWN}:0"},
        ]}
        # The altered UUID above is canonical but is a different resource,
        # and therefore cannot be replayed under the original authorization.
        result = project_teacher_snapshot(snapshot, {OWN})
        self.assertEqual(result["trace"], [])
        self.assertEqual(result["annotations"], [])

    def test_exact_authorized_modern_history_and_unvisited_boards_preserved(self):
        board = {"kind": "whiteboard", "whiteboard": {"id": "board"}, "resource": None,
                 "strokes_snapshot": [{"x": 1}], "background_style_snapshot": "grid"}
        snapshot = {"schema_version": 1, "session_id": "lesson", "trace": [moment(OWN), board, moment(OWN)],
                    "annotations": [annotation(OWN), {"target_kind": "whiteboard", "whiteboard_id": "board",
                                                      "target_key": "whiteboard:board", "resource_id": None,
                                                      "strokes": []}],
                    "whiteboards": [{"id": "board"}, {"id": "unused"}]}
        self.assertEqual(project_teacher_snapshot(snapshot, {OWN}), snapshot)

    def test_unknown_rows_and_top_level_payload_not_returned_raw(self):
        snapshot = {"trace": [{"kind": "unrecognized", "resource_id": FOREIGN}],
                    "annotations": [None, {"target_kind": "unknown", "resource_id": FOREIGN}],
                    "whiteboards": [{"id": "board", "resource_id": FOREIGN}], "private_extra": "foreign"}
        self.assertEqual(project_teacher_snapshot(snapshot, {OWN}), {
            "trace": [], "annotations": [], "whiteboards": [],
        })
        self.assertEqual(teacher_resource_ids(None), set())
        self.assertEqual(project_teacher_snapshot([], set()), {"trace": [], "annotations": [], "whiteboards": []})

    def test_per_row_ownership_not_inferred_from_other_authorized_rows(self):
        snapshot = {"trace": [moment(OWN)], "annotations": [annotation(OWN), annotation(FOREIGN)]}
        result = project_teacher_snapshot(snapshot, {OWN})
        self.assertEqual(result["annotations"], [annotation(OWN)])
        self.assertEqual(snapshot["annotations"], [annotation(OWN), annotation(FOREIGN)])
