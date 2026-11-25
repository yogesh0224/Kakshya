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
