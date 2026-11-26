"""The managed board and personal teaching APIs have separate trust boundaries.

Run only with Django's isolated test database; never on production data.
"""
from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import TeachingEntitlement, User
from classrooms.models import ClassMembership, Classroom
from operations.models import Institution, InstitutionMembership
from teaching.models import TeachingSession


class InstitutionalPersonalSessionBoundaryTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="teaching-boundary-teacher",
            password="Test-Only-Not-Real-Password-42!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.organization = Institution.objects.create(
            name="Teaching Boundary Academy",
            code="INSTITUTION-SESSION-BOUNDARY",
            created_by=self.teacher,
        )
        InstitutionMembership.objects.create(
            institution=self.organization, user=self.teacher, active=True,
            role=InstitutionMembership.Role.OWNER,
        )
        self.client.force_login(self.teacher)

    def make_class(self, *, managed):
        classroom = Classroom.objects.create(
            name="Chemistry " + ("Managed" if managed else "Personal"),
            subject="Chemistry",
            institution=self.organization.name,  # Same label in both cases.
            organization=self.organization if managed else None,
            created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=classroom, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        return classroom

    def start(self, classroom):
        return self.client.post(
            f"/api/classes/{classroom.id}/teaching-sessions/",
            {"mode": "classroom"}, format="json",
        )

    def test_managed_class_cannot_open_personal_session(self):
        classroom = self.make_class(managed=True)
        response = self.start(classroom)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertIn("paired room board", response.data["detail"])
        self.assertFalse(TeachingSession.objects.filter(classroom=classroom).exists())

    def test_independent_class_with_same_institution_label_still_teaches(self):
        classroom = self.make_class(managed=False)
        response = self.start(classroom)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(TeachingSession.objects.filter(classroom=classroom).exists())


    def test_personal_stage_cannot_impersonate_a_room_board_turn(self):
        classroom = self.make_class(managed=False)
        started = self.start(classroom)
        self.assertEqual(started.status_code, status.HTTP_201_CREATED)
        session_id = started.data["id"]
        state_url = f"/api/teaching-sessions/{session_id}/state/"

        # The browser may change a teaching stage but cannot create the
        # server-owned marker that blocks personal editing and handoff.
        for forged_value in ({"shift_id": "forged"}, True, False, None):
            with self.subTest(forged_value=forged_value):
                rejected = self.client.patch(state_url, {
                    "expected_revision": 0,
                    "current_stage": {
                        "mode": "whiteboard", "board_turn": forged_value,
                    },
                }, format="json")
                self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("board_turn", str(rejected.data))

        saved = TeachingSession.objects.get(pk=session_id)
        self.assertEqual(saved.current_stage, {})
        self.assertEqual(saved.revision, 0)
        valid = self.client.patch(state_url, {
            "expected_revision": 0,
            "current_stage": {"mode": "whiteboard", "position": 1},
        }, format="json")
        self.assertEqual(valid.status_code, status.HTTP_200_OK)
        self.assertEqual(valid.data["revision"], 1)
        finished = self.client.post(
            f"/api/teaching-sessions/{session_id}/end/",
            {"title": "Completed independent lesson"}, format="json",
        )
        self.assertEqual(finished.status_code, status.HTTP_201_CREATED)
        saved.refresh_from_db()
        self.assertEqual(saved.status, TeachingSession.Status.ENDED)

    def test_managed_board_turn_cannot_be_edited_through_personal_endpoint(self):
        classroom = self.make_class(managed=True)
        # Only a verified board service can create this managed session in
        # practice. Construct a representative active turn here to test that
        # the personal API cannot overwrite the persisted board binding.
        marker = {"shift_id": "verified-shift", "teacher_id": str(self.teacher.id)}
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            current_stage={"mode": "whiteboard", "board_turn": marker},
        )
        changed = self.client.patch(
            f"/api/teaching-sessions/{session.pk}/state/",
            {"current_stage": {"mode": "whiteboard"}, "expected_revision": 0},
            format="json",
        )
        self.assertEqual(changed.status_code, status.HTTP_409_CONFLICT)
        session.refresh_from_db()
        self.assertEqual(session.current_stage["board_turn"], marker)
        self.assertEqual(session.revision, 0)

    def test_managed_session_without_turn_marker_still_rejects_personal_writes(self):
        # Older managed sessions may lack the new room board_turn field.
        # Being the class's teacher is not permission to bypass QR/PIN.
        classroom = self.make_class(managed=True)
        session = TeachingSession.objects.create(
            classroom=classroom, started_by=self.teacher,
            mode=TeachingSession.Mode.CLASSROOM,
            current_stage={"mode": "whiteboard"},
        )
        root = f"/api/teaching-sessions/{session.pk}/"
        for method, suffix, body in (
            ("patch", "state/", {
                "expected_revision": 0, "current_stage": {"mode": "whiteboard"},
            }),
            ("post", "whiteboards/", {"name": "Unapproved board"}),
            ("post", "end/", {"title": "Unapproved Class Memory"}),
        ):
            with self.subTest(endpoint=suffix):
                response = getattr(self.client, method)(
                    root + suffix, body, format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        session.refresh_from_db()
        self.assertEqual(session.revision, 0)
        self.assertEqual(session.status, TeachingSession.Status.ACTIVE)
        self.assertEqual(session.whiteboards.count(), 0)
        self.assertFalse(hasattr(session, "class_memory"))
