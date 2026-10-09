from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import TeachingAccessRequest, TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from teaching.models import TeachingSession


class AdminOperationsApiTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username="operator",
            email="operator@example.com",
            display_name="Platform Operator",
            password="Correct-Horse-71!",
            is_staff=True,
        )
        self.teacher = User.objects.create_user(
            username="teacher",
            email="teacher@example.com",
            display_name="Teacher One",
            password="Correct-Horse-71!",
        )
        self.student = User.objects.create_user(
            username="student",
            email="student@example.com",
            display_name="Student One",
            password="Correct-Horse-71!",
        )
        self.classroom = Classroom.objects.create(
            name="Database Systems",
            subject="CS",
            institution="Kakshya College",
            created_by=self.teacher,
        )
        ClassMembership.objects.create(
            classroom=self.classroom,
            user=self.teacher,
            role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        )
        ClassMembership.objects.create(
            classroom=self.classroom,
            user=self.student,
            role=ClassMembership.Role.STUDENT,
            status=ClassMembership.Status.ACTIVE,
        )
        self.session = TeachingSession.objects.create(
            classroom=self.classroom,
            started_by=self.teacher,
            mode=TeachingSession.Mode.HYBRID,
        )

    def test_normal_user_cannot_access_admin_api(self):
        self.client.force_authenticate(self.teacher)
        response = self.client.get("/api/admin/overview/")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_staff_overview_reports_operational_totals(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get("/api/admin/overview/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["totals"]["users"], 3)
        self.assertEqual(response.data["totals"]["classrooms"], 1)
        self.assertEqual(response.data["totals"]["active_studentships"], 1)
        self.assertEqual(response.data["totals"]["active_sessions"], 1)
        self.assertEqual(response.data["active_sessions"][0]["classroom_name"], "Database Systems")

    def test_staff_can_enable_teaching_and_deactivate_regular_account(self):
        self.client.force_authenticate(self.admin)

        enable = self.client.patch(
            f"/api/admin/users/{self.teacher.id}/",
            {"teaching_enabled": True},
            format="json",
        )
        self.assertEqual(enable.status_code, status.HTTP_200_OK)
        self.assertTrue(enable.data["teaching_enabled"])
        self.assertTrue(
            TeachingEntitlement.objects.filter(user=self.teacher, enabled=True).exists()
        )

        deactivate = self.client.patch(
            f"/api/admin/users/{self.student.id}/",
            {"is_active": False},
            format="json",
        )
        self.assertEqual(deactivate.status_code, status.HTTP_200_OK)
        self.assertFalse(deactivate.data["is_active"])

    def test_staff_cannot_deactivate_own_account(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(
            f"/api/admin/users/{self.admin.id}/",
            {"is_active": False},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_active)

    def test_class_directory_exposes_oversight_counts(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get("/api/admin/classes/?q=Database")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        item = response.data["results"][0]
        self.assertEqual(item["student_count"], 1)
        self.assertEqual(item["teacher_count"], 1)
        self.assertEqual(item["active_session_count"], 1)

    def test_staff_can_review_teaching_request(self):
        teaching_request = TeachingAccessRequest.objects.create(
            user=self.teacher,
            teaching_context="School / college",
            subjects="Database Systems",
            student_count="45",
        )
        self.client.force_authenticate(self.admin)

        queue = self.client.get("/api/admin/teaching-requests/")
        self.assertEqual(queue.status_code, status.HTTP_200_OK)
        self.assertEqual(queue.data["count"], 1)
        self.assertEqual(queue.data["results"][0]["user"]["email"], self.teacher.email)

        approved = self.client.patch(
            f"/api/admin/teaching-requests/{teaching_request.id}/",
            {"status": "approved"},
            format="json",
        )
        self.assertEqual(approved.status_code, status.HTTP_200_OK)
        self.assertEqual(approved.data["status"], "approved")
        self.assertTrue(
            TeachingEntitlement.objects.filter(user=self.teacher, enabled=True).exists()
        )

        teaching_request.refresh_from_db()
        self.assertEqual(teaching_request.status, TeachingAccessRequest.Status.APPROVED)
        self.assertEqual(teaching_request.resolved_by_id, self.admin.id)

