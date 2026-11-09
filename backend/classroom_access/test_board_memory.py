"""Restricted board writing into the native TeachingSession / ClassMemory.

Run with a verified disposable test database ONLY. No migrations against the
owner's existing PostgreSQL data are required by this change.
"""
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.test import TestCase, override_settings

from teaching.models import AnnotationDocument, ClassMemory, TeachingSession
from .models import ShiftTeacherPinUse, ShiftTeachingState
from .test_teaching_handoff import TeacherPinHandoffTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class BoardMemoryTests(TestCase):
    create_room = TeacherPinHandoffTests.create_room
    pair = TeacherPinHandoffTests.pair
    _open = TeacherPinHandoffTests._open
    _issue = TeacherPinHandoffTests._issue
    _claim = TeacherPinHandoffTests._claim

    def setUp(self):
        TeacherPinHandoffTests.setUp(self)

    def url(self):
        return f"/api/classroom-access/shifts/{self.shift.pk}/teaching/memory/"

    def snapshot(self, strokes=None):
        return {
            "boards": [{
                "id": "board-1", "name": "Whiteboard 1",
                "backgroundStyle": "grid",
                "strokes": strokes if strokes is not None else [],
            }],
            "pages": [],
            "visits": [{"kind": "whiteboard", "id": "board-1"}],
            "stage": {"mode": "whiteboard", "id": "board-1", "page": 1},
        }

    def ink(self):
        return [{
            "id": "ink-1", "tool": "pen",
            "points": [{"x": 0.1, "y": 0.2}, {"x": 0.4, "y": 0.5}],
        }]

    def post(self, snapshot, revision=0, finish=False):
        path = self.url() + ("finish/" if finish else "")
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            return self.board.post(path, {
                "snapshot": snapshot, "expected_revision": revision,
            }, format="json")

    def get(self):
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            return self.board.get(self.url())

    def activate(self):
        self._open()
        code = self._issue()
        accepted = self._claim(self.shift, self.teacher, code)
        self.assertEqual(accepted.status_code, 200, accepted.data)
        return accepted

    def test_claim_creates_native_session_and_restore_has_empty_checkpoint(self):
        self.activate()
        lesson = TeachingSession.objects.get(
            classroom=self.management, status=TeachingSession.Status.ACTIVE,
        )
        self.assertEqual(lesson.started_by, self.teacher)
        self.assertEqual(lesson.current_stage["board_turn"]["shift_id"], str(self.shift.pk))
        restored = self.get()
        self.assertEqual(restored.status_code, 200, restored.data)
        self.assertEqual(restored.data["revision"], 0)
        self.assertEqual(restored.data["boards"][0]["strokes"], [])
        self.assertEqual(restored["Cache-Control"], "private, no-store")

    def test_saves_ink_and_commits_native_class_memory_before_handoff(self):
        self.activate()
        ink = self.ink()
        checkpoint = self.post(self.snapshot(ink))
        self.assertEqual(checkpoint.status_code, 200, checkpoint.data)
        self.assertTrue(checkpoint.data["saved"])
        self.assertEqual(checkpoint.data["revision"], 1)
        restored = self.get()
        self.assertEqual(restored.status_code, 200, restored.data)
        self.assertEqual(restored.data["boards"][0]["strokes"], ink)
        self.assertEqual(restored.data["visits"][0]["kind"], "whiteboard")
        stored = AnnotationDocument.objects.get(session_id=checkpoint.data["session_id"])
        self.assertEqual(stored.strokes, ink)
        done = self.post(self.snapshot(ink), revision=1, finish=True)
        self.assertEqual(done.status_code, 201, done.data)
        self.assertTrue(done.data["ended"])
        memory = ClassMemory.objects.get(pk=done.data["memory_id"])
        self.assertEqual(memory.committed_by, self.teacher)
        self.assertEqual(memory.classroom, self.management)
        self.assertEqual(memory.session.status, TeachingSession.Status.ENDED)
        self.assertEqual(memory.snapshot["annotations"][0]["strokes"], ink)
        self.assertEqual(memory.snapshot["trace"][0]["kind"], "whiteboard")
        state = ShiftTeachingState.objects.get(shift=self.shift)
        self.assertIsNone(state.current_teacher_id)
        self.assertEqual(self.get().status_code, 403)

    def test_revision_conflict_keeps_acknowledged_ink(self):
        self.activate()
        first = self.post(self.snapshot(self.ink()))
        self.assertEqual(first.status_code, 200, first.data)
        stale = self.post(self.snapshot([]), revision=0)
        self.assertEqual(stale.status_code, 409, stale.data)
        self.assertEqual(stale.data["code"], "stale_board_memory_revision")
        self.assertEqual(self.get().data["boards"][0]["strokes"], self.ink())

    def test_failing_class_memory_commit_preserves_active_turn_and_checkpoint(self):
        self.activate()
        self.assertEqual(self.post(self.snapshot(self.ink())).status_code, 200)
        with patch("classroom_access.board_memory.end_teaching_session",
                   side_effect=ValidationError("Storage unavailable")):
            failed = self.post(self.snapshot(self.ink()), revision=1, finish=True)
        self.assertEqual(failed.status_code, 400)
        self.assertFalse(ClassMemory.objects.exists())
        self.assertTrue(ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id)
        self.assertEqual(self.get().data["revision"], 1)

    def test_no_personal_account_access_and_no_legacy_unsaved_handoff(self):
        self.activate()
        denied = self.board.post(
            f"/api/classroom-access/shifts/{self.shift.pk}/teaching/end/",
            {}, format="json",
        )
        self.assertEqual(denied.status_code, 409)
        self.assertEqual(self.post(self.snapshot(self.ink()), revision=4).status_code, 409)
        self.assertFalse(ClassMemory.objects.exists())

    def test_invalid_checkpoint_does_not_replace_existing_strokes(self):
        self.activate()
        checkpoint = self.post(self.snapshot(self.ink()))
        self.assertEqual(checkpoint.status_code, 200)
        invalid = self.snapshot([])
        invalid["boards"][0]["id"] = "not-valid"
        result = self.post(invalid, revision=1)
        self.assertEqual(result.status_code, 400)
        self.assertEqual(self.get().data["boards"][0]["strokes"], self.ink())

    def test_document_annotation_uses_existing_resource_moments_and_student_projection(self):
        from classrooms.models import Resource
        from teaching.access import student_memory_snapshot
        public = Resource.objects.create(
            classroom=self.management, uploaded_by=self.teacher,
            kind=Resource.Kind.LINK, visibility=Resource.Visibility.CLASS_VISIBLE,
            name="Shared reading", source_url="https://example.org/reading",
        )
        private = Resource.objects.create(
            classroom=self.management, uploaded_by=self.teacher,
            kind=Resource.Kind.LINK, visibility=Resource.Visibility.TEACHER_PRIVATE,
            name="Private preparation", source_url="https://example.org/private",
        )
        self.activate()
        ink = self.ink()
        payload = self.snapshot([])
        payload["pages"] = [
            {"resourceId": str(public.pk), "page": 1, "strokes": ink},
            {"resourceId": str(private.pk), "page": 1, "strokes": ink},
        ]
        payload["visits"] = [
            {"kind": "whiteboard", "id": "board-1", "strokes_snapshot": []},
            {"kind": "resource", "id": str(public.pk), "page": 1,
             "strokes_snapshot": ink},
            {"kind": "resource", "id": str(private.pk), "page": 1,
             "strokes_snapshot": ink},
        ]
        payload["stage"] = {"mode": "resource", "id": str(private.pk), "page": 1}
        checkpoint = self.post(payload)
        self.assertEqual(checkpoint.status_code, 200, checkpoint.data)
        session = TeachingSession.objects.get(pk=checkpoint.data["session_id"])
        self.assertEqual(session.current_stage["resource_id"], str(private.pk))
        self.assertEqual(AnnotationDocument.objects.filter(session=session).count(), 3)
        result = self.post(payload, revision=1, finish=True)
        self.assertEqual(result.status_code, 201, result.data)
        memory = ClassMemory.objects.get(pk=result.data["memory_id"])
        self.assertEqual(len(memory.snapshot["trace"]), 3)
        self.assertEqual(memory.snapshot["trace"][1]["strokes_snapshot"], ink)
        projected = student_memory_snapshot(memory)
        shown = [item["resource"]["id"] for item in projected["trace"]
                 if item["kind"] == "resource"]
        self.assertEqual(shown, [str(public.pk)])
        self.assertNotIn(str(private.pk), str(projected))
        self.assertEqual(
            len([item for item in projected["annotations"]
                 if item["target_kind"] == "resource"]), 1,
        )

    def test_unassigned_resource_page_cannot_be_saved_into_other_class_memory(self):
        from classrooms.models import Resource
        foreign = Resource.objects.create(
            classroom=self.science, uploaded_by=self.teacher,
            kind=Resource.Kind.LINK, name="Other class",
            source_url="https://example.org/foreign",
        )
        self.activate()
        payload = self.snapshot()
        payload["pages"] = [{
            "resourceId": str(foreign.pk), "page": 1, "strokes": self.ink(),
        }]
        self.assertEqual(self.post(payload).status_code, 403)
        self.assertFalse(AnnotationDocument.objects.exists())

    def test_revoked_pin_and_ended_shift_reject_new_writes(self):
        self.activate()
        from .models import TeacherDailyPin
        TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        ).update(revoked_at=self.now)
        self.assertEqual(self.post(self.snapshot()).status_code, 403)
        self.assertFalse(ClassMemory.objects.exists())
        self.assertEqual(TeachingSession.objects.filter(
            classroom=self.management, status=TeachingSession.Status.ACTIVE,
        ).count(), 1)

    def test_conflicting_personal_session_rolls_back_pin_claim(self):
        self._open()
        from teaching.services import start_teaching_session
        from teaching.models import TeachingSession
        session = start_teaching_session(
            classroom=self.management, user=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
        )
        code = self._issue()
        attempted = self._claim(self.shift, self.teacher, code)
        self.assertEqual(attempted.status_code, 400)
        self.assertFalse(ShiftTeacherPinUse.objects.exists())
        self.assertIsNone(ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id)
        self.assertEqual(TeachingSession.objects.get(pk=session.pk).status,
                         TeachingSession.Status.ACTIVE)
