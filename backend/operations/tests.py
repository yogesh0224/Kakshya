from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import TeachingAccessRequest, TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from teaching.models import TeachingSession

from .models import AdminAuditEvent, SupportCase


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

    def test_user_can_open_support_case_and_only_read_own_cases(self):
        self.client.force_authenticate(self.student)

        created = self.client.post(
            "/api/support/cases/",
            {
                "category": "classroom",
                "subject": "Cannot open class material",
                "message": "The resource page returns an error.",
                "classroom_id": str(self.classroom.id),
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["status"], SupportCase.Status.OPEN)
        self.assertEqual(created.data["classroom"]["id"], str(self.classroom.id))

        SupportCase.objects.create(
            created_by=self.teacher,
            category=SupportCase.Category.TEACHING,
            subject="Teacher-only case",
            message="Private teacher support request.",
        )

        own = self.client.get("/api/support/cases/")
        self.assertEqual(own.status_code, status.HTTP_200_OK)
        self.assertEqual(own.data["count"], 1)
        self.assertEqual(own.data["results"][0]["subject"], "Cannot open class material")

    def test_user_cannot_attach_unrelated_classroom_to_support_case(self):
        outsider = User.objects.create_user(
            username="outsider",
            email="outsider@example.com",
            display_name="Outside User",
            password="Correct-Horse-71!",
        )
        self.client.force_authenticate(outsider)

        response = self.client.post(
            "/api/support/cases/",
            {
                "category": "classroom",
                "subject": "Unrelated class",
                "message": "Trying to attach a class I do not belong to.",
                "classroom_id": str(self.classroom.id),
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(SupportCase.objects.filter(created_by=outsider).count(), 0)

    def test_staff_support_resolution_requires_note_and_writes_audit_event(self):
        support_case = SupportCase.objects.create(
            created_by=self.student,
            classroom=self.classroom,
            category=SupportCase.Category.CLASSROOM,
            subject="Cannot open class material",
            message="The resource page returns an error.",
        )
        self.client.force_authenticate(self.admin)

        missing_note = self.client.patch(
            f"/api/admin/support-cases/{support_case.id}/",
            {"status": "resolved"},
            format="json",
        )
        self.assertEqual(missing_note.status_code, status.HTTP_400_BAD_REQUEST)

        in_progress = self.client.patch(
            f"/api/admin/support-cases/{support_case.id}/",
            {"status": "in_progress"},
            format="json",
        )
        self.assertEqual(in_progress.status_code, status.HTTP_200_OK)
        self.assertEqual(in_progress.data["assigned_to"]["id"], str(self.admin.id))

        resolved = self.client.patch(
            f"/api/admin/support-cases/{support_case.id}/",
            {
                "status": "resolved",
                "resolution_note": "Resource access was restored.",
            },
            format="json",
        )
        self.assertEqual(resolved.status_code, status.HTTP_200_OK)
        self.assertEqual(resolved.data["status"], SupportCase.Status.RESOLVED)
        self.assertEqual(resolved.data["resolution_note"], "Resource access was restored.")

        support_case.refresh_from_db()
        self.assertIsNotNone(support_case.resolved_at)
        self.assertEqual(
            AdminAuditEvent.objects.filter(
                action="support_case.updated",
                target_id=str(support_case.id),
            ).count(),
            2,
        )

    def test_sensitive_admin_access_changes_are_audited(self):
        self.client.force_authenticate(self.admin)

        response = self.client.patch(
            f"/api/admin/users/{self.teacher.id}/",
            {"teaching_enabled": True},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        event = AdminAuditEvent.objects.get(action="user.access.updated")
        self.assertEqual(event.actor_id, self.admin.id)
        self.assertEqual(event.target_id, str(self.teacher.id))
        self.assertEqual(event.metadata["changes"]["teaching_enabled"]["to"], True)

        audit = self.client.get("/api/admin/audit/?q=Teacher")
        self.assertEqual(audit.status_code, status.HTTP_200_OK)
        self.assertEqual(audit.data["count"], 1)
        self.assertEqual(audit.data["results"][0]["actor"]["email"], self.admin.email)

