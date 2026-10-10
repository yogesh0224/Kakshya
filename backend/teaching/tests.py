import base64
from datetime import timedelta
import json
from unittest.mock import patch

from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import ClassMembership, Classroom, Resource
from .models import ClassMemory, LiveComment, LiveParticipantState, TeachingSession
from .realtime import student_participant_permission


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

    def start_session(self, mode="classroom"):
        response = self.client.post(
            f"/api/classes/{self.classroom.id}/teaching-sessions/",
            {"mode": mode},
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

    @override_settings(
        KAKSHYA_MEDIA_PROVIDER="livekit",
        LIVEKIT_URL="wss://media.example.test",
        LIVEKIT_API_KEY="test-api-key",
        LIVEKIT_API_SECRET="test-api-secret",
        KAKSHYA_MEDIA_TOKEN_TTL_MINUTES=60,
    )
    def test_online_media_access_never_grants_camera(self):
        session_id = self.start_session("online")

        teacher_access = self.client.get(
            f"/api/teaching-sessions/{session_id}/media-access/"
        )
        self.assertEqual(teacher_access.status_code, status.HTTP_200_OK)
        self.assertEqual(teacher_access.data["provider"], "livekit")
        self.assertTrue(teacher_access.data["can_publish_microphone"])
        self.assertTrue(teacher_access.data["can_share_screen"])
        self.assertFalse(teacher_access.data["camera_enabled"])
        self.assertTrue(teacher_access.data["token"])

        payload_segment = teacher_access.data["token"].split(".")[1]
        payload_segment += "=" * (-len(payload_segment) % 4)
        teacher_grants = json.loads(
            base64.urlsafe_b64decode(payload_segment.encode()).decode()
        )["video"]
        self.assertEqual(
            teacher_grants["canPublishSources"],
            ["microphone", "screen_share"],
        )
        self.assertNotIn("camera", teacher_grants["canPublishSources"])

        student_client = APIClient()
        student_client.force_login(self.student)
        student_access = student_client.get(
            f"/api/teaching-sessions/{session_id}/media-access/"
        )
        self.assertEqual(student_access.status_code, status.HTTP_200_OK)
        self.assertFalse(student_access.data["can_publish_microphone"])
        self.assertFalse(student_access.data["can_share_screen"])
        self.assertFalse(student_access.data["camera_enabled"])
        student_payload = student_access.data["token"].split(".")[1]
        student_payload += "=" * (-len(student_payload) % 4)
        student_grants = json.loads(
            base64.urlsafe_b64decode(student_payload.encode()).decode()
        )["video"]
        self.assertFalse(student_grants["canPublish"])
        self.assertNotIn("canPublishSources", student_grants)


    @override_settings(
        KAKSHYA_MEDIA_PROVIDER="livekit",
        LIVEKIT_URL="wss://media.example.test",
        LIVEKIT_API_KEY="test-api-key",
        LIVEKIT_API_SECRET="test-api-secret",
    )
    @patch("teaching.realtime_views.sync_livekit_student_permission", return_value=True)
    def test_teacher_controls_student_speaking_permission(self, mocked_sync):
        session_id = self.start_session("hybrid")
        student_client = APIClient()
        student_client.force_login(self.student)

        student_client.get(f"/api/teaching-sessions/{session_id}/media-access/")
        state = LiveParticipantState.objects.get(
            session_id=session_id,
            user=self.student,
        )
        self.assertFalse(state.speaking_allowed)

        granted = self.client.patch(
            f"/api/teaching-sessions/{session_id}/participants/{self.student.id}/speaking/",
            {"allowed": True},
            format="json",
        )
        self.assertEqual(granted.status_code, status.HTTP_200_OK)
        self.assertTrue(granted.data["participant"]["speaking_allowed"])
        self.assertTrue(granted.data["provider_synced"])
        mocked_sync.assert_called_once()

        access = student_client.get(
            f"/api/teaching-sessions/{session_id}/media-access/"
        )
        self.assertEqual(access.status_code, status.HTTP_200_OK)
        self.assertTrue(access.data["can_publish_microphone"])
        self.assertFalse(access.data["can_share_screen"])
        self.assertFalse(access.data["camera_enabled"])

        student_denied = student_client.patch(
            f"/api/teaching-sessions/{session_id}/participants/{self.teacher.id}/speaking/",
            {"allowed": True},
            format="json",
        )
        self.assertEqual(student_denied.status_code, status.HTTP_403_FORBIDDEN)

    def test_student_provider_permission_is_microphone_only(self):
        allowed = student_participant_permission(True)
        denied = student_participant_permission(False)

        self.assertTrue(allowed.can_publish)
        self.assertTrue(allowed.can_subscribe)
        self.assertFalse(allowed.can_publish_data)
        self.assertEqual(list(allowed.can_publish_sources), [2])

        self.assertFalse(denied.can_publish)
        self.assertEqual(list(denied.can_publish_sources), [])

    def test_hand_raise_and_live_comments_are_server_backed(self):
        session_id = self.start_session("online")
        student_client = APIClient()
        student_client.force_login(self.student)

        raised = student_client.patch(
            f"/api/teaching-sessions/{session_id}/participants/me/",
            {"hand_raised": True, "present": True},
            format="json",
        )
        self.assertEqual(raised.status_code, status.HTTP_200_OK)
        self.assertTrue(raised.data["hand_raised"])

        question = student_client.post(
            f"/api/teaching-sessions/{session_id}/comments/",
            {"kind": "question", "body": "Can you explain this step again?"},
            format="json",
        )
        self.assertEqual(question.status_code, status.HTTP_201_CREATED)
        self.assertEqual(question.data["kind"], LiveComment.Kind.QUESTION)

        comment = student_client.post(
            f"/api/teaching-sessions/{session_id}/comments/",
            {"kind": "comment", "body": "The example is clear."},
            format="json",
        )
        self.assertEqual(comment.status_code, status.HTTP_201_CREATED)

        participants = self.client.get(
            f"/api/teaching-sessions/{session_id}/participants/"
        )
        self.assertEqual(participants.status_code, status.HTTP_200_OK)
        student_state = next(
            item for item in participants.data if item["user_id"] == str(self.student.id)
        )
        self.assertTrue(student_state["hand_raised"])

        comments = self.client.get(
            f"/api/teaching-sessions/{session_id}/comments/"
        )
        self.assertEqual(comments.status_code, status.HTTP_200_OK)
        self.assertEqual(len(comments.data), 2)

        resolved = self.client.patch(
            f"/api/teaching-sessions/{session_id}/comments/{question.data['id']}/",
            {"resolved": True},
            format="json",
        )
        self.assertEqual(resolved.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(resolved.data["resolved_at"])

    @override_settings(
        KAKSHYA_MEDIA_PROVIDER="livekit",
        LIVEKIT_URL="",
        LIVEKIT_API_KEY="",
        LIVEKIT_API_SECRET="",
    )
    def test_media_access_requires_provider_configuration(self):
        session_id = self.start_session("online")
        response = self.client.get(
            f"/api/teaching-sessions/{session_id}/media-access/"
        )
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.data["code"], "media_not_configured")

    @override_settings(
        KAKSHYA_MEDIA_PROVIDER="livekit",
        LIVEKIT_URL="wss://media.example.test",
        LIVEKIT_API_KEY="test-api-key",
        LIVEKIT_API_SECRET="test-api-secret",
    )
    def test_classroom_mode_does_not_open_media_room(self):
        session_id = self.start_session("classroom")
        response = self.client.get(
            f"/api/teaching-sessions/{session_id}/media-access/"
        )
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_participant_list_excludes_stale_heartbeats(self):
        session_id = self.start_session("online")
        student_client = APIClient()
        student_client.force_login(self.student)

        present = student_client.patch(
            f"/api/teaching-sessions/{session_id}/participants/me/",
            {"present": True},
            format="json",
        )
        self.assertEqual(present.status_code, status.HTTP_200_OK)

        state = LiveParticipantState.objects.get(
            session_id=session_id,
            user=self.student,
        )
        LiveParticipantState.objects.filter(id=state.id).update(
            last_seen_at=timezone.now() - timedelta(seconds=46),
        )

        participants = self.client.get(
            f"/api/teaching-sessions/{session_id}/participants/"
        )
        self.assertEqual(participants.status_code, status.HTTP_200_OK)
        self.assertFalse(
            any(item["user_id"] == str(self.student.id) for item in participants.data)
        )

    def test_live_comments_keep_latest_three_hundred_in_chronological_order(self):
        session_id = self.start_session("online")
        session = TeachingSession.objects.get(id=session_id)

        LiveComment.objects.bulk_create(
            [
                LiveComment(
                    session=session,
                    author=self.student,
                    kind=LiveComment.Kind.COMMENT,
                    body=f"Message {index:03d}",
                )
                for index in range(305)
            ]
        )

        response = self.client.get(
            f"/api/teaching-sessions/{session_id}/comments/"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 300)
        self.assertEqual(response.data[0]["body"], "Message 005")
        self.assertEqual(response.data[-1]["body"], "Message 304")

