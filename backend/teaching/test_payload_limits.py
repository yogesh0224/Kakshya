"""Privacy headers and space limits for personal in-class teaching writes.

Only run through Django's isolated disposable test database.
"""
from unittest.mock import patch

from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from .models import AnnotationDocument, TeachingSession
from .services import end_teaching_session
from .payload_limits import (
    MAX_PERSONAL_ANNOTATION_BYTES, MAX_PERSONAL_STROKES,
)


class PersonalTeachingSpaceTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="personal-space-teacher",
            password="Test-Only-Personal-Space-123!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.classroom = Classroom.objects.create(
            name="Physics independent", created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=self.classroom, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        self.client.force_login(self.teacher)
        response = self.client.post(
            f"/api/classes/{self.classroom.id}/teaching-sessions/",
            {"mode": "classroom"}, format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.session_id = response.data["id"]
        self.root = f"/api/teaching-sessions/{self.session_id}/"

    def test_stage_size_limit_rejects_oversized_state_without_revision_change(self):
        rejected = self.client.patch(self.root + "state/", {
            "expected_revision": 0,
            "current_stage": {
                "mode": "whiteboard",
                "annotations": [{"ink": "x" * 1_500_001}],
            },
        }, format="json")
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
        session = TeachingSession.objects.get(pk=self.session_id)
        self.assertEqual(session.revision, 0)
        self.assertEqual(session.current_stage, {})
        valid = self.client.patch(self.root + "state/", {
            "expected_revision": 0, "current_stage": {"mode": "whiteboard"},
        }, format="json")
        self.assertEqual(valid.status_code, status.HTTP_200_OK)

    def test_annotation_stroke_count_shape_points_and_bytes_are_bounded(self):
        board = self.client.post(
            self.root + "whiteboards/", {"name": "Ink board"},
            format="json",
        )
        self.assertEqual(board.status_code, status.HTTP_201_CREATED)
        url = self.root + "annotations/"
        cases = [
            [{"points": []}] * (MAX_PERSONAL_STROKES + 1),
            [{"id": "malformed", "points": "not-an-array"}],
            [{"points": [{}] * 5001}],
            [{"points": [], "label": "x" * MAX_PERSONAL_ANNOTATION_BYTES}],
        ]
        for strokes in cases:
            with self.subTest(stroke_count=len(strokes)):
                response = self.client.put(url, {
                    "target_kind": "whiteboard", "whiteboard_id": board.data["id"],
                    "expected_revision": 0, "strokes": strokes,
                }, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(AnnotationDocument.objects.filter(
            session_id=self.session_id,
        ).exists())
        valid = self.client.put(url, {
            "target_kind": "whiteboard", "whiteboard_id": board.data["id"],
            "expected_revision": 0,
            "strokes": [{"id": "stroke", "points": [{"x": 2, "y": 3}]}],
        }, format="json")
        self.assertEqual(valid.status_code, status.HTTP_200_OK)

    def test_legacy_metadata_only_strokes_remain_valid_but_bounded(self):
        board = self.client.post(
            self.root + "whiteboards/", {"name": "Old lesson board"},
            format="json",
        )
        self.assertEqual(board.status_code, status.HTTP_201_CREATED)
        accepted = self.client.put(self.root + "annotations/", {
            "target_kind": "whiteboard",
            "whiteboard_id": board.data["id"],
            "expected_revision": 0,
            "strokes": [{"id": "legacy-stroke-without-points"}],
        }, format="json")
        self.assertEqual(accepted.status_code, status.HTTP_200_OK)
        self.assertEqual(accepted.data["revision"], 1)

        rejected = self.client.put(self.root + "annotations/", {
            "target_kind": "whiteboard",
            "whiteboard_id": board.data["id"],
            "expected_revision": 1,
            "strokes": [{"id": "legacy", "label": "x" * MAX_PERSONAL_ANNOTATION_BYTES}],
        }, format="json")
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
        stored = AnnotationDocument.objects.get(
            session_id=self.session_id,
        )
        self.assertEqual(stored.revision, 1)
        self.assertEqual(stored.strokes, [{"id": "legacy-stroke-without-points"}])

    def test_whiteboard_cap_preserves_idempotent_retries(self):
        with patch("teaching.services.MAX_WHITEBOARDS_PER_SESSION", 1):
            first = self.client.post(
                self.root + "whiteboards/",
                {"name": "Sheet 1", "client_key": "stable-sheet"},
                format="json")
            self.assertEqual(first.status_code, status.HTTP_201_CREATED)
            retry = self.client.post(
                self.root + "whiteboards/",
                {"name": "Sheet 1", "client_key": "stable-sheet"},
                format="json")
            self.assertEqual(retry.status_code, status.HTTP_200_OK)
            denied = self.client.post(
                self.root + "whiteboards/",
                {"name": "Sheet 2", "client_key": "second-sheet"},
                format="json")
            self.assertEqual(denied.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            TeachingSession.objects.get(pk=self.session_id).whiteboards.count(), 1,
        )

    def test_moment_cap_preserves_idempotent_retries(self):
        board = self.client.post(
            self.root + "whiteboards/", {"name": "Trace board"},
            format="json")
        with patch("teaching.services.MAX_MOMENTS_PER_SESSION", 1):
            values = {
                "kind": "whiteboard", "whiteboard_id": board.data["id"],
                "client_key": "first-visit",
            }
            first = self.client.post(
                self.root + "moments/", values, format="json")
            retry = self.client.post(
                self.root + "moments/", values, format="json")
            denied = self.client.post(
                self.root + "moments/",
                {**values, "client_key": "next-visit"},
                format="json")
            self.assertEqual(first.status_code, status.HTTP_201_CREATED)
            self.assertEqual(retry.status_code, status.HTTP_200_OK)
            self.assertEqual(denied.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            TeachingSession.objects.get(pk=self.session_id).moments.count(), 1,
        )

    def test_annotation_target_cap_allows_existing_target_updates(self):
        first = self.client.post(
            self.root + "whiteboards/", {"name": "First"},
            format="json")
        second = self.client.post(
            self.root + "whiteboards/", {"name": "Second"},
            format="json")
        with patch("teaching.services.MAX_ANNOTATION_TARGETS_PER_SESSION", 1):
            first_save = self.client.put(
                self.root + "annotations/", {
                    "target_kind": "whiteboard",
                    "whiteboard_id": first.data["id"],
                    "expected_revision": 0, "strokes": [],
                }, format="json")
            self.assertEqual(first_save.status_code, status.HTTP_200_OK)
            retry = self.client.put(
                self.root + "annotations/", {
                    "target_kind": "whiteboard",
                    "whiteboard_id": first.data["id"],
                    "expected_revision": 1, "strokes": [],
                }, format="json")
            self.assertEqual(retry.status_code, status.HTTP_200_OK)
            denied = self.client.put(
                self.root + "annotations/", {
                    "target_kind": "whiteboard",
                    "whiteboard_id": second.data["id"],
                    "expected_revision": 0, "strokes": [],
                }, format="json")
            self.assertEqual(denied.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(AnnotationDocument.objects.filter(
            session_id=self.session_id,
        ).count(), 1)

    def test_private_teaching_responses_are_never_cacheable(self):
        for path in (
            f"/api/classes/{self.classroom.pk}/teaching-sessions/active/",
            self.root + "state/",
            self.root + "whiteboards/",
            self.root + "moments/",
            self.root + "annotations/",
        ):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(response["Cache-Control"], "private, no-store")
                self.assertEqual(response["Pragma"], "no-cache")
                self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        ended = self.client.post(
            self.root + "end/", {"title": "Private lesson"},
            format="json")
        self.assertEqual(ended.status_code, status.HTTP_201_CREATED)
        self.assertEqual(ended["Cache-Control"], "private, no-store")
        memory = self.client.get(f"/api/memories/{ended.data['id']}/")
        self.assertEqual(memory.status_code, status.HTTP_200_OK)
        self.assertEqual(memory["Cache-Control"], "private, no-store")
        self.assertEqual(memory["Pragma"], "no-cache")
        self.assertEqual(memory["X-Content-Type-Options"], "nosniff")

    def test_personal_finish_rejects_oversized_title_without_ending(self):
        rejected = self.client.post(
            self.root + "end/", {"title": "x" * 256}, format="json",
        )
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            TeachingSession.objects.get(pk=self.session_id).status,
            TeachingSession.Status.ACTIVE,
        )
        finished = self.client.post(
            self.root + "end/", {"title": "Saved science lesson"}, format="json",
        )
        self.assertEqual(finished.status_code, status.HTTP_201_CREATED)
        self.assertEqual(finished.data["title"], "Saved science lesson")

    def test_generated_long_board_title_cannot_overflow_memory_column(self):
        session = TeachingSession.objects.get(pk=self.session_id)
        # Class name + a scheduled subject can exceed 255 characters.
        memory = end_teaching_session(
            session=session, user=self.teacher,
            title=("Long classroom name " * 9) + " · " + ("Long subject " * 15),
        )
        self.assertEqual(len(memory.title), 255)
        self.assertTrue(memory.title.startswith("Long classroom name"))
        session.refresh_from_db()
        self.assertEqual(session.status, TeachingSession.Status.ENDED)

    def test_combined_ink_limit_counts_copies_in_teaching_moments(self):
        board = self.client.post(self.root + "whiteboards/", {"name": "Board"}, format="json").data
        target = {"target_kind": "whiteboard", "whiteboard_id": board["id"]}
        strokes = [{"id": "a", "points": [], "label": "x" * 100}]
        with patch("teaching.ink_budget.MAX_SESSION_INK_BYTES", 320):
            self.assertEqual(self.client.put(self.root + "annotations/", {
                **target, "expected_revision": 0, "strokes": strokes,
            }, format="json").status_code, 200)
            visit = {"kind": "whiteboard", "whiteboard_id": board["id"], "client_key": "first"}
            self.assertEqual(self.client.post(self.root + "moments/", visit, format="json").status_code, 201)
            self.assertEqual(self.client.post(self.root + "moments/", visit, format="json").status_code, 200)
            denied = self.client.post(self.root + "moments/", {**visit, "client_key": "second"}, format="json")
            self.assertEqual(denied.status_code, 400)
            oversize = self.client.put(self.root + "annotations/", {
                **target, "expected_revision": 1, "strokes": [{"id": "b", "points": [], "label": "x" * 200}],
            }, format="json")
            self.assertEqual(oversize.status_code, 400)
        session = TeachingSession.objects.get(pk=self.session_id)
        self.assertEqual(session.moments.count(), 1)
        self.assertEqual(session.annotation_documents.get().revision, 1)
        self.assertEqual(session.annotation_documents.get().strokes, strokes)
        self.assertEqual(self.client.post(self.root + "end/", {}, format="json").status_code, 201)

    def test_bad_whiteboard_stage_identifier_is_rejected(self):
        result = self.client.patch(self.root + "state/", {
            "expected_revision": 0,
            "current_stage": {"mode": "whiteboard", "board": {"id": "not-a-uuid"}},
        }, format="json")
        self.assertEqual(result.status_code, 400)
        self.assertEqual(TeachingSession.objects.get(pk=self.session_id).revision, 0)

    def test_whiteboard_name_cannot_exceed_database_column(self):
        result = self.client.post(self.root + "whiteboards/", {"name": "x" * 121}, format="json")
        self.assertEqual(result.status_code, 400)
        self.assertFalse(TeachingSession.objects.get(pk=self.session_id).whiteboards.exists())

    def test_invalid_page_numbers_reject_without_database_write(self):
        from classrooms.models import Resource
        resource = Resource.objects.create(classroom=self.classroom, uploaded_by=self.teacher,
                                           kind=Resource.Kind.PDF, name="Sample")
        for page in (True, 1.5, 0, 2**40):
            result = self.client.post(self.root + "moments/", {
                "kind": "resource", "resource_id": str(resource.pk), "resource_position": page,
            }, format="json")
            self.assertEqual(result.status_code, 400, result.data)
            result = self.client.put(self.root + "annotations/", {
                "target_kind": "resource", "resource_id": str(resource.pk), "resource_position": page,
                "expected_revision": 0, "strokes": [],
            }, format="json")
            self.assertEqual(result.status_code, 400, result.data)
        session = TeachingSession.objects.get(pk=self.session_id)
        self.assertFalse(session.moments.exists())
        self.assertFalse(session.annotation_documents.exists())
