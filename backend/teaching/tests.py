from unittest.mock import patch
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import ClassMembership, Classroom, Resource
from .models import ClassMemory, TeachingSession
from .realtime_models import LiveComment, LiveParticipant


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

    def test_classroom_session_commits_exact_teaching_trace_and_annotation_style(self):
        session_id = self.start_session()

        state = self.client.patch(
            f"/api/teaching-sessions/{session_id}/state/",
            {
                "current_stage": {
                    "mode": "resource",
                    "resource_id": str(self.resource.id),
                    "position": 19,
                }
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

    def test_class_memory_excludes_restricted_resource_moments(self):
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
        self.assertEqual(ended.data["snapshot"]["trace"], [])
        self.assertEqual(ended.data["snapshot"]["annotations"], [])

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

    def start_online_session(self):
        response = self.client.post(
            f"/api/classes/{self.classroom.id}/teaching-sessions/",
            {"mode": "online"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return response.data["id"]

    def test_student_can_comment_and_raise_hand_but_not_grant_microphones(self):
        session_id = self.start_online_session()
        student_client = APIClient()
        student_client.force_login(self.student)

        joined = student_client.get(f"/api/teaching-sessions/{session_id}/communication/")
        self.assertEqual(joined.status_code, 200)
        self.assertEqual(joined.data["self"]["can_speak"], False)
        self.assertEqual(joined.data["self"]["is_teacher"], False)

        comment = student_client.post(
            f"/api/teaching-sessions/{session_id}/communication/",
            {"action": "comment", "kind": "question", "body": "Can we revisit slide three?"},
            format="json",
        )
        self.assertEqual(comment.status_code, 201)
        self.assertEqual(LiveComment.objects.count(), 1)

        hand = student_client.post(
            f"/api/teaching-sessions/{session_id}/communication/",
            {"action": "hand", "raised": True}, format="json",
        )
        self.assertEqual(hand.status_code, 200)
        self.assertTrue(hand.data["hand_raised"])

        denied = student_client.post(
            f"/api/teaching-sessions/{session_id}/communication/",
            {"action": "speak", "user_id": str(self.student.pk), "allowed": True},
            format="json",
        )
        self.assertEqual(denied.status_code, 403)
        self.assertFalse(LiveParticipant.objects.get(session_id=session_id, user=self.student).can_speak)

        teacher_state = self.client.get(f"/api/teaching-sessions/{session_id}/communication/")
        self.assertEqual(teacher_state.status_code, 200)
        self.assertEqual(len(teacher_state.data["comments"]), 1)
        self.assertTrue(any(
            person["hand_raised"]
            for person in teacher_state.data["participants"]
            if person["user_id"] == str(self.student.pk)
        ))

        answered = self.client.post(
            f"/api/teaching-sessions/{session_id}/communication/",
            {"action": "answer", "comment_id": comment.data["id"]}, format="json",
        )
        self.assertEqual(answered.status_code, 200)
        self.assertIsNotNone(answered.data["answered_at"])

    def test_live_communication_rejects_anonymous_outsiders_and_ended_sessions(self):
        session_id = self.start_online_session()
        outsider = User.objects.create_user(
            username="outsider",
            password="Correct-Horse-71!",
            email="outsider@example.com",
        )
        other = APIClient()
        other.force_login(outsider)
        response = other.get(f"/api/teaching-sessions/{session_id}/communication/")
        self.assertEqual(response.status_code, 403)

        self.client.post(f"/api/teaching-sessions/{session_id}/end/", {"title": "Done"}, format="json")
        student = APIClient()
        student.force_login(self.student)
        closed = student.post(
            f"/api/teaching-sessions/{session_id}/media-token/", {}, format="json",
        )
        self.assertEqual(closed.status_code, 409)

    def test_livekit_token_never_allows_student_camera_or_screen(self):
        session_id = self.start_online_session()
        student = APIClient()
        student.force_login(self.student)
        with patch.dict("os.environ", {
            "LIVEKIT_URL": "wss://demo.livekit.cloud",
            "LIVEKIT_API_KEY": "apikey",
            "LIVEKIT_API_SECRET": "secret-key-at-least-32-characters-long",
        }):
            denied = student.post(
                f"/api/teaching-sessions/{session_id}/media-token/", {}, format="json",
            )
            self.assertEqual(denied.status_code, 200)
            from livekit import api

            claims = api.TokenVerifier("apikey", "secret-key-at-least-32-characters-long").verify(denied.data["token"])
            self.assertTrue(claims.video.can_subscribe)
            self.assertFalse(claims.video.can_publish)

            teacher = self.client.post(
                f"/api/teaching-sessions/{session_id}/media-token/", {}, format="json",
            )
            self.assertEqual(teacher.status_code, 200)
            teacher_claims = api.TokenVerifier("apikey", "secret-key-at-least-32-characters-long").verify(teacher.data["token"])
            self.assertEqual(set(teacher_claims.video.can_publish_sources), {"microphone", "screen_share"})

            with patch("teaching.realtime_views.change_participant_permission") as apply:
                grant = self.client.post(
                    f"/api/teaching-sessions/{session_id}/communication/",
                    {"action": "speak", "user_id": str(self.student.pk), "allowed": True},
                    format="json",
                )
                self.assertEqual(grant.status_code, 200)
                apply.assert_called_once()
            student_retry = student.post(
                f"/api/teaching-sessions/{session_id}/media-token/", {}, format="json",
            )
            granted_claims = api.TokenVerifier("apikey", "secret-key-at-least-32-characters-long").verify(student_retry.data["token"])
            self.assertEqual(granted_claims.video.can_publish_sources, ["microphone"])

    def test_student_stage_poll_is_empty_for_identical_session_revision(self):
        session_id = self.start_session()
        viewer = APIClient()
        viewer.force_login(self.student)
        url = f"/api/classes/{self.classroom.id}/teaching-sessions/active/"
        full = viewer.get(url)
        self.assertEqual(full.status_code, 200)
        self.assertEqual(full.data["revision"], 0)

        unchanged = viewer.get(url, {
            "since_session": str(session_id),
            "since_revision": "0",
        })
        self.assertEqual(unchanged.status_code, 204)
        self.assertFalse(unchanged.content)

        # A different (including earlier) session ID must never be considered
        # identical even when the new session starts at revision zero.
        new_session = viewer.get(url, {
            "since_session": str(self.classroom.id),
            "since_revision": "0",
        })
        self.assertEqual(new_session.status_code, 200)
        missing_revision = viewer.get(url, {"since_session": str(session_id)})
        self.assertEqual(missing_revision.status_code, 200)
        invalid_revision = viewer.get(url, {
            "since_session": str(session_id), "since_revision": "bad",
        })
        self.assertEqual(invalid_revision.status_code, 200)

        stage = {
            "mode": "resource", "page": 7,
            "annotations": [{"id": "ink", "points": [{"x": 1, "y": 2}]}],
        }
        updated = self.client.patch(
            f"/api/teaching-sessions/{session_id}/state/",
            {"current_stage": stage}, format="json",
        )
        self.assertEqual(updated.data["revision"], 1)
        same = self.client.patch(
            f"/api/teaching-sessions/{session_id}/state/",
            {"current_stage": stage}, format="json",
        )
        self.assertEqual(same.data["revision"], 1)
        changed = viewer.get(url, {
            "since_session": str(session_id), "since_revision": "0",
        })
        self.assertEqual(changed.status_code, 200)
        self.assertEqual(changed.data["current_stage"], stage)
        self.assertEqual(changed.data["revision"], 1)

        self.client.post(f"/api/teaching-sessions/{session_id}/end/", {
            "title": "Completed lesson",
        }, format="json")
        ended = viewer.get(url, {
            "since_session": str(session_id), "since_revision": "1",
        })
        self.assertEqual(ended.status_code, 404)

    def test_compact_memory_listing_retains_full_teaching_replay_by_id(self):
        session_id = self.start_session()
        board = self.client.post(
            f"/api/teaching-sessions/{session_id}/whiteboards/",
            {"name": "Notebook sheet", "client_key": "perf-board"}, format="json",
        )
        self.assertEqual(board.status_code, 201)
        moment = self.client.post(
            f"/api/teaching-sessions/{session_id}/moments/",
            {
                "kind": "whiteboard", "whiteboard_id": board.data["id"],
                "client_key": "perf-moment",
            }, format="json",
        )
        self.assertEqual(moment.status_code, 201)
        strokes = [{"id": "keep-me", "points": [{"x": 100, "y": 200}]}]
        save = self.client.put(
            f"/api/teaching-sessions/{session_id}/annotations/",
            {
                "target_kind": "whiteboard",
                "whiteboard_id": board.data["id"],
                "strokes": strokes,
            }, format="json",
        )
        self.assertEqual(save.status_code, 200)
        done = self.client.post(
            f"/api/teaching-sessions/{session_id}/end/",
            {"title": "Preserve writing"}, format="json",
        )
        self.assertEqual(done.status_code, 201)

        viewer = APIClient()
        viewer.force_login(self.student)
        url = f"/api/classes/{self.classroom.id}/memories/"
        compact = viewer.get(url, {"compact": "1"})
        self.assertEqual(compact.status_code, 200)
        self.assertEqual(len(compact.data), 1)
        summary = compact.data[0]
        self.assertTrue(summary["summary_only"])
        self.assertEqual(summary["snapshot"]["trace"][0]["kind"], "whiteboard")
        self.assertNotIn("annotations", summary["snapshot"])
        self.assertNotIn("keep-me", str(summary))

        full = viewer.get(f"/api/memories/{done.data['id']}/")
        self.assertEqual(full.status_code, 200)
        self.assertEqual(full.data["snapshot"]["annotations"][0]["strokes"], strokes)
        old_list = viewer.get(url)
        self.assertEqual(old_list.status_code, 200)
        self.assertEqual(old_list.data[0]["snapshot"]["annotations"][0]["strokes"], strokes)

    def test_live_roster_queries_do_not_grow_per_participant(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        session_id = self.start_online_session()
        endpoint = f"/api/teaching-sessions/{session_id}/communication/"
        self.client.get(endpoint)
        with CaptureQueriesContext(connection) as baseline:
            small = self.client.get(endpoint)
        self.assertEqual(small.status_code, 200)

        users = [
            User(username=f"room-student-{i}", email=f"room-student-{i}@example.org",
                 display_name=f"Room Student {i}", password="not-a-real-hash")
            for i in range(100)
        ]
        User.objects.bulk_create(users)
        previous = 0
        large = None
        for count in (10, 50, 100):
            new_users = users[previous:count]
            ClassMembership.objects.bulk_create([
                ClassMembership(classroom=self.classroom, user=user, role=ClassMembership.Role.STUDENT)
                for user in new_users
            ])
            LiveParticipant.objects.bulk_create([
                LiveParticipant(session_id=session_id, user=user)
                for user in new_users
            ])
            with CaptureQueriesContext(connection) as expanded:
                large = self.client.get(endpoint)
            self.assertEqual(large.status_code, 200)
            self.assertEqual(len(large.data["participants"]), count + 1)
            self.assertLessEqual(
                len(expanded), len(baseline) + 2,
                f"Participant query count grew for {count} students",
            )
            previous = count
        self.assertTrue(any(
            p["is_teacher"] and p["user_id"] == str(self.teacher.id)
            for p in large.data["participants"]
        ))
