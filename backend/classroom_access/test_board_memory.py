"""Restricted board writing into the native TeachingSession / ClassMemory.

Run with a verified disposable test database ONLY. No migrations against the
owner's existing PostgreSQL data are required by this change.
"""
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.test import TestCase, override_settings

from teaching.models import AnnotationDocument, ClassMemory, TeachingSession
from .models import ClassShift, ShiftTeacherPinUse, ShiftTeachingState
from .test_room_pairing import RoomBoardPairingTests
from .test_teaching_handoff import TeacherPinHandoffTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class BoardMemoryTests(TestCase):
    create_room = TeacherPinHandoffTests.create_room
    pair = TeacherPinHandoffTests.pair
    # _open now requires the coordinator's explicit launch step.
    launch = RoomBoardPairingTests.launch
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

    def post(self, snapshot, revision=0, finish=False, session_id=None):
        path = self.url() + ("finish/" if finish else "")
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            return self.board.post(path, {
                "snapshot": snapshot, "expected_revision": revision,
                "expected_session_id": self.lesson_id if session_id is None else session_id,
            }, format="json")

    def get(self):
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            return self.board.get(self.url())

    def activate(self):
        self._open()
        code = self._issue()
        accepted = self._claim(self.shift, self.teacher, code)
        self.assertEqual(accepted.status_code, 200, accepted.data)
        restored = self.get()
        self.assertEqual(restored.status_code, 200, restored.data)
        self.lesson_id = restored.data["session_id"]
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

    def test_following_is_opt_in_and_tracks_the_current_board_checkpoint(self):
        self.activate()
        snapshot = self.snapshot(self.ink())
        self.assertFalse(self.get().data["stage"].get("follow_enabled", False))
        for revision, enabled in enumerate([True, False]):
            snapshot["stage"]["follow_enabled"] = enabled
            result = self.post(snapshot, revision=revision)
            self.assertEqual(result.status_code, 200, result.data)
            stage = TeachingSession.objects.get(pk=self.lesson_id).current_stage
            self.assertEqual(stage["follow_enabled"], enabled)
            self.assertEqual(stage["annotations"], self.ink() if enabled else [])
            self.assertEqual(self.get().data["stage"].get("follow_enabled", False), enabled)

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

    def test_departed_visit_updates_existing_checkpointed_moment_only(self):
        """A visited stage initially saved before navigation must replay its
        departure ink, while later visits to the same sheet stay independent."""
        from teaching.models import TeachingMoment

        self.activate()
        blank = self.snapshot([])
        initial = self.post(blank)
        self.assertEqual(initial.status_code, 200, initial.data)
        session_id = initial.data["session_id"]
        first = TeachingMoment.objects.get(session_id=session_id, sequence=1)
        self.assertEqual(first.strokes_snapshot, [])

        ink = self.ink()
        departed = self.snapshot(ink)
        departed["boards"].append({
            "id": "board-2", "name": "Whiteboard 2",
            "backgroundStyle": "dots", "strokes": [],
        })
        departed["visits"] = [
            {"kind": "whiteboard", "id": "board-1",
             "strokes_snapshot": ink, "background_style_snapshot": "grid"},
            {"kind": "whiteboard", "id": "board-2"},
        ]
        departed["stage"] = {
            "mode": "whiteboard", "id": "board-2", "page": 1,
        }
        second = self.post(departed, revision=1)
        self.assertEqual(second.status_code, 200, second.data)
        first.refresh_from_db()
        self.assertEqual(first.strokes_snapshot, ink)
        self.assertEqual(
            TeachingMoment.objects.get(
                session_id=session_id, sequence=2,
            ).strokes_snapshot, [],
        )

        # A later visit to board-1 must not rewrite board-1's first visit.
        revisited = self.snapshot([])
        revisited["boards"][0]["strokes"] = []
        revisited["boards"].append(departed["boards"][1])
        revisited["visits"] = [
            departed["visits"][0],
            {"kind": "whiteboard", "id": "board-2",
             "strokes_snapshot": []},
            {"kind": "whiteboard", "id": "board-1"},
        ]
        third = self.post(revisited, revision=2)
        self.assertEqual(third.status_code, 200, third.data)
        first.refresh_from_db()
        self.assertEqual(first.strokes_snapshot, ink)
        self.assertEqual(
            TeachingMoment.objects.get(
                session_id=session_id, sequence=3,
            ).strokes_snapshot, [],
        )

        done = self.post(revisited, revision=3, finish=True)
        self.assertEqual(done.status_code, 201, done.data)
        memory = ClassMemory.objects.get(pk=done.data["memory_id"])
        self.assertEqual(
            [moment["strokes_snapshot"] for moment in memory.snapshot["trace"]],
            [ink, [], []],
        )

    def test_existing_visit_and_board_keys_skip_creation_helpers(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        from teaching.models import TeachingMoment

        self.activate()
        payload = self.snapshot([])
        payload["boards"].append({
            "id": "board-2", "name": "Whiteboard 2",
            "backgroundStyle": "dots", "strokes": [],
        })
        payload["visits"] = [
            {"kind": "whiteboard", "id": f"board-{1 + index % 2}",
             "client_key": f"board-visit:batch-{index}", "strokes_snapshot": []}
            for index in range(12)
        ]
        first = self.post(payload)
        self.assertEqual(first.status_code, 200, first.data)
        lesson_id = first.data["session_id"]
        original = list(TeachingMoment.objects.filter(session_id=lesson_id)
                        .values_list("pk", "client_key", "sequence"))
        with patch("classroom_access.board_memory.create_whiteboard") as create, \
             patch("classroom_access.board_memory.append_moment") as append:
            with CaptureQueriesContext(connection) as queries:
                saved = self.post(payload, revision=1)
            create.assert_not_called()
            append.assert_not_called()
        self.assertEqual(saved.status_code, 200, saved.data)
        moment_selects = [
            item["sql"] for item in queries.captured_queries
            if item["sql"].lstrip().upper().startswith("SELECT")
            and '"teaching_teachingmoment"' in item["sql"]
        ]
        self.assertEqual(len(moment_selects), 1, moment_selects)
        self.assertEqual(list(TeachingMoment.objects.filter(session_id=lesson_id)
                              .values_list("pk", "client_key", "sequence")), original)

        # A reused key cannot silently be rebound to a different whiteboard.
        payload["visits"][0]["id"] = "board-2"
        rejected = self.post(payload, revision=2)
        self.assertEqual(rejected.status_code, 400, rejected.data)
        self.assertEqual(self.get().data["revision"], 2)
        self.assertEqual(list(TeachingMoment.objects.filter(session_id=lesson_id)
                              .values_list("pk", "client_key", "sequence")), original)

    def test_batch_annotation_comparison_preserves_individual_revisions(self):
        from classrooms.models import Resource
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        item = Resource.objects.create(
            classroom=self.management, uploaded_by=self.teacher,
            kind=Resource.Kind.LINK, visibility=Resource.Visibility.CLASS_VISIBLE,
            name="Checkpoint material", source_url="https://example.org/reading",
        )
        self.activate()
        payload = self.snapshot([])
        payload["pages"] = [
            {"resourceId": str(item.pk), "page": page, "strokes": []}
            for page in range(1, 9)
        ]
        first = self.post(payload)
        self.assertEqual(first.status_code, 200, first.data)
        lesson_id = first.data["session_id"]
        documents = AnnotationDocument.objects.filter(session_id=lesson_id)
        before = dict(documents.values_list("target_key", "revision"))
        self.assertEqual(len(before), 9)
        with patch("classroom_access.board_memory.upsert_annotation_document") as upsert:
            with CaptureQueriesContext(connection) as queries:
                unchanged = self.post(payload, revision=1)
            upsert.assert_not_called()
        self.assertEqual(unchanged.status_code, 200, unchanged.data)
        document_selects = [
            query["sql"] for query in queries.captured_queries
            if query["sql"].lstrip().upper().startswith("SELECT")
            and '"teaching_annotationdocument"' in query["sql"]
        ]
        self.assertEqual(len(document_selects), 1, document_selects)
        self.assertEqual(dict(documents.values_list("target_key", "revision")), before)

        payload["pages"][0]["strokes"] = self.ink()
        changed = self.post(payload, revision=2)
        self.assertEqual(changed.status_code, 200, changed.data)
        key = f"resource:{item.pk}:1"
        expected = {**before, key: before[key] + 1}
        self.assertEqual(dict(documents.values_list("target_key", "revision")), expected)
        self.assertEqual(documents.get(target_key=key).strokes, self.ink())

        # Revocation is rechecked on every request, even for unchanged ink.
        Resource.objects.filter(pk=item.pk).update(
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        denied = self.post(payload, revision=3)
        self.assertEqual(denied.status_code, 403, denied.data)
        self.assertEqual(dict(documents.values_list("target_key", "revision")), expected)
        self.assertEqual(self.get().data["revision"], 3)

    def test_revision_conflict_keeps_acknowledged_ink(self):
        self.activate()
        first = self.post(self.snapshot(self.ink()))
        self.assertEqual(first.status_code, 200, first.data)
        stale = self.post(self.snapshot([]), revision=0)
        self.assertEqual(stale.status_code, 409, stale.data)
        self.assertEqual(stale.data["code"], "stale_board_memory_revision")
        self.assertEqual(self.get().data["boards"][0]["strokes"], self.ink())

    def test_missing_invalid_or_foreign_session_identity_never_mutates(self):
        from uuid import uuid4
        self.activate()
        first = self.post(self.snapshot(self.ink()))
        self.assertEqual(first.status_code, 200, first.data)
        original = TeachingSession.objects.get(pk=self.lesson_id)
        for finish in (False, True):
            path = self.url() + ("finish/" if finish else "")
            for fields, status in (
                ({}, 400),
                ({"expected_session_id": None}, 400),
                ({"expected_session_id": 123}, 400),
                ({"expected_session_id": "not-a-uuid"}, 400),
                ({"expected_session_id": str(uuid4())}, 409),
            ):
                with self.subTest(finish=finish, fields=fields):
                    with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
                        rejected = self.board.post(path, {
                            "snapshot": self.snapshot([]), "expected_revision": 1,
                            **fields,
                        }, format="json")
                    self.assertEqual(rejected.status_code, status, rejected.data)
                    if status == 409:
                        self.assertEqual(rejected.data["code"], "stale_board_memory_session")
                        self.assertNotIn("current_revision", rejected.data)
                    self.assertEqual(rejected["Cache-Control"], "private, no-store")
                    fresh = TeachingSession.objects.get(pk=self.lesson_id)
                    self.assertEqual(fresh.revision, original.revision)
                    self.assertEqual(fresh.current_stage, original.current_stage)
                    self.assertEqual(fresh.status, TeachingSession.Status.ACTIVE)
                    self.assertEqual(self.get().data["boards"][0]["strokes"], self.ink())
                    self.assertFalse(ClassMemory.objects.filter(session=fresh).exists())
                    self.assertEqual(ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id, self.teacher.pk)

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

    def test_viewport_history_survives_board_reload_and_preserves_frozen_ink(self):
        import tempfile
        from .test_board_materials import BoardTeacherMaterialTests
        geometry = {"version": 1, "stageAspect": 16/9, "pageAspect": 0.75,
                    "pageWidthFraction": 0.4219, "frameLeft": 0, "frameTop": 0,
                    "frameWidth": 1, "frameHeight": 1, "zoom": 2.5,
                    "panX": -0.12, "panY": 0.085}
        ink = [{"id": "a", "space": "workspace-v2", "points": [{"x": 420, "y": 330}]}]
        first = {"geometry": geometry, "strokes": ink, "atSeconds": 3}
        second = {"geometry": {**geometry, "panX": 0.15}, "strokes": [], "atSeconds": 8}
        with tempfile.TemporaryDirectory() as media, self.settings(MEDIA_ROOT=media):
            item = BoardTeacherMaterialTests.material(self, kind="pdf")
            self.activate()
            payload = self.snapshot([])
            payload["pages"] = [{"resourceId": str(item.pk), "page": 1, "strokes": []}]
            visit = {"kind": "resource", "id": str(item.pk), "page": 1,
                     "client_key": "board-visit:stable-test", "strokes_snapshot": [],
                     "viewportSnapshots": [first]}
            payload["visits"] = [visit]
            payload["stage"] = {"mode": "resource", "id": str(item.pk), "page": 1}
            saved = self.post(payload)
            self.assertEqual(saved.status_code, 200, saved.data)
            restored = self.get()
            self.assertEqual(restored.data["visits"][0]["client_key"], visit["client_key"])
            self.assertEqual(restored.data["visits"][0]["viewportSnapshots"], [first])
            visit["viewportSnapshots"] = [{**first, "strokes": []}]
            self.assertEqual(self.post(payload, revision=1).status_code, 400)
            visit["viewportSnapshots"] = [first, second]
            done = self.post(payload, revision=1, finish=True)
            self.assertEqual(done.status_code, 201, done.data)
            memory = ClassMemory.objects.get(pk=done.data["memory_id"])
            self.assertEqual(memory.snapshot["trace"][0]["viewport_snapshots"], [first, second])
            self.assertEqual(memory.snapshot["trace"][0]["strokes_snapshot"], [])

    def test_recorded_writing_view_survives_board_checkpoint_and_commit(self):
        import tempfile
        from .test_board_materials import BoardTeacherMaterialTests
        geometry = {"version": 1, "stageAspect": 16/9, "pageAspect": 0.75,
                    "pageWidthFraction": 0.4219, "frameLeft": 0, "frameTop": 0,
                    "frameWidth": 1, "frameHeight": 1, "zoom": 2.5,
                    "panX": -0.12, "panY": 0.085}
        ink = [{"id": "zoomed-board", "tool": "pen", "space": "workspace-v2",
                "captureGeometry": geometry,
                "points": [{"x": 420, "y": 330}, {"x": 460, "y": 340}]}]
        with tempfile.TemporaryDirectory() as media, self.settings(MEDIA_ROOT=media):
            item = BoardTeacherMaterialTests.material(self, kind="pdf")
            self.activate()
            payload = self.snapshot([])
            payload["pages"] = [{"resourceId": str(item.pk), "page": 1, "strokes": ink}]
            payload["visits"] = [{"kind": "resource", "id": str(item.pk), "page": 1,
                                  "strokes_snapshot": ink}]
            payload["stage"] = {"mode": "resource", "id": str(item.pk), "page": 1}
            bad_ink = [{**ink[0], "captureGeometry": {**geometry, "zoom": 99}}]
            rejected = self.post({**payload, "visits": [
                {**payload["visits"][0], "strokes_snapshot": bad_ink},
            ]})
            self.assertEqual(rejected.status_code, 400, rejected.data)
            saved = self.post(payload)
            self.assertEqual(saved.status_code, 200, saved.data)
            restored = self.get()
            self.assertEqual(restored.status_code, 200, restored.data)
            self.assertEqual(restored.data["pages"][0]["strokes"], ink)
            self.assertEqual(restored.data["visits"][0]["strokes_snapshot"], ink)
            done = self.post(payload, revision=saved.data["revision"], finish=True)
            self.assertEqual(done.status_code, 201, done.data)
            memory = ClassMemory.objects.get(pk=done.data["memory_id"])
            self.assertEqual(memory.snapshot["trace"][0]["strokes_snapshot"], ink)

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
            kind=Resource.Kind.LINK, visibility=Resource.Visibility.PRESENT_ONLY,
            name="Class presentation only", source_url="https://example.org/private",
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

    def test_detached_material_restores_safe_whiteboard_and_can_finish(self):
        """No removed private material should reappear on a shared device,
        and a removed current slide must not trap an active lesson."""
        from classrooms.models import Resource

        item = Resource.objects.create(
            classroom=self.management, uploaded_by=self.teacher,
            kind=Resource.Kind.LINK, visibility=Resource.Visibility.PRESENT_ONLY,
            name="Temporary presentation",
            source_url="https://example.org/teacher-notes",
        )
        self.activate()
        snapshot = self.snapshot([])
        snapshot["pages"] = [{
            "resourceId": str(item.pk), "page": 3, "strokes": self.ink(),
        }]
        snapshot["visits"] = [{
            "kind": "resource", "id": str(item.pk), "page": 3,
            "strokes_snapshot": self.ink(),
        }]
        snapshot["stage"] = {
            "mode": "resource", "id": str(item.pk), "page": 3,
        }
        saved = self.post(snapshot)
        self.assertEqual(saved.status_code, 200, saved.data)

        # Simulate a legacy resource no longer eligible to be presented:
        # an assetless link changed into an assetless file attachment.
        Resource.objects.filter(pk=item.pk).update(kind=Resource.Kind.PDF)
        recovered = self.get()
        self.assertEqual(recovered.status_code, 200, recovered.data)
        self.assertEqual(recovered.data["stage"], {
            "mode": "whiteboard", "id": "board-1", "page": 1,
        })
        self.assertEqual(recovered.data["pages"], [])
        self.assertEqual(recovered.data["visits"], [])
        self.assertNotIn(str(item.pk), str(recovered.data))

        clean = self.snapshot([])
        # The client allocates a fresh key after filtered history restores.
        # Do not rebind the removed visit's legacy index key.
        clean["visits"][0]["client_key"] = "board-visit:restored-whiteboard"
        done = self.post(clean, revision=saved.data["revision"], finish=True)
        self.assertEqual(done.status_code, 201, done.data)
        self.assertTrue(done.data["saved"])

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

    def test_personal_recovery_only_when_board_is_no_longer_usable(self):
        from teaching.models import ClassMemory
        self.activate()
        committed = self.post(self.snapshot(self.ink()))
        self.assertEqual(committed.status_code, 200)
        recovery_url = "/api/classroom-access/teaching/recovery/"
        finish_url = recovery_url + committed.data["session_id"] + "/finish/"
        with patch("classroom_access.board_memory_recovery.timezone.now",
                   return_value=self.now):
            live_list = self.phone.get(recovery_url)
            self.assertEqual(live_list.status_code, 200, live_list.data)
            self.assertEqual(live_list.data["lessons"][0]["recoverable"], False)
            rejected = self.phone.post(finish_url, {}, format="json")
            self.assertEqual(rejected.status_code, 409, rejected.data)
        self.assertFalse(ClassMemory.objects.exists())

        # Simulate a room board that was unpaired before the teacher handed
        # over. The original authenticated teacher can commit the LAST
        # acknowledged snapshot, not unseen browser-only annotations.
        unpair = self.board.post(
            "/api/classroom-access/rooms/logout/", {}, format="json",
        )
        self.assertEqual(unpair.status_code, 200)
        with patch("classroom_access.board_memory_recovery.timezone.now",
                   return_value=self.now):
            recoverable = self.phone.get(recovery_url)
            self.assertTrue(recoverable.data["lessons"][0]["recoverable"])
            finalized = self.phone.post(finish_url, {}, format="json")
        self.assertEqual(finalized.status_code, 201, finalized.data)
        self.assertEqual(finalized.data["session_id"], committed.data["session_id"])
        self.assertIs(finalized.data["already_finalized"], False)
        memory = ClassMemory.objects.get(pk=finalized.data["memory_id"])
        self.assertEqual(memory.committed_by, self.teacher)
        self.assertEqual(memory.snapshot["annotations"][0]["strokes"], self.ink())
        self.assertIsNone(ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id)

    def test_coordinator_revocation_keeps_checkpoint_and_blocks_replacement_until_recovery(self):
        self.activate()
        saved = self.post(self.snapshot(self.ink()))
        self.assertEqual(saved.status_code, 200, saved.data)
        state = ShiftTeachingState.objects.get(shift=self.shift)
        room_id = state.room_session.room_id
        room_root = f"/api/institutions/{self.org.pk}/room-devices/{room_id}/"
        token = self.board.cookies["kakshya_room_board"].value
        self.assertEqual(self.manager.post(room_root + "revoke/", {}, format="json").status_code, 200)
        self.assertEqual(self.post(self.snapshot([]), revision=1).status_code, 403)
        self.assertEqual(self.manager.post(room_root + "pair-code/", {}, format="json").status_code, 400)
        state.refresh_from_db()
        self.assertEqual(state.current_teacher_id, self.teacher.pk)
        lesson = TeachingSession.objects.get(pk=saved.data["session_id"])
        self.assertEqual(lesson.revision, 1)
        self.assertFalse(ClassMemory.objects.filter(session=lesson).exists())
        target = f"/api/classroom-access/teaching/recovery/{lesson.pk}/finish/"
        with patch("classroom_access.board_memory_recovery.timezone.now", return_value=self.now):
            response = self.phone.post(target, {}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(ClassMemory.objects.get(pk=response.data["memory_id"]).snapshot["annotations"][0]["strokes"], self.ink())
        state.refresh_from_db()
        previous_state = (state.current_teacher_id, state.started_at, state.room_session_id)
        with patch("classroom_access.board_memory_recovery.timezone.now", return_value=self.now), \
                patch("classroom_access.board_memory_recovery.end_teaching_session") as finalize:
            replay = self.phone.post(target, {}, format="json")
        finalize.assert_not_called()
        self.assertEqual(replay.status_code, 200, replay.data)
        self.assertEqual(replay.data["session_id"], str(lesson.pk))
        self.assertEqual(replay.data["memory_id"], response.data["memory_id"])
        self.assertIs(replay.data["already_finalized"], True)
        self.assertEqual(ClassMemory.objects.filter(session=lesson).count(), 1)
        state.refresh_from_db()
        self.assertEqual((state.current_teacher_id, state.started_at, state.room_session_id), previous_state)
        self.assertEqual(self.manager.post(room_root + "pair-code/", {}, format="json").status_code, 201)
        self.board.cookies["kakshya_room_board"] = token
        self.assertEqual(self.board.get("/api/classroom-access/rooms/lobby/").status_code, 403)

    def test_pre_resolved_cookie_cannot_write_after_room_revocation(self):
        from django.core.exceptions import PermissionDenied
        from .board_memory import checkpoint_board_memory
        from .room_services import room_from_cookie
        self.activate()
        saved = self.post(self.snapshot(self.ink()))
        self.assertEqual(saved.status_code, 200, saved.data)
        board = {"room_session": room_from_cookie(token=self.board.cookies["kakshya_room_board"].value)}
        room_root = f"/api/institutions/{self.org.pk}/room-devices/{board['room_session'].room_id}/"
        self.assertEqual(self.manager.post(room_root + "revoke/", {}, format="json").status_code, 200)
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            with self.assertRaises(PermissionDenied):
                checkpoint_board_memory(shift_id=self.shift.pk, board=board, payload=self.snapshot([]), expected_revision=1, expected_session_id=self.lesson_id)
        self.assertEqual(TeachingSession.objects.get(pk=saved.data["session_id"]).revision, 1)

    def test_ended_recovery_receipt_requires_original_teacher_and_consistent_memory(self):
        from rest_framework.test import APIClient
        self.activate()
        saved = self.post(self.snapshot(self.ink()))
        self.assertEqual(saved.status_code, 200)
        self.board.post("/api/classroom-access/rooms/logout/", {}, format="json")
        target = f"/api/classroom-access/teaching/recovery/{saved.data['session_id']}/finish/"
        with patch("classroom_access.board_memory_recovery.timezone.now", return_value=self.now):
            finished = self.phone.post(target, {}, format="json")
            self.assertEqual(finished.status_code, 201)
            outsider = APIClient()
            outsider.force_login(self.outsider)
            denied = outsider.post(target, {}, format="json")
            self.assertEqual(denied.status_code, 403)
            self.assertEqual(denied["Cache-Control"], "private, no-store")
            ClassMemory.objects.filter(pk=finished.data["memory_id"]).update(committed_by=self.outsider)
            inconsistent = self.phone.post(target, {}, format="json")
            self.assertEqual(inconsistent.status_code, 409)
            self.assertNotIn("memory_id", inconsistent.data)

    def test_recovery_rejects_changed_turn_binding(self):
        self.activate()
        saved = self.post(self.snapshot(self.ink()))
        self.assertEqual(saved.status_code, 200, saved.data)
        lesson = TeachingSession.objects.get(pk=saved.data["session_id"])
        lesson.current_stage["board_turn"]["room_session_id"] = str(self.shift.pk)
        lesson.save(update_fields=["current_stage"])
        self.board.post("/api/classroom-access/rooms/logout/", {}, format="json")
        target = f"/api/classroom-access/teaching/recovery/{lesson.pk}/finish/"
        with patch("classroom_access.board_memory_recovery.timezone.now", return_value=self.now):
            self.assertEqual(self.phone.post(target, {}, format="json").status_code, 409)
        self.assertFalse(ClassMemory.objects.filter(session=lesson).exists())

    def test_unrelated_user_cannot_finalize_teacher_board_memory(self):
        from rest_framework.test import APIClient
        self.activate()
        checkpoint = self.post(self.snapshot(self.ink()))
        self.assertEqual(checkpoint.status_code, 200)
        self.board.post("/api/classroom-access/rooms/logout/", {}, format="json")
        outsider = APIClient()
        outsider.force_login(self.outsider)
        target = ("/api/classroom-access/teaching/recovery/" +
                  checkpoint.data["session_id"] + "/finish/")
        denied = outsider.post(target, {}, format="json")
        self.assertEqual(denied.status_code, 403)
        self.assertFalse(ClassMemory.objects.exists())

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


    def test_exact_checkpoint_replay_acknowledges_only_the_original_payload(self):
        self.activate()
        original = self.snapshot(self.ink())
        first = self.post(original)
        self.assertEqual(first.status_code, 200, first.data)
        replay = self.post(original)
        self.assertEqual(replay.status_code, 200, replay.data)
        self.assertEqual(replay.data, first.data)
        self.assertEqual(TeachingSession.objects.get(pk=self.lesson_id).revision, 1)
        changed = self.post(self.snapshot([]))
        self.assertEqual(changed.status_code, 409, changed.data)

    def test_exact_finish_replay_confirms_without_creating_another_memory(self):
        self.activate()
        original = self.snapshot(self.ink())
        done = self.post(original, finish=True)
        self.assertEqual(done.status_code, 201, done.data)
        again = self.post(original, finish=True)
        self.assertEqual(again.status_code, 201, again.data)
        self.assertEqual(again.data, done.data)
        self.assertEqual(ClassMemory.objects.filter(session_id=self.lesson_id).count(), 1)
        changed = self.post(self.snapshot([]), finish=True)
        self.assertEqual(changed.status_code, 403, changed.data)
        self.assertIsNone(ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id)


    def test_finish_replay_rejects_later_pin_generation_even_if_claim_row_matches(self):
        from .models import TeacherDailyPin
        self.activate()
        original = self.snapshot(self.ink())
        done = self.post(original, finish=True)
        self.assertEqual(done.status_code, 201, done.data)
        lesson = TeachingSession.objects.get(pk=self.lesson_id)
        daily = TeacherDailyPin.objects.get(institution=self.org, teacher=self.teacher,
                                            local_date=self.shift.local_date)
        self.assertEqual(lesson.current_stage["board_finish_pin_generation"], daily.generation)
        # Simulate a later authorized PIN generation and a subsequent claim
        # updating the existing per-teacher/shift/room proof row.
        daily.generation += 1
        daily.save(update_fields=["generation"])
        ShiftTeacherPinUse.objects.filter(shift=self.shift, teacher=self.teacher).update(
            pin_generation=daily.generation,
        )
        denied = self.post(original, finish=True)
        self.assertEqual(denied.status_code, 403, denied.data)
        self.assertEqual(ClassMemory.objects.filter(session_id=self.lesson_id).count(), 1)
        self.assertIsNone(ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id)

    def test_finish_replay_rejects_revocation_during_recovery_lock(self):
        from .models import TeacherDailyPin
        from .board_memory import _lock_checkpoint_scope
        self.activate()
        original = self.snapshot(self.ink())
        done = self.post(original, finish=True)
        self.assertEqual(done.status_code, 201, done.data)
        calls = []

        def at_lock(**kwargs):
            scope = _lock_checkpoint_scope(**kwargs)
            calls.append(True)
            if len(calls) == 2:
                TeacherDailyPin.objects.filter(
                    institution=self.org, teacher=self.teacher, local_date=self.shift.local_date,
                ).update(revoked_at=self.now)
            return scope

        # The original failed live-save savepoint has rolled back; the
        # confirmation path must independently acquire authority locks.
        with patch("classroom_access.board_memory._lock_checkpoint_scope", side_effect=at_lock):
            denied = self.post(original, finish=True)
        self.assertEqual(len(calls), 2)
        self.assertEqual(denied.status_code, 403, denied.data)
        self.assertEqual(ClassMemory.objects.filter(session_id=self.lesson_id).count(), 1)


    def test_restart_finish_status_requires_exact_committed_attempt(self):
        self.activate()
        attempt = "ab" * 16
        snapshot = {**self.snapshot(self.ink()), "finish_attempt_id": attempt}
        fields = {"session_id": self.lesson_id, "base_revision": 0, "finish_attempt_id": attempt}
        def check(**changes):
            with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
                return self.board.post(self.url() + "finish-status/", {**fields, **changes}, format="json")
        self.assertEqual(check().status_code, 403)
        self.assertFalse(ClassMemory.objects.filter(session_id=self.lesson_id).exists())
        done = self.post(snapshot, finish=True)
        self.assertEqual(done.status_code, 201, done.data)
        self.assertEqual(done.data["finish_attempt_id"], attempt)
        recovered = check()
        self.assertEqual(recovered.status_code, 200, recovered.data)
        self.assertEqual(recovered.data, done.data)
        self.assertEqual(recovered["Cache-Control"], "private, no-store")
        for changes in ({"finish_attempt_id": "cd" * 16}, {"base_revision": 1}, {"session_id": str(self.shift.pk)}):
            self.assertEqual(check(**changes).status_code, 403)
        self.assertEqual(check(finish_attempt_id="not-a-valid-attempt").status_code, 400)
        self.assertEqual(ClassMemory.objects.filter(session_id=self.lesson_id).count(), 1)
        self.assertEqual(TeachingSession.objects.get(pk=self.lesson_id).revision, 1)
        self.assertIsNone(ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id)

    def test_restart_finish_status_cannot_cross_board_cookie(self):
        from rest_framework.test import APIClient
        self.activate()
        attempt = "ef" * 16
        done = self.post({**self.snapshot(self.ink()), "finish_attempt_id": attempt}, finish=True)
        self.assertEqual(done.status_code, 201, done.data)
        fields = {"session_id": self.lesson_id, "base_revision": 0, "finish_attempt_id": attempt}
        other = APIClient()
        with patch("classroom_access.board_materials.timezone.now", return_value=self.now):
            denied = other.post(self.url() + "finish-status/", fields, format="json")
        self.assertIn(denied.status_code, (401, 403))
        self.assertEqual(ClassMemory.objects.filter(session_id=self.lesson_id).count(), 1)


    def test_personal_recovery_does_not_treat_another_room_pin_use_as_live_proof(self):
        from .models import RoomDevice
        from .board_memory_recovery import can_recover_board_lesson
        self.activate()
        saved = self.post(self.snapshot(self.ink()))
        self.assertEqual(saved.status_code, 200, saved.data)
        session = TeachingSession.objects.get(pk=self.lesson_id)
        # Activation updates the shift in the database, not this fixture's
        # original PLANNED instance. Production recovery reads the fresh row.
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.ACTIVE)
        state = ShiftTeachingState.objects.get(shift=self.shift)
        self.assertTrue(ShiftTeacherPinUse.objects.filter(
            shift=self.shift, teacher=self.teacher, room=state.room_session.room,
        ).exists())
        self.assertFalse(can_recover_board_lesson(session, self.shift, state, now=self.now))
        wrong_room = RoomDevice.objects.create(institution=self.org, name="Other room")
        wrong_room.classrooms.add(self.management)
        ShiftTeacherPinUse.objects.filter(shift=self.shift, teacher=self.teacher).update(room=wrong_room)
        self.assertTrue(can_recover_board_lesson(session, self.shift, state, now=self.now))
        target = f"/api/classroom-access/teaching/recovery/{self.lesson_id}/finish/"
        with patch("classroom_access.board_memory_recovery.timezone.now", return_value=self.now):
            recovered = self.phone.post(target, {}, format="json")
        self.assertEqual(recovered.status_code, 201, recovered.data)
        self.assertEqual(ClassMemory.objects.get(session=session).snapshot["annotations"][0]["strokes"], self.ink())
        self.assertIsNone(ShiftTeachingState.objects.get(shift=self.shift).current_teacher_id)

    def test_aggregate_ink_limit_rejects_checkpoint_atomically(self):
        self.activate()
        ink = self.ink()
        first = self.post(self.snapshot(ink))
        self.assertEqual(first.status_code, 200)
        session = TeachingSession.objects.get(pk=self.lesson_id)
        count = session.moments.count()
        payload = self.snapshot(ink * 8)
        with patch("teaching.ink_budget.MAX_SESSION_INK_BYTES", 200):
            refused = self.post(payload, revision=1)
        self.assertEqual(refused.status_code, 400, refused.data)
        session.refresh_from_db()
        self.assertEqual(session.revision, 1)
        self.assertEqual(session.moments.count(), count)
        self.assertEqual(session.annotation_documents.get().strokes, ink)

    def test_malformed_nested_checkpoint_values_are_rejected_without_writes(self):
        self.activate()
        for field in ("background", "page", "visit", "stage"):
            payload = self.snapshot(self.ink())
            if field == "background":
                payload["boards"][0]["backgroundStyle"] = []
            elif field == "page":
                payload["pages"] = [{"resourceId": "test", "page": [], "strokes": []}]
            elif field == "visit":
                payload["visits"][0]["id"] = {}
            else:
                payload["stage"]["id"] = []
            result = self.post(payload)
            self.assertEqual(result.status_code, 400, (field, result.data))
        session = TeachingSession.objects.get(pk=self.lesson_id)
        self.assertEqual(session.revision, 0)
        self.assertFalse(session.whiteboards.exists())
        self.assertFalse(session.annotation_documents.exists())
