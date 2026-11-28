"""Authenticated school and personal class responses must not be cached."""
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from authenticate.models import TeachingEntitlement, User
from operations.models import Institution, InstitutionMembership
from .models import Classroom, ClassMembership


class ClassResponsePrivacyTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="response-header-teacher",
            email="response-header-teacher@example.test",
            password="Test-Only-Response-Header-42!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.classroom = Classroom.objects.create(
            name="Private Study Group", created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=self.classroom, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        self.org = Institution.objects.create(
            name="Headers Pilot College", code="PRIVATE-HEADERS-PILOT",
            created_by=self.teacher,
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=self.teacher,
            role=InstitutionMembership.Role.OWNER,
        )
        managed = Classroom.objects.create(
            name="Managed Science",
            organization=self.org,
            created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=managed, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        self.client.force_login(self.teacher)

    def test_personal_class_roster_directory_lookup_and_quota_are_private(self):
        class_id = self.classroom.pk
        paths = (
            "/api/classes/",
            f"/api/classes/{class_id}/",
            f"/api/classes/lookup/?code={self.classroom.class_code}",
            f"/api/classes/{class_id}/memberships/",
            f"/api/classes/{class_id}/announcements/",
            f"/api/classes/{class_id}/join-requests/",
            "/api/classes/join-requests/mine/",
            "/api/library/storage-usage/",
        )
        for path in paths:
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(response["Cache-Control"], "private, no-store")
                self.assertEqual(response["Pragma"], "no-cache")
                self.assertEqual(response["X-Content-Type-Options"], "nosniff")

    def test_institution_listing_and_staff_overview_are_private(self):
        for path in ("/api/institutions/", f"/api/institutions/{self.org.pk}/"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(response["Cache-Control"], "private, no-store")
                self.assertEqual(response["Pragma"], "no-cache")

    def test_denied_class_detail_also_has_no_store(self):
        other = User.objects.create_user(
            username="response-header-outsider",
            email="response-header-outsider@example.test",
            password="Test-Only-Response-Header-42!",
        )
        stranger = APIClient()
        stranger.force_login(other)
        response = stranger.get(f"/api/classes/{self.classroom.pk}/")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response["Cache-Control"], "private, no-store")
