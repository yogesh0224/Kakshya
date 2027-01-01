from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import ClassMembership, Classroom, Resource
from .access import student_stage, visible_resource_ids
from .models import ClassMemory, TeachingSession
from .services import start_teaching_session


class TeachingSessionApiTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="teacher",
            email="teacher@example.com",
            display_name="Teacher",
            password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.student = User.objects.create_user(
            username="student",
            email="student@example.com",
            display_name="Student",
            password="Correct-Horse-71!",
        )
        self.classroom = Classroom.objects.create(
            name="DBMS Tuition",
            subject="Database Management Systems",
            created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=self.classroom,
            user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        ClassMembership.objects.create(
            classroom=self.classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
        )
        self.resource = Resource.objects.create(
            classroom=self.classroom,
            uploaded_by=self.teacher,
            name="Normalization Slides.pptx",
            kind=Resource.Kind.PPTX,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        self.client.force_login(self.teacher)

    def start_session(self):
        response = self.client.post(
            f"/api/classes/{self.classroom.id}/teaching-sessions/",
            {"mode": "classroom"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return response.data["id"]

    def test_resource_poll_uses_one_query_and_rechecks_visibility(self):
        # Like the active endpoint, load a fresh session without its classroom.
        session = TeachingSession.objects.get(pk=self.start_session())
        resource_id = str(self.resource.pk)
        session.current_stage = {
            "mode": "resource", "follow_enabled": True, "page": 2,
            "resource": {"id": resource_id, "name": "stale title"},
        }
        for visibility in (Resource.Visibility.CLASS_VISIBLE, Resource.Visibility.PRESENT_ONLY):
            Resource.objects.filter(pk=self.resource.pk).update(visibility=visibility)
            with self.assertNumQueries(1):
                self.assertEqual(student_stage(session), {
                    "mode": "resource", "resource_id": resource_id, "page": 2,
                    "resource": {
                        "id": resource_id, "name": self.resource.name, "kind": self.resource.kind,
                    },
                })

        # Presentation permission must never carry over to saved replay.
        with self.assertNumQueries(1):
            self.assertEqual(visible_resource_ids(session, [resource_id]), set())
        Resource.objects.filter(pk=self.resource.pk).update(visibility=Resource.Visibility.TEACHER_PRIVATE)
        with self.assertNumQueries(1):
            self.assertEqual(student_stage(session), {"mode": "hidden"})

    def test_following_requires_teacher_opt_in_on_each_active_lesson(self):
        session_id = self.start_session()
        active = f"/api/classes/{self.classroom.id}/teaching-sessions/active/"
        state = f"/api/teaching-sessions/{session_id}/state/"
        student = APIClient()
        student.force_login(self.student)
        self.assertFalse(student.get(active).data["follow_enabled"])
        stage = {"mode": "resource", "resource_id": str(self.resource.id)}
        for revision, flag in enumerate([None, "true", True, False]):
            if flag is not None:
                stage["follow_enabled"] = flag
            response = self.client.patch(state, {
                "current_stage": stage, "expected_revision": revision,
            }, format="json")
            self.assertEqual(response.status_code, 200, response.data)
            for path in (active, state):
                result = student.get(path).data
                self.assertEqual(result["follow_enabled"], flag is True)
                self.assertEqual(result["current_stage"]["mode"], "resource" if flag is True else "hidden")

    def test_co_teacher_cannot_present_or_change_another_teachers_material(self):
        second = User.objects.create_user(
            username="second-teacher-teaching",
            email="second-teacher-teaching@example.com",
            display_name="Second Teacher",
            password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=second, enabled=True)
        ClassMembership.objects.create(
            classroom=self.classroom, user=second, role=ClassMembership.Role.TEACHER,
        )
        other_material = Resource.objects.create(
            classroom=self.classroom, uploaded_by=second,
            name="Teacher B own slides", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        session_id = self.start_session()
        endpoint = f"/api/teaching-sessions/{session_id}/"

        # Teacher A must not publish Teacher B's file, even via direct API calls.
        stage = self.client.patch(
            endpoint + "state/",
            {"current_stage": {
                "mode": "resource", "resource": {"id": str(other_material.id)}
            }, "expected_revision": 0},
            format="json",
        )
        self.assertEqual(stage.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(TeachingSession.objects.get(id=session_id).revision, 0)

        moment = self.client.post(
            endpoint + "moments/",
            {"kind": "resource", "resource_id": str(other_material.id), "resource_position": 1},
            format="json",
        )
        self.assertEqual(moment.status_code, status.HTTP_403_FORBIDDEN)
        annotation = self.client.put(
            endpoint + "annotations/",
            {"target_kind": "resource", "resource_id": str(other_material.id),
             "resource_position": 1, "expected_revision": 0, "strokes": []},
            format="json",
        )
        self.assertEqual(annotation.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(TeachingSession.objects.get(id=session_id).moments.count(), 0)

        # A co-teacher cannot take over the ongoing lesson.
        self.client.force_login(second)
        self.assertEqual(self.client.post(
            f"/api/classes/{self.classroom.id}/teaching-sessions/",
            {"mode": "classroom"}, format="json",
        ).status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(self.client.patch(
            endpoint + "state/",
            {"current_stage": {"mode": "whiteboard"}, "expected_revision": 0},
            format="json",
        ).status_code, status.HTTP_403_FORBIDDEN)

        # After A ends the lesson, B can start their own session with their file.
        self.client.force_login(self.teacher)
        finished = self.client.post(endpoint + "end/", {"title": "Teacher A lesson"}, format="json")
        self.assertEqual(finished.status_code, status.HTTP_201_CREATED)
        self.client.force_login(second)
        new_lesson = self.client.post(
            f"/api/classes/{self.classroom.id}/teaching-sessions/",
            {"mode": "classroom"}, format="json",
        )
        self.assertEqual(new_lesson.status_code, status.HTTP_201_CREATED)
        own_stage = self.client.patch(
            f"/api/teaching-sessions/{new_lesson.data['id']}/state/",
            {"current_stage": {"mode": "resource", "resource_id": str(other_material.id)},
             "expected_revision": 0},
            format="json",
        )
        self.assertEqual(own_stage.status_code, status.HTTP_200_OK)
        denied_other = self.client.post(
            f"/api/teaching-sessions/{new_lesson.data['id']}/moments/",
            {"kind": "resource", "resource_id": str(self.resource.id), "resource_position": 1},
            format="json",
        )
        self.assertEqual(denied_other.status_code, status.HTTP_403_FORBIDDEN)

    def test_second_teacher_cannot_read_live_or_saved_material_from_first_teacher(self):
        co_teacher = User.objects.create_user(
            username="other-teacher-private-lessons",
            display_name="Other Teacher",
            email="other-teacher-private-lessons@example.test",
            password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=co_teacher, enabled=True)
        ClassMembership.objects.create(
            classroom=self.classroom, user=co_teacher, role=ClassMembership.Role.TEACHER,
        )
        session_id = self.start_session()
        root = f"/api/teaching-sessions/{session_id}/"
        stage = self.client.patch(root + "state/", {
            "expected_revision": 0,
            "current_stage": {
                "mode": "resource", "resource": {
                    "id": str(self.resource.id), "name": self.resource.name,
                },
            },
        }, format="json")
        self.assertEqual(stage.status_code, 200)
        moment = self.client.post(root + "moments/", {
            "kind": "resource", "resource_id": str(self.resource.id),
            "resource_position": 1,
        }, format="json")
        self.assertEqual(moment.status_code, 201)

        self.client.force_login(co_teacher)
        active = self.client.get(
            f"/api/classes/{self.classroom.id}/teaching-sessions/active/"
        )
        self.assertEqual(active.status_code, 200)
        self.assertEqual(active.data["current_stage"], {"mode": "hidden"})

        for path in ("state/", "moments/", "annotations/", "whiteboards/"):
            with self.subTest(endpoint=path):
                self.assertEqual(self.client.get(root + path).status_code, 403)

        self.client.force_login(self.teacher)
        ended = self.client.post(root + "end/", {
            "title": "My teaching materials",
        }, format="json")
        self.assertEqual(ended.status_code, 201)
        memory_id = ended.data["id"]

        self.client.force_login(co_teacher)
        list_url = f"/api/classes/{self.classroom.id}/memories/"
        self.assertEqual(self.client.get(list_url).data, [])
        self.assertEqual(self.client.get(f"/api/memories/{memory_id}/").status_code, 404)
        self.assertEqual(
            self.client.get(f"/api/memories/{memory_id}/bookmarks/").status_code,
            403,
        )
        self.assertEqual(
            self.client.post(f"/api/memories/{memory_id}/bookmarks/", {
                "moment_index": 0, "label": "Not mine",
            }, format="json").status_code, 403,
        )

        # Students continue to see deliberately class-visible teaching.
        self.client.force_login(self.student)
        student = self.client.get(f"/api/memories/{memory_id}/")
        self.assertEqual(student.status_code, 200)
        self.assertEqual(
            str(student.data["snapshot"]["trace"][0]["resource"]["id"]),
            str(self.resource.id),
        )
        self.client.force_login(self.teacher)
        self.assertEqual(self.client.get(f"/api/memories/{memory_id}/").status_code, 200)

    def test_legacy_lesson_hides_other_teachers_material_from_its_session_owner(self):
        other_teacher = User.objects.create_user(
            username="legacy-second-teacher",
            email="legacy-other-teacher@example.test",
            display_name="Legacy Second Teacher",
            password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=other_teacher, enabled=True)
        ClassMembership.objects.create(
            classroom=self.classroom, user=other_teacher,
            role=ClassMembership.Role.TEACHER,
        )
        foreign = Resource.objects.create(
            classroom=self.classroom, uploaded_by=other_teacher,
            name="Other teacher's private slides",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.CLASS_VISIBLE,
        )
        # Historical rows can predate the ownership rule. They must remain
        # intact in the database but cannot disclose another teacher's files.
        session = TeachingSession.objects.create(
            classroom=self.classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            status=TeachingSession.Status.ENDED,
        )
        memory = ClassMemory.objects.create(
            classroom=self.classroom, session=session,
            committed_by=self.teacher, title="Legacy combined lesson",
            snapshot={
                "trace": [
                    {"kind": "resource", "resource": {
                        "id": str(self.resource.id), "name": self.resource.name,
                    }},
                    {"kind": "resource", "resource": {
                        "id": str(foreign.id), "name": foreign.name,
                    }},
                    {"kind": "whiteboard", "whiteboard": {
                        "id": "board-1", "name": "Whiteboard",
                    }},
                ],
                "annotations": [
                    {"target_kind": "resource", "resource_id": str(foreign.id),
                     "strokes": [{"id": "private-ink"}]},
                ],
                "whiteboards": [{"id": "board-1", "name": "Whiteboard"}],
            },
        )
        response = self.client.get(f"/api/memories/{memory.id}/")
        self.assertEqual(response.status_code, 200)
        snapshot = response.data["snapshot"]
        self.assertEqual(
            [str(item["resource"]["id"]) for item in snapshot["trace"]
             if item.get("kind") == "resource"],
            [str(self.resource.id)],
        )
        self.assertEqual(len(snapshot["whiteboards"]), 1)
        self.assertEqual(snapshot["annotations"], [])

        other = APIClient()
        other.force_login(other_teacher)
        self.assertEqual(other.get(f"/api/memories/{memory.id}/").status_code, 404)
        memory.refresh_from_db()
        self.assertEqual(len(memory.snapshot["trace"]), 3)

    def test_viewport_history_is_revision_guarded_append_only_and_committed(self):
        session_id = self.start_session()
        endpoint = f"/api/teaching-sessions/{session_id}/"
        resource_id = str(self.resource.pk)
        moment = self.client.post(endpoint + "moments/", {
            "kind": "resource", "resource_id": resource_id,
            "resource_position": 1, "client_key": "history-view-test",
        }, format="json")
        self.assertEqual(moment.status_code, 201, moment.data)
        geometry = {"version": 1, "stageAspect": 16/9, "pageAspect": 0.75,
                    "pageWidthFraction": 0.4219, "frameLeft": 0, "frameTop": 0,
                    "frameWidth": 1, "frameHeight": 1, "zoom": 2.5,
                    "panX": -0.12, "panY": 0.085}
        ink = [{"id": "a", "space": "workspace-v2", "points": [{"x": 420, "y": 330}]}]
        first = {"geometry": geometry, "strokes": ink, "atSeconds": 3}
        second = {"geometry": {**geometry, "panX": 0.15}, "strokes": [], "atSeconds": 8}
        stage = {"mode": "resource", "resource_id": resource_id, "page": 1}
        def save(events, revision, page=1):
            return self.client.patch(endpoint + "state/", {
                "current_stage": stage, "expected_revision": revision,
                "viewport_updates": [{"client_key": "history-view-test",
                                      "resource_id": resource_id, "page": page, "snapshots": events}],
            }, format="json")
        self.assertEqual(save([first], 0).status_code, 200)
        self.assertEqual(save([first, second], 0).status_code, 409)
        self.assertEqual(save([first, second], 1, page=2).status_code, 400)
        self.assertEqual(save([{**first, "strokes": []}], 1).status_code, 400)
        self.assertEqual(save([first, second], 1).status_code, 200)
        self.assertEqual(save([first], 2).status_code, 200)
        live = self.client.get(endpoint + "moments/")
        self.assertEqual(live.data[0]["viewport_snapshots"], [first, second])
        ended = self.client.post(endpoint + "end/", {"title": "Viewport history"}, format="json")
        self.assertEqual(ended.status_code, 201, ended.data)
        self.assertEqual(ended.data["snapshot"]["trace"][0]["viewport_snapshots"], [first, second])
        from .access import student_memory_snapshot
        memory = ClassMemory.objects.get(session_id=session_id)
        self.assertEqual(student_memory_snapshot(memory)["trace"][0]["viewport_snapshots"], [first, second])

    def test_recorded_writing_view_survives_personal_commit_and_projection(self):
        session_id = self.start_session()
        endpoint = f"/api/teaching-sessions/{session_id}/"
        geometry = {"version": 1, "stageAspect": 16/9, "pageAspect": 0.75,
                    "pageWidthFraction": 0.4219, "frameLeft": 0, "frameTop": 0,
                    "frameWidth": 1, "frameHeight": 1, "zoom": 2.5,
                    "panX": -0.12, "panY": 0.085}
        ink = [{"id": "zoomed", "tool": "pen", "space": "workspace-v2",
                "captureGeometry": geometry,
                "points": [{"x": 420, "y": 330}, {"x": 460, "y": 340}]}]
        moment = self.client.post(endpoint + "moments/", {
            "kind": "resource", "resource_id": str(self.resource.pk),
            "resource_position": 1, "client_key": "zoom-view-test",
        }, format="json")
        self.assertEqual(moment.status_code, 201, moment.data)
        body = {"target_kind": "resource", "resource_id": str(self.resource.pk),
                "resource_position": 1, "expected_revision": 0, "strokes": ink}
        invalid = [{**ink[0], "captureGeometry": {**geometry, "zoom": 99}}]
        rejected = self.client.put(endpoint + "annotations/", {
            **body, "strokes": invalid,
        }, format="json")
        self.assertEqual(rejected.status_code, 400, rejected.data)
        saved = self.client.put(endpoint + "annotations/", body, format="json")
        self.assertEqual(saved.status_code, 200, saved.data)
        self.assertEqual(saved.data["strokes"], ink)
        moments = self.client.get(endpoint + "moments/")
        self.assertEqual(moments.data[0]["strokes_snapshot"], ink)
        ended = self.client.post(endpoint + "end/", {"title": "Zoomed view"}, format="json")
        self.assertEqual(ended.status_code, 201, ended.data)
        self.assertEqual(ended.data["snapshot"]["trace"][0]["strokes_snapshot"], ink)
        memory = ClassMemory.objects.get(session_id=session_id)
        from .access import student_memory_snapshot
        self.assertEqual(student_memory_snapshot(memory)["trace"][0]["strokes_snapshot"], ink)

    def test_classroom_session_commits_exact_teaching_trace_and_annotation_style(self):
        session_id = self.start_session()

        state = self.client.patch(
            f"/api/teaching-sessions/{session_id}/state/",
            {
                "current_stage": {
                    "mode": "resource",
                    "resource_id": str(self.resource.id),
                    "follow_enabled": True,
                    "position": 19,
                },
                "expected_revision": 0,
            },
            format="json",
        )
        self.assertEqual(state.status_code, status.HTTP_200_OK)
        self.assertEqual(state.data["revision"], 1)

        student_client = APIClient()
        student_client.force_login(self.student)
        active = student_client.get(
            f"/api/classes/{self.classroom.id}/teaching-sessions/active/"
        )
        self.assertEqual(active.status_code, status.HTTP_200_OK)
        self.assertEqual(active.data["id"], session_id)
        self.assertEqual(active.data["current_stage"]["position"], 19)

        board = self.client.post(
            f"/api/teaching-sessions/{session_id}/whiteboards/",
            {"name": "Whiteboard 1", "client_key": "board-1"},
            format="json",
        )
        self.assertEqual(board.status_code, status.HTTP_201_CREATED)

        board_retry = self.client.post(
            f"/api/teaching-sessions/{session_id}/whiteboards/",
            {"name": "Whiteboard 1", "client_key": "board-1"},
            format="json",
        )
        self.assertEqual(board_retry.status_code, status.HTTP_200_OK)
        self.assertEqual(board_retry.data["id"], board.data["id"])

        first_slide = self.client.post(
            f"/api/teaching-sessions/{session_id}/moments/",
            {
                "client_key": "trace-slide-19",
                "kind": "resource",
                "resource_id": str(self.resource.id),
                "resource_position": 19,
            },
            format="json",
        )
        board_moment = self.client.post(
            f"/api/teaching-sessions/{session_id}/moments/",
            {
                "kind": "whiteboard",
                "whiteboard_id": board.data["id"],
            },
            format="json",
        )
        revisit = self.client.post(
            f"/api/teaching-sessions/{session_id}/moments/",
            {
                "client_key": "trace-slide-19-revisit",
                "kind": "resource",
                "resource_id": str(self.resource.id),
                "resource_position": 19,
            },
            format="json",
        )
        self.assertEqual(first_slide.status_code, status.HTTP_201_CREATED)
        self.assertEqual(board_moment.status_code, status.HTTP_201_CREATED)
        self.assertEqual(revisit.status_code, status.HTTP_201_CREATED)

        first_slide_retry = self.client.post(
            f"/api/teaching-sessions/{session_id}/moments/",
            {
                "client_key": "trace-slide-19",
                "kind": "resource",
                "resource_id": str(self.resource.id),
                "resource_position": 19,
            },
            format="json",
        )
        self.assertEqual(first_slide_retry.status_code, status.HTTP_200_OK)
        self.assertEqual(first_slide_retry.data["id"], first_slide.data["id"])
        self.assertEqual(
            TeachingSession.objects.get(id=session_id).moments.count(),
            3,
        )

        strokes = [
            {
                "id": "stroke-red",
                "tool": "pen",
                "color": "#D92D20",
                "width": 8,
                "opacity": 0.95,
                "points": [{"x": 120, "y": 220}, {"x": 320, "y": 260}],
            },
            {
                "id": "highlight-yellow",
                "tool": "highlight",
                "color": "#FEC84B",
                "width": 22,
                "opacity": 0.3,
                "points": [{"x": 180, "y": 400}, {"x": 520, "y": 400}],
            },
        ]
        annotation = self.client.put(
            f"/api/teaching-sessions/{session_id}/annotations/",
            {
                "target_kind": "resource",
                "resource_id": str(self.resource.id),
                "resource_position": 19,
                "expected_revision": 0,
                "strokes": strokes,
            },
            format="json",
        )
        self.assertEqual(annotation.status_code, status.HTTP_200_OK)
        self.assertEqual(annotation.data["strokes"], strokes)

        ended = self.client.post(
            f"/api/teaching-sessions/{session_id}/end/",
            {"title": "Second Normal Form (2NF)"},
            format="json",
        )
        self.assertEqual(ended.status_code, status.HTTP_201_CREATED)
        self.assertEqual(ClassMemory.objects.count(), 1)

        snapshot = ended.data["snapshot"]
        self.assertEqual(snapshot["teaching_mode"], "classroom")
        self.assertEqual(
            [item["kind"] for item in snapshot["trace"]],
            ["resource", "whiteboard", "resource"],
        )
        self.assertEqual(
            [item["resource"]["position"] if item["resource"] else None for item in snapshot["trace"]],
            [19, None, 19],
        )
        self.assertEqual(snapshot["annotations"][0]["strokes"], strokes)

        memory_for_student = student_client.get(
            f"/api/memories/{ended.data['id']}/"
        )
        self.assertEqual(memory_for_student.status_code, status.HTTP_200_OK)
        self.assertEqual(
            memory_for_student.data["snapshot"]["annotations"][0]["strokes"][0]["color"],
            "#D92D20",
        )

        stale_update = self.client.patch(
            f"/api/teaching-sessions/{session_id}/state/",
            {"current_stage": {"mode": "whiteboard"}},
            format="json",
        )
        self.assertEqual(stale_update.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            TeachingSession.objects.get(id=session_id).status,
            TeachingSession.Status.ENDED,
        )

    def test_teacher_memory_preserves_private_moments_but_students_cannot_read_them(self):
        restricted = Resource.objects.create(
            classroom=self.classroom,
            uploaded_by=self.teacher,
            name="Teacher Only.pdf",
            kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        session_id = self.start_session()

        moment = self.client.post(
            f"/api/teaching-sessions/{session_id}/moments/",
            {
                "client_key": "teacher-private-page",
                "kind": "resource",
                "resource_id": str(restricted.id),
                "resource_position": 2,
            },
            format="json",
        )
        self.assertEqual(moment.status_code, status.HTTP_201_CREATED)

        annotation = self.client.put(
            f"/api/teaching-sessions/{session_id}/annotations/",
            {
                "target_kind": "resource",
                "resource_id": str(restricted.id),
                "resource_position": 2,
                "expected_revision": 0,
                "strokes": [{"id": "private-stroke", "points": []}],
            },
            format="json",
        )
        self.assertEqual(annotation.status_code, status.HTTP_200_OK)

        ended = self.client.post(
            f"/api/teaching-sessions/{session_id}/end/",
            {"title": "Private teaching notes"},
            format="json",
        )
        self.assertEqual(ended.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(ended.data["snapshot"]["trace"]), 1)
        self.assertEqual(ended.data["snapshot"]["annotations"][0]["strokes"][0]["id"], "private-stroke")

        student_client = APIClient()
        student_client.force_login(self.student)
        student_memories = student_client.get(f"/api/classes/{self.classroom.id}/memories/")
        self.assertEqual(student_memories.status_code, status.HTTP_200_OK)
        self.assertEqual(student_memories.data, [])
        student_detail = student_client.get(f"/api/memories/{ended.data['id']}/")
        self.assertEqual(student_detail.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.get(f"/api/memories/{ended.data['id']}/").status_code,
                         status.HTTP_200_OK)

    def test_students_cannot_read_private_active_teaching_data(self):
        secret = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher,
            name="Private answer key.pdf", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        session_id = self.start_session()
        self.client.patch(
            f"/api/teaching-sessions/{session_id}/state/",
            {"current_stage": {
                "mode": "resource", "resource": {"id": str(secret.id), "name": secret.name},
                "follow_enabled": True,
                "annotations": [{"id": "private-ink"}],
                "internal_note": "never expose",
            }, "expected_revision": 0},
            format="json",
        )
        moment = self.client.post(
            f"/api/teaching-sessions/{session_id}/moments/",
            {"kind": "resource", "resource_id": str(secret.id), "resource_position": 1},
            format="json",
        )
        self.assertEqual(moment.status_code, status.HTTP_201_CREATED)
        self.client.put(
            f"/api/teaching-sessions/{session_id}/annotations/",
            {"target_kind": "resource", "resource_id": str(secret.id),
             "resource_position": 1, "expected_revision": 0,
             "strokes": [{"id": "private-ink"}]},
            format="json",
        )
        student = APIClient()
        student.force_login(self.student)
        active = student.get(f"/api/classes/{self.classroom.id}/teaching-sessions/active/")
        direct = student.get(f"/api/teaching-sessions/{session_id}/state/")
        self.assertEqual(active.data["current_stage"], {"mode": "hidden"})
        self.assertEqual(direct.data["current_stage"], {"mode": "hidden"})
        self.assertNotIn(secret.name, str(active.data))
        self.assertNotIn("private-ink", str(direct.data))
        self.assertEqual(student.get(f"/api/teaching-sessions/{session_id}/moments/").data, [])
        self.assertEqual(student.get(f"/api/teaching-sessions/{session_id}/annotations/").data, [])
        self.assertEqual(self.client.get(f"/api/teaching-sessions/{session_id}/moments/").data[0]["resource_id"], str(secret.id))

    def test_student_memory_redacts_only_revoked_resource_in_mixed_lesson(self):
        private_resource = Resource.objects.create(
            classroom=self.classroom, uploaded_by=self.teacher,
            name="Private examples.pdf", kind=Resource.Kind.PDF,
            visibility=Resource.Visibility.TEACHER_PRIVATE,
        )
        session_id = self.start_session()
        for index, resource in enumerate((self.resource, private_resource), 1):
            response = self.client.post(
                f"/api/teaching-sessions/{session_id}/moments/",
                {"kind": "resource", "resource_id": str(resource.id),
                 "resource_position": index},
                format="json",
            )
            self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        ended = self.client.post(f"/api/teaching-sessions/{session_id}/end/",
                                 {"title": "Mixed lesson"}, format="json")
        self.assertEqual(len(ended.data["snapshot"]["trace"]), 2)
        student = APIClient()
        student.force_login(self.student)
        before = student.get(f"/api/memories/{ended.data['id']}/")
        self.assertEqual(before.status_code, status.HTTP_200_OK)
        self.assertEqual(len(before.data["snapshot"]["trace"]), 1)
        self.assertEqual(before.data["snapshot"]["trace"][0]["resource"]["id"], str(self.resource.id))

        self.resource.visibility = Resource.Visibility.TEACHER_PRIVATE
        self.resource.save(update_fields=["visibility"])
        after = student.get(f"/api/memories/{ended.data['id']}/")
        self.assertEqual(after.status_code, status.HTTP_404_NOT_FOUND)
        teacher = self.client.get(f"/api/memories/{ended.data['id']}/")
        self.assertEqual(len(teacher.data["snapshot"]["trace"]), 2)

    def test_student_live_stage_and_saved_memory_redact_foreign_linked_asset(self):
        # The resource was correctly visible when teaching began. Simulate a
        # corrupt legacy import or asset reassignment after its presentation.
        session_id = self.start_session()
        root = f"/api/teaching-sessions/{session_id}/"
        stage = self.client.patch(root + "state/", {
            "expected_revision": 0,
            "current_stage": {
                "mode": "resource",
                "follow_enabled": True,
                "resource": {"id": str(self.resource.pk), "name": self.resource.name},
            },
        }, format="json")
        self.assertEqual(stage.status_code, 200)
        moment = self.client.post(root + "moments/", {
            "kind": "resource", "resource_id": str(self.resource.pk),
            "resource_position": 1,
        }, format="json")
        self.assertEqual(moment.status_code, 201)
        student = APIClient()
        student.force_login(self.student)
        before = student.get(root + "state/")
        self.assertEqual(before.status_code, 200)
        self.assertEqual(before.data["current_stage"]["mode"], "resource")

        from classrooms.models import ResourceAsset
        foreign = User.objects.create_user(
            username="legacy-projection-foreign",
            email="legacy-projection-foreign@example.test",
            password="Correct-Horse-71!",
        )
        asset = ResourceAsset.objects.create(
            uploaded_by=foreign, original_name="foreign.pdf",
            kind=ResourceAsset.Kind.PDF, size_bytes=4,
            file="legacy/foreign.pdf",
        )
        Resource.objects.filter(pk=self.resource.pk).update(asset=asset)
        after = student.get(root + "state/")
        self.assertEqual(after.status_code, 200)
        self.assertEqual(after.data["current_stage"], {"mode": "hidden"})
        self.assertEqual(student.get(root + "moments/").data, [])
        finished = self.client.post(root + "end/", {
            "title": "Lesson with forged legacy file link",
        }, format="json")
        self.assertEqual(finished.status_code, 201, finished.data)
        memory_id = finished.data["id"]
        self.assertEqual(student.get(f"/api/memories/{memory_id}/").status_code, 404)
        self.assertEqual(
            student.get(f"/api/classes/{self.classroom.pk}/memories/").data, [],
        )

    def test_annotation_revisions_reject_stale_strokes_and_keep_newer_ink(self):
        session_id = self.start_session()
        url = f"/api/teaching-sessions/{session_id}/annotations/"
        base = {
            "target_kind": "resource",
            "resource_id": str(self.resource.id),
            "resource_position": 4,
        }
        first = self.client.put(
            url, {**base, "expected_revision": 0, "strokes": [{"id": "original"}]},
            format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data["revision"], 1)
        stale = self.client.put(
            url, {**base, "expected_revision": 0, "strokes": [{"id": "stale"}]},
            format="json",
        )
        self.assertEqual(stale.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(stale.data["code"], "stale_annotation_revision")
        self.assertEqual(stale.data["current_revision"], 1)
        read = self.client.get(url)
        self.assertEqual(read.data[0]["strokes"][0]["id"], "original")
        self.assertEqual(read.data[0]["revision"], 1)

        retry = self.client.put(
            url, {**base, "expected_revision": 1, "strokes": [{"id": "latest"}]},
            format="json",
        )
        self.assertEqual(retry.status_code, status.HTTP_200_OK)
        self.assertEqual(retry.data["revision"], 2)
        self.assertEqual(self.client.get(url).data[0]["strokes"][0]["id"], "latest")

        # A separate document/page still begins at revision zero.
        other_page = self.client.put(
            url, {**base, "resource_position": 5, "expected_revision": 0,
                  "strokes": [{"id": "page-five"}]},
            format="json",
        )
        self.assertEqual(other_page.status_code, status.HTTP_200_OK)
        self.assertEqual(other_page.data["revision"], 1)

    def test_annotation_revisions_reject_invalid_request_versions(self):
        session_id = self.start_session()
        url = f"/api/teaching-sessions/{session_id}/annotations/"
        for value in (None, True, "0", -1, 2.5):
            with self.subTest(version=value):
                invalid = self.client.put(url, {
                    "target_kind": "resource", "resource_id": str(self.resource.id),
                    "resource_position": 1, "strokes": [],
                    "expected_revision": value,
                }, format="json")
                self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.get(url).data, [])

    def test_student_cannot_start_or_mutate_teaching_session(self):
        student_client = APIClient()
        student_client.force_login(self.student)

        denied_start = student_client.post(
            f"/api/classes/{self.classroom.id}/teaching-sessions/",
            {"mode": "classroom"},
            format="json",
        )
        self.assertEqual(denied_start.status_code, status.HTTP_403_FORBIDDEN)

        session_id = self.start_session()
        denied_state = student_client.patch(
            f"/api/teaching-sessions/{session_id}/state/",
            {"current_stage": {"mode": "resource"}},
            format="json",
        )
        self.assertEqual(denied_state.status_code, status.HTTP_403_FORBIDDEN)

    def test_whiteboard_background_is_versioned_and_preserved_in_class_memory(self):
        session_id = self.start_session()
        boards_url = f"/api/teaching-sessions/{session_id}/whiteboards/"
        first = self.client.post(
            boards_url, {"name": "Grid sheet", "client_key": "grid-1"}, format="json",
        )
        second = self.client.post(
            boards_url, {"name": "Chalkboard", "client_key": "green-2", "background_style": "green"}, format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertEqual(first.data["background_style"], "grid")
        self.assertEqual(first.data["background_revision"], 0)
        self.assertEqual(second.data["background_style"], "green")

        board_url = f"/api/teaching-sessions/{session_id}/whiteboards/{first.data['id']}/background/"
        changed = self.client.patch(
            board_url,
            {"background_style": "green", "expected_revision": 0},
            format="json",
        )
        self.assertEqual(changed.status_code, status.HTTP_200_OK)
        self.assertEqual(changed.data["background_style"], "green")
        self.assertEqual(changed.data["background_revision"], 1)

        stale = self.client.patch(
            board_url, {"background_style": "cream", "expected_revision": 0}, format="json",
        )
        self.assertEqual(stale.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(stale.data["code"], "stale_whiteboard_background")

        for bad in (None, "custom-css", [], {"background": "x"}):
            with self.subTest(background=bad):
                invalid = self.client.patch(
                    board_url, {"background_style": bad, "expected_revision": 1}, format="json",
                )
                self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)

        second_url = f"/api/teaching-sessions/{session_id}/whiteboards/{second.data['id']}/background/"
        changed_other = self.client.patch(
            second_url, {"background_style": "ruled", "expected_revision": 0}, format="json",
        )
        self.assertEqual(changed_other.status_code, status.HTTP_200_OK)

        fetched = self.client.get(boards_url)
        self.assertEqual(
            [(board["background_style"], board["background_revision"]) for board in fetched.data],
            [("green", 1), ("ruled", 1)],
        )

        ended = self.client.post(
            f"/api/teaching-sessions/{session_id}/end/", {"title": "Maths lesson"},
            format="json",
        )
        self.assertEqual(ended.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            [board["background_style"] for board in ended.data["snapshot"]["whiteboards"]],
            ["green", "ruled"],
        )
        locked = self.client.patch(
            board_url, {"background_style": "dark", "expected_revision": 1}, format="json",
        )
        self.assertEqual(locked.status_code, status.HTTP_409_CONFLICT)

    def test_student_cannot_modify_whiteboard_background(self):
        session_id = self.start_session()
        created = self.client.post(
            f"/api/teaching-sessions/{session_id}/whiteboards/",
            {"name": "Private working sheet"}, format="json",
        )
        student_client = APIClient()
        student_client.force_login(self.student)
        denied = student_client.patch(
            f"/api/teaching-sessions/{session_id}/whiteboards/{created.data['id']}/background/",
            {"background_style": "dark", "expected_revision": 0}, format="json",
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

    def test_memory_revisits_preserve_each_visit_ink_and_background(self):
        session_id = self.start_session()
        moments_url = f"/api/teaching-sessions/{session_id}/moments/"
        annotation_url = f"/api/teaching-sessions/{session_id}/annotations/"
        boards_url = f"/api/teaching-sessions/{session_id}/whiteboards/"
        created_board = self.client.post(
            boards_url, {"name": "Worked problems", "client_key": "board-1"}, format="json",
        )
        self.assertEqual(created_board.status_code, status.HTTP_201_CREATED)
        board_id = created_board.data["id"]

        def moment(kind, key):
            data = {"kind": kind, "client_key": key}
            if kind == "whiteboard":
                data["whiteboard_id"] = board_id
            else:
                data.update({"resource_id": str(self.resource.id), "resource_position": 1})
            return self.client.post(moments_url, data, format="json")

        first = moment("whiteboard", "first-board")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(first.data["strokes_snapshot"], [])
        self.assertEqual(first.data["background_style_snapshot"], "grid")

        ink_a = [{"id": "first-example"}]
        saved_a = self.client.put(
            annotation_url,
            {"target_kind": "whiteboard", "whiteboard_id": board_id,
             "expected_revision": 0, "strokes": ink_a},
            format="json",
        )
        self.assertEqual(saved_a.status_code, status.HTTP_200_OK)

        slide = moment("resource", "one-slide")
        self.assertEqual(slide.status_code, status.HTTP_201_CREATED)
        recolor = self.client.patch(
            f"/api/teaching-sessions/{session_id}/whiteboards/{board_id}/background/",
            {"expected_revision": 0, "background_style": "dark"},
            format="json",
        )
        self.assertEqual(recolor.status_code, status.HTTP_200_OK)

        revisit = moment("whiteboard", "second-board")
        self.assertEqual(revisit.status_code, status.HTTP_201_CREATED)
        self.assertEqual(revisit.data["strokes_snapshot"], ink_a)
        self.assertEqual(revisit.data["background_style_snapshot"], "dark")

        ink_b = [{"id": "first-example"}, {"id": "second-example"}]
        saved_b = self.client.put(
            annotation_url,
            {"target_kind": "whiteboard", "whiteboard_id": board_id,
             "expected_revision": 1, "strokes": ink_b},
            format="json",
        )
        self.assertEqual(saved_b.status_code, status.HTTP_200_OK)

        visible = self.client.get(moments_url)
        self.assertEqual(visible.status_code, status.HTTP_200_OK)
        self.assertEqual(visible.data[0]["strokes_snapshot"], ink_a)
        self.assertEqual(visible.data[2]["strokes_snapshot"], ink_b)

        ended = self.client.post(
            f"/api/teaching-sessions/{session_id}/end/", {"title": "Revisit lesson"}, format="json",
        )
        self.assertEqual(ended.status_code, status.HTTP_201_CREATED)
        trace = ended.data["snapshot"]["trace"]
        self.assertEqual([entry["strokes_snapshot"] for entry in trace], [ink_a, [], ink_b])
        self.assertEqual(
            [entry["background_style_snapshot"] for entry in trace],
            ["grid", "", "dark"],
        )
        self.assertTrue(all(entry["created_at"] for entry in trace))
        self.assertEqual(
            ended.data["snapshot"]["whiteboards"][0]["background_style"], "dark",
        )

        student = APIClient()
        student.force_login(self.student)
        student_memory = student.get(f"/api/memories/{ended.data['id']}/")
        self.assertEqual(student_memory.status_code, status.HTTP_200_OK)
        self.assertEqual(
            student_memory.data["snapshot"]["trace"][0]["strokes_snapshot"], ink_a,
        )

    def test_stage_patch_rejects_stale_device_without_overwriting_teacher_state(self):
        session_id = self.start_session()
        url = f"/api/teaching-sessions/{session_id}/state/"
        first = self.client.patch(
            url,
            {"expected_revision": 0, "current_stage": {
                "mode": "resource", "resource": {"id": str(self.resource.id)},
                "page": 3,
            }},
            format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data["revision"], 1)

        stale = self.client.patch(
            url,
            {"expected_revision": 0, "current_stage": {
                "mode": "resource", "resource": {"id": str(self.resource.id)},
                "page": 1,
            }},
            format="json",
        )
        self.assertEqual(stale.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(stale.data["code"], "stale_stage_revision")
        self.assertEqual(stale.data["current_revision"], 1)
        session = TeachingSession.objects.get(id=session_id)
        self.assertEqual(session.revision, 1)
        self.assertEqual(session.current_stage["page"], 3)

        second = self.client.patch(
            url,
            {"expected_revision": 1, "current_stage": {
                "mode": "resource", "resource": {"id": str(self.resource.id)},
                "page": 4,
            }},
            format="json",
        )
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(second.data["revision"], 2)
        session.refresh_from_db()
        self.assertEqual(session.current_stage["page"], 4)

    def test_stage_patch_requires_valid_expected_revision(self):
        session_id = self.start_session()
        url = f"/api/teaching-sessions/{session_id}/state/"
        for invalid in (None, "0", True, -1, 0.5):
            with self.subTest(expected_revision=invalid):
                result = self.client.patch(
                    url, {"current_stage": {"mode": "whiteboard"},
                          "expected_revision": invalid}, format="json",
                )
                self.assertEqual(result.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(TeachingSession.objects.get(id=session_id).revision, 0)

    def test_active_session_returns_200_null_when_none_active(self):
        response = self.client.get(
            f"/api/classes/{self.classroom.id}/teaching-sessions/active/"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data)

    def test_only_in_person_sessions_may_be_created_by_api(self):
        url = f"/api/classes/{self.classroom.id}/teaching-sessions/"
        for requested_mode in ("online", "hybrid"):
            with self.subTest(mode=requested_mode):
                response = self.client.post(url, {"mode": requested_mode}, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("coming soon", response.data["detail"])
                self.assertEqual(TeachingSession.objects.count(), 0)

        default = self.client.post(url, {}, format="json")
        self.assertEqual(default.status_code, status.HTTP_201_CREATED)
        self.assertEqual(default.data["mode"], "classroom")

        resumed = self.client.post(url, {"mode": "classroom"}, format="json")
        self.assertEqual(resumed.status_code, status.HTTP_200_OK)
        self.assertEqual(resumed.data["id"], default.data["id"])
        self.assertEqual(TeachingSession.objects.count(), 1)

    def test_database_prevents_duplicate_active_sessions_for_a_class(self):
        session_id = self.start_session()
        self.assertTrue(TeachingSession.objects.filter(pk=session_id).exists())

        # The constraint protects even code paths that bypass the HTTP handler.
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                TeachingSession.objects.create(
                    classroom=self.classroom,
                    started_by=self.teacher,
                    mode=TeachingSession.Mode.CLASSROOM,
                )
        self.assertEqual(
            TeachingSession.objects.filter(
                classroom=self.classroom, status=TeachingSession.Status.ACTIVE
            ).count(),
            1,
        )

    def test_service_blocks_new_active_session_after_one_was_started(self):
        first = start_teaching_session(
            classroom=self.classroom,
            user=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
        )
        with self.assertRaisesMessage(ValidationError, "already has an active"):
            start_teaching_session(
                classroom=self.classroom,
                user=self.teacher,
                mode=TeachingSession.Mode.CLASSROOM,
            )
        self.assertEqual(TeachingSession.objects.count(), 1)
        self.assertEqual(
            TeachingSession.objects.first().id,
            first.id,
        )

    def test_service_blocks_new_remote_sessions_without_changing_mode_history(self):
        for requested_mode in ("online", "hybrid"):
            with self.subTest(mode=requested_mode):
                with self.assertRaisesMessage(ValidationError, "coming soon"):
                    start_teaching_session(
                        classroom=self.classroom,
                        user=self.teacher,
                        mode=requested_mode,
                    )
        self.assertEqual(TeachingSession.objects.count(), 0)

    def test_old_remote_session_remains_readable_but_cannot_resume_as_in_person(self):
        # Older records must survive the release gate without changing modes.
        old_session = TeachingSession.objects.create(
            classroom=self.classroom,
            started_by=self.teacher,
            mode=TeachingSession.Mode.ONLINE,
        )
        url = f"/api/classes/{self.classroom.id}/teaching-sessions/"

        active = self.client.get(
            f"/api/classes/{self.classroom.id}/teaching-sessions/active/"
        )
        self.assertEqual(active.status_code, status.HTTP_200_OK)
        self.assertEqual(active.data["mode"], "online")

        blocked = self.client.post(url, {"mode": "classroom"}, format="json")
        self.assertEqual(blocked.status_code, status.HTTP_409_CONFLICT)
        self.assertIn("still active", blocked.data["detail"])
        self.assertEqual(TeachingSession.objects.count(), 1)

        old_session.refresh_from_db()
        self.assertEqual(old_session.mode, TeachingSession.Mode.ONLINE)

        # Existing sessions remain readable by enrolled learners.
        student_client = APIClient()
        student_client.force_login(self.student)
        previous_state = student_client.get(
            f"/api/teaching-sessions/{old_session.id}/state/"
        )
        self.assertEqual(previous_state.status_code, status.HTTP_200_OK)
        self.assertEqual(previous_state.data["mode"], "online")

        old_session.status = TeachingSession.Status.ENDED
        old_session.save(update_fields=["status"])
        started = self.client.post(url, {"mode": "classroom"}, format="json")
        self.assertEqual(started.status_code, status.HTTP_201_CREATED)
        self.assertEqual(started.data["mode"], "classroom")
        self.assertEqual(TeachingSession.objects.count(), 2)

    def test_two_successive_in_person_lessons_keep_independent_class_memories(self):
        first_id = self.start_session()
        first_strokes = [{"id": "lesson-one-mark", "points": [{"x": 1, "y": 2}]}]
        first_annotation = self.client.put(
            f"/api/teaching-sessions/{first_id}/annotations/",
            {
                "target_kind": "resource",
                "resource_id": str(self.resource.id),
                "resource_position": 4,
                "expected_revision": 0,
                "strokes": first_strokes,
            },
            format="json",
        )
        self.assertEqual(first_annotation.status_code, status.HTTP_200_OK)
        first_end = self.client.post(
            f"/api/teaching-sessions/{first_id}/end/",
            {"title": "Lesson One"},
            format="json",
        )
        self.assertEqual(first_end.status_code, status.HTTP_201_CREATED)

        second_id = self.start_session()
        self.assertNotEqual(str(first_id), str(second_id))
        second_annotations = self.client.get(
            f"/api/teaching-sessions/{second_id}/annotations/"
        )
        self.assertEqual(second_annotations.status_code, status.HTTP_200_OK)
        self.assertEqual(second_annotations.data, [])
        second_whiteboards = self.client.get(
            f"/api/teaching-sessions/{second_id}/whiteboards/"
        )
        self.assertEqual(second_whiteboards.status_code, status.HTTP_200_OK)
        self.assertEqual(second_whiteboards.data, [])
        second_history = self.client.get(
            f"/api/teaching-sessions/{second_id}/moments/"
        )
        self.assertEqual(second_history.status_code, status.HTTP_200_OK)
        self.assertEqual(second_history.data, [])

        second_strokes = [{"id": "lesson-two-mark", "points": [{"x": 6, "y": 7}]}]
        second_annotation = self.client.put(
            f"/api/teaching-sessions/{second_id}/annotations/",
            {
                "target_kind": "resource",
                "resource_id": str(self.resource.id),
                "resource_position": 7,
                "expected_revision": 0,
                "strokes": second_strokes,
            },
            format="json",
        )
        self.assertEqual(second_annotation.status_code, status.HTTP_200_OK)
        second_end = self.client.post(
            f"/api/teaching-sessions/{second_id}/end/",
            {"title": "Lesson Two"},
            format="json",
        )
        self.assertEqual(second_end.status_code, status.HTTP_201_CREATED)

        memories = ClassMemory.objects.filter(classroom=self.classroom)
        self.assertEqual(memories.count(), 2)
        first_memory = memories.get(session_id=first_id)
        second_memory = memories.get(session_id=second_id)
        self.assertEqual(first_memory.snapshot["annotations"][0]["strokes"], first_strokes)
        self.assertEqual(second_memory.snapshot["annotations"][0]["strokes"], second_strokes)
        self.assertNotEqual(first_memory.id, second_memory.id)
