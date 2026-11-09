"""End-to-end room-board teaching ink -> existing Django Class Memory.

Django TestCase must run against an isolated disposable test DB.
"""
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from classrooms.models import Resource
from teaching.models import (
    AnnotationDocument, ClassMemory, TeachingMoment,
    TeachingSession, WhiteboardSheet,
)
from teaching.services import start_teaching_session

from .models import ShiftTeacherPinUse, ShiftTeachingState, TeacherDailyPin
from .test_room_pairing import RoomBoardPairingTests
from .test_teaching_handoff import TeacherPinHandoffTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class BoardMemoryTests(TestCase):
    """Shared fixture helpers without inheriting duplicate test methods."""
    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair
    _open = TeacherPinHandoffTests._open
    _issue = TeacherPinHandoffTests._issue
    _claim = TeacherPinHandoffTests._claim
    _end = TeacherPinHandoffTests._end

    def setUp(self):
        RoomBoardPairingTests.setUp(self)

    def url(self):
        return f"/api/classroom-access/shifts/{self.shift.pk}/teaching/memory/"

    def open_turn(self):
        self._open()
        pin = self._issue()
        result = self._claim(self.shift, self.teacher, pin)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertTrue(result.data["started"])
        lesson = TeachingSession.objects.get(
            classroom=self.management, status=TeachingSession.Status.ACTIVE,
        )
        self.assertEqual(lesson.started_by_id, self.teacher.id)
        self.assertEqual(
            lesson.current_stage["_board_turn"]["shift_id"], str(self.shift.pk),
        )
        return lesson

    def call(self, method, data=None):
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            if method == "get":
                return self.board.get(self.url())
            return self.board.put(self.url(), data, format="json")

    @staticmethod
    def ink(label):
        return [{
            "id": label,
            "tool": "pen",
            "color": "#155EEF",
            "width": 5,
            "points": [{"x": 0.1, "y": 0.2}, {"x": 0.6, "y": 0.7}],
        }]

    def checkpoint(self, resource_id=None, revision=0):
        annotation = [] if resource_id is None else [{
            "resource_id": str(resource_id), "page": 2,
            "strokes": self.ink("slide-ink"),
        }]
        visits = [{
            "client_key": "visit-1", "kind": "whiteboard",
            "board_key": "board-1",
            "strokes_snapshot": self.ink("whiteboard-ink"),
            "background_style_snapshot": "grid",
        }]
        if resource_id:
            visits.append({
                "client_key": "visit-2", "kind": "resource",
                "resource_id": str(resource_id), "page": 2,
                "strokes_snapshot": self.ink("slide-ink"),
            })
        return {
            "expected_revision": revision,
            "whiteboards": [{
                "client_key": "board-1", "name": "Whiteboard 1",
                "background_style": "grid", "strokes": self.ink("whiteboard-ink"),
            }],
            "annotations": annotation,
            "visits": visits,
            "stage": ({
                "mode": "resource", "resource_id": str(resource_id), "page": 2,
            } if resource_id else {
                "mode": "whiteboard", "board_key": "board-1",
            }),
        }

    def class_resource(self):
        return Resource.objects.create(
            classroom=self.management, uploaded_by=self.teacher,
            kind=Resource.Kind.LINK,
            name="Teacher's link", source_url="https://example.org/lesson",
            visibility="class-visible",
        )

    def test_whiteboard_and_slide_ink_restore_and_commit_to_class_memory(self):
        lesson = self.open_turn()
        resource = self.class_resource()
        pending = self.checkpoint(resource.pk)
        first = self.call("put", pending)
        self.assertEqual(first.status_code, 200, first.data)
        self.assertTrue(first.data["saved"])
        self.assertEqual(first.data["revision"], 1)
        self.assertEqual(WhiteboardSheet.objects.filter(session=lesson).count(), 1)
        self.assertEqual(AnnotationDocument.objects.filter(session=lesson).count(), 2)
        self.assertEqual(TeachingMoment.objects.filter(session=lesson).count(), 2)

        restored = self.call("get")
        self.assertEqual(restored.status_code, 200, restored.data)
        self.assertEqual(restored.data["revision"], 1)
        self.assertEqual(restored.data["whiteboards"][0]["strokes"], self.ink("whiteboard-ink"))
        saved_resource = next(
            item for item in restored.data["annotations"]
            if item["resource_id"] == str(resource.pk)
        )
        self.assertEqual(saved_resource["strokes"], self.ink("slide-ink"))
        self.assertEqual(restored.data["stage"]["resource_id"], str(resource.pk))

        repeat = self.checkpoint(resource.pk, revision=1)
        repeat["whiteboards"][0]["background_style"] = "dark"
        repeat["whiteboards"][0]["strokes"] = self.ink("whiteboard-update")
        saved = self.call("put", repeat)
        self.assertEqual(saved.status_code, 200, saved.data)
        self.assertEqual(saved.data["revision"], 2)
        self.assertEqual(TeachingMoment.objects.filter(session=lesson).count(), 2)

        ending = self._end(self.shift)
        self.assertEqual(ending.status_code, 200, ending.data)
        self.assertTrue(ending.data["ended"])
        memory = ClassMemory.objects.get(session=lesson)
        self.assertEqual(ending.data["memory_id"], str(memory.pk))
        self.assertEqual(lesson.whiteboards.first().background_style, "dark")
        self.assertEqual(len(memory.snapshot["trace"]), 2)
        self.assertIn(
            "whiteboard", [
                item["target_kind"] for item in memory.snapshot["annotations"]
            ],
        )
        self.assertEqual(memory.committed_by_id, self.teacher.id)
        self.assertEqual(
            memory.snapshot["whiteboards"][0]["background_style"], "dark",
        )
        lesson.refresh_from_db()
        self.assertEqual(lesson.status, TeachingSession.Status.ENDED)
        self.assertIsNone(
            ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id,
        )
        self.assertEqual(self.call("get").status_code, 403)

    def test_revisited_whiteboard_preserves_earlier_visit_snapshot(self):
        lesson = self.open_turn()
        resource = self.class_resource()
        first = self.checkpoint(resource.pk)
        self.assertEqual(self.call("put", first).status_code, 200)

        revisited = self.checkpoint(resource.pk, revision=1)
        revisited["whiteboards"][0]["strokes"] = self.ink("after-revisit")
        revisited["whiteboards"][0]["background_style"] = "dark"
        revisited["visits"].append({
            "client_key": "visit-3", "kind": "whiteboard",
            "board_key": "board-1",
            "strokes_snapshot": self.ink("after-revisit"),
            "background_style_snapshot": "dark",
        })
        revisited["stage"] = {"mode": "whiteboard", "board_key": "board-1"}
        saved = self.call("put", revisited)
        self.assertEqual(saved.status_code, 200, saved.data)
        self.assertEqual(lesson.moments.count(), 3)
        earlier, middle, later = lesson.moments.order_by("sequence")
        self.assertEqual(earlier.strokes_snapshot, self.ink("whiteboard-ink"))
        self.assertEqual(earlier.background_style_snapshot, "grid")
        self.assertEqual(middle.strokes_snapshot, self.ink("slide-ink"))
        self.assertEqual(later.strokes_snapshot, self.ink("after-revisit"))
        self.assertEqual(later.background_style_snapshot, "dark")
        self.assertEqual(self._end(self.shift).status_code, 200)
        memory = ClassMemory.objects.get(session=lesson)
        self.assertEqual(
            [moment["strokes_snapshot"][0]["id"] for moment in memory.snapshot["trace"]],
            ["whiteboard-ink", "slide-ink", "after-revisit"],
        )

    def test_legacy_pin_turn_bootstraps_only_its_own_board_lesson(self):
        old = self.open_turn()
        # Simulate a local turn created on the older ephemeral-only branch.
        old.delete()
        self.assertEqual(self.call("get").status_code, 403)
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            initial = self.board.post(self.url(), {}, format="json")
            again = self.board.post(self.url(), {}, format="json")
        self.assertEqual(initial.status_code, 200, initial.data)
        self.assertEqual(again.status_code, 200, again.data)
        self.assertEqual(initial.data["session_id"], again.data["session_id"])
        self.assertEqual(
            TeachingSession.objects.filter(
                classroom=self.management, status=TeachingSession.Status.ACTIVE,
            ).count(), 1,
        )
        self.assertEqual(self.call("put", self.checkpoint()).status_code, 200)
        self.assertEqual(self._end(self.shift).status_code, 200)
        self.assertTrue(ClassMemory.objects.exists())

    def test_stale_checkpoint_cannot_overwrite_acknowledged_ink(self):
        lesson = self.open_turn()
        first = self.call("put", self.checkpoint())
        self.assertEqual(first.status_code, 200, first.data)
        stale = self.checkpoint(revision=0)
        stale["whiteboards"][0]["strokes"] = self.ink("stale")
        denied = self.call("put", stale)
        self.assertEqual(denied.status_code, 409, denied.data)
        self.assertEqual(denied.data["code"], "stale_board_memory_revision")
        document = AnnotationDocument.objects.get(session=lesson)
        self.assertEqual(document.strokes, self.ink("whiteboard-ink"))
        self.assertEqual(lesson.moments.count(), 1)

    def test_foreign_class_material_and_invalid_checkpoint_rejected_atomically(self):
        lesson = self.open_turn()
        foreign = Resource.objects.create(
            classroom=self.science, uploaded_by=self.teacher,
            kind=Resource.Kind.LINK, name="Outside class",
            source_url="https://example.org/other",
        )
        denied = self.call("put", self.checkpoint(foreign.pk))
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(lesson.whiteboards.count(), 0)
        bad = self.checkpoint()
        bad["whiteboards"][0]["strokes"] = "not-an-array"
        denied = self.call("put", bad)
        self.assertEqual(denied.status_code, 400)
        self.assertEqual(lesson.moments.count(), 0)

    def test_revocation_or_old_board_session_cannot_save_more_ink(self):
        lesson = self.open_turn()
        self.assertEqual(self.call("put", self.checkpoint()).status_code, 200)
        TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        ).update(revoked_at=self.now)
        self.assertEqual(self.call("put", self.checkpoint(revision=1)).status_code, 403)
        self.assertEqual(self.call("get").status_code, 403)
        lesson.refresh_from_db()
        self.assertEqual(lesson.revision, 1)

    def test_personal_teacher_api_cannot_race_board_session_writes(self):
        lesson = self.open_turn()
        personal = APIClient()
        personal.force_login(self.teacher)
        patch = personal.patch(
            f"/api/teaching-sessions/{lesson.pk}/",
            {"current_stage": {"mode": "whiteboard"}, "expected_revision": 0},
            format="json",
        )
        self.assertEqual(patch.status_code, 409, patch.data)
        end = personal.post(
            f"/api/teaching-sessions/{lesson.pk}/end/",
            {"title": "Bypass shared board"}, format="json",
        )
        self.assertEqual(end.status_code, 409, end.data)
        self.assertFalse(ClassMemory.objects.filter(session=lesson).exists())
        self.assertEqual(self.call("put", self.checkpoint()).status_code, 200)

    def test_failed_class_memory_commit_preserves_active_teacher_turn(self):
        lesson = self.open_turn()
        self.assertEqual(self.call("put", self.checkpoint()).status_code, 200)
        with patch("teaching.services.end_teaching_session",
                   side_effect=ValidationError("Simulated memory commit failure")):
            result = self._end(self.shift)
        self.assertEqual(result.status_code, 400, result.data)
        self.assertEqual(
            ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id,
            self.teacher.pk,
        )
        self.assertEqual(
            TeachingSession.objects.get(pk=lesson.pk).status,
            TeachingSession.Status.ACTIVE,
        )
        self.assertFalse(ClassMemory.objects.filter(session=lesson).exists())

    def test_room_cannot_unpair_during_live_memory_and_can_after_handoff(self):
        self.open_turn()
        before = self.board.post(
            "/api/classroom-access/rooms/logout/", {}, format="json",
        )
        self.assertEqual(before.status_code, 400, getattr(before, "data", ""))
        self.assertIn("kakshya_room_board", self.board.cookies)
        self.assertEqual(self.call("put", self.checkpoint()).status_code, 200)
        self.assertEqual(self._end(self.shift).status_code, 200)
        after = self.board.post(
            "/api/classroom-access/rooms/logout/", {}, format="json",
        )
        self.assertEqual(after.status_code, 200, getattr(after, "data", ""))

    def test_existing_personal_lesson_blocks_pin_claim_without_consuming_code(self):
        self._open()
        pin = self._issue()
        personal = start_teaching_session(
            classroom=self.management, user=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
        )
        denied = self._claim(self.shift, self.teacher, pin)
        self.assertEqual(denied.status_code, 400, denied.data)
        self.assertFalse(ShiftTeacherPinUse.objects.exists())
        self.assertIsNone(
            ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id,
        )
        self.assertEqual(personal.status, TeachingSession.Status.ACTIVE)
