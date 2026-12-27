from datetime import datetime, timedelta, timezone as dt_timezone

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from authenticate.models import TeachingAccessRequest, TeachingEntitlement, User
from classrooms.access import active_membership
from classrooms.models import Classroom, ClassMembership
from classroom_access.models import TeacherDailyPin, ClassroomAccessAudit
from teaching.models import TeachingSession, ClassMemory, WhiteboardSheet, TeachingMoment

from .models import AdminAuditEvent, Institution, InstitutionMembership, Subscription, SupportCase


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

        self.assertEqual(response.data["totals"]["pending_institution_requests"], 0)
        self.assertEqual(response.data["totals"]["open_over_day"], 0)
        self.assertEqual(len(response.data["activity"]), 7)
        self.assertEqual(sum(day["accounts"] for day in response.data["activity"]), 3)
        self.assertEqual(sum(day["classes"] for day in response.data["activity"]), 1)

    def test_overview_uses_nepal_midnight_and_distinguishes_old_open_sessions(self):
        from .views import weekly_activity

        self.client.force_authenticate(self.admin)
        TeachingSession.objects.filter(pk=self.session.pk).update(started_at=timezone.now() - timedelta(days=2))
        response = self.client.get("/api/admin/overview/")
        self.assertEqual(response.data["totals"]["open_over_day"], 1)
        self.assertEqual(response.data["active_sessions"][0]["class_code"], self.classroom.class_code)
        midnight = datetime(2025, 1, 1, 18, 15, tzinfo=dt_timezone.utc)
        TeachingSession.objects.filter(pk=self.session.pk).update(started_at=midnight)
        series = weekly_activity(midnight + timedelta(minutes=1))
        self.assertEqual(series[-1]["date"], "2025-01-02")
        self.assertEqual([row["sessions"] for row in series], [0, 0, 0, 0, 0, 0, 1])
        self.assertEqual(weekly_activity(midnight + timedelta(days=7))[0]["sessions"], 0)

    def test_account_directory_pages_and_filters(self):
        url = "/api/admin/users/"
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(self.admin)
        User.objects.filter(pk=self.student.pk).update(is_active=False)
        TeachingEntitlement.objects.update_or_create(user=self.teacher, defaults={"enabled": True})
        first = self.client.get(url, {"limit": 1, "order": "username"}).data
        self.assertEqual(first["counts"], {"all": 3, "active": 2, "inactive": 1, "staff": 1})
        last = self.client.get(url, {"limit": 1, "page": 9, "order": "username"}).data
        self.assertEqual(last["page"], 3)
        self.assertEqual(last["results"][0]["created_class_count"], 1)
        self.assertEqual(last["results"][0]["id"], str(self.teacher.id))
        staff = self.client.get(url, {"status": "staff", "order": "login"}).data
        self.assertEqual([r["id"] for r in staff["results"]], [str(self.admin.id)])
        result = self.client.get(url, {"q": "one", "teaching": "disabled", "status": "inactive"}).data
        self.assertEqual(result["counts"]["all"], 1)
        self.assertEqual(result["results"][0]["id"], str(self.student.id))
        for params in ({"limit": 201}, {"page": 0}, {"order": "unknown"}):
            self.assertEqual(self.client.get(url, params).status_code, 400)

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

    def test_class_directory_filters_and_pages(self):
        url = "/api/admin/classes/"
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(self.admin)
        other = Classroom.objects.create(name="Algebra", created_by=self.teacher,
                                         operational_status=Classroom.OperationalStatus.SUSPENDED)
        first = self.client.get(url, {"limit": 1, "order": "name"}).data
        self.assertEqual(first["counts"], {
            "all": 2, "live": 1, "active": 1, "suspended": 1, "archived": 0,
        })
        self.assertEqual(first["results"][0]["id"], str(other.id))
        last = self.client.get(url, {"limit": 1, "page": 9, "order": "name"}).data
        self.assertEqual(last["page"], 2)
        self.assertEqual(last["results"][0]["id"], str(self.classroom.id))
        live = self.client.get(url, {"status": "live"}).data
        self.assertEqual([row["id"] for row in live["results"]], [str(self.classroom.id)])
        scoped = self.client.get(url, {"q": "Algebra", "status": "active"}).data
        self.assertEqual(scoped["counts"]["all"], 1)
        self.assertEqual(scoped["results"], [])
        for params in ({"limit": 201}, {"page": 0}, {"status": "unknown"}, {"order": "bad"}):
            self.assertEqual(self.client.get(url, params).status_code, 400)

    def test_class_directory_exposes_oversight_counts(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get("/api/admin/classes/?q=Database")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        item = response.data["results"][0]
        self.assertEqual(item["student_count"], 1)
        self.assertEqual(item["teacher_count"], 1)
        self.assertEqual(item["active_session_count"], 1)

    def test_teaching_queue_filters_counts_and_pages(self):
        url = "/api/admin/teaching-requests/"
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(self.admin)
        older = TeachingAccessRequest.objects.create(
            user=self.teacher, teaching_context="School", subjects="Computer science",
            requested_at=timezone.now() - timedelta(days=2),
        )
        newer = TeachingAccessRequest.objects.create(
            user=self.student, teaching_context="Tutor", subjects="Data science",
            status=TeachingAccessRequest.Status.DECLINED,
        )
        params = {"q": "SCIENCE", "status": "all", "order": "oldest", "limit": 1}
        first = self.client.get(url, params).data
        self.assertEqual(first["counts"], {"pending": 1, "approved": 0, "declined": 1, "all": 2})
        self.assertEqual(first["results"][0]["id"], str(older.id))
        second = self.client.get(url, {**params, "page": 2}).data
        self.assertEqual(second["results"][0]["id"], str(newer.id))
        self.assertEqual(self.client.get(url, {"status": "all"}).data["results"][0]["id"], str(newer.id))
        self.assertEqual(self.client.get(url, {"q": "student@example.com"}).data["count"], 0)
        self.assertEqual(self.client.get(url, {"q": "School"}).data["count"], 1)
        self.assertEqual(self.client.get(url, {"page": 99}).data["page"], 1)
        for params in ({"limit": 201}, {"page": "x"}, {"order": "x"}, {"status": "unknown"}):
            self.assertEqual(self.client.get(url, params).status_code, 400)

    def test_declining_request_does_not_grant_access_or_allow_second_decision(self):
        self.client.force_authenticate(self.admin)
        item = TeachingAccessRequest.objects.create(user=self.teacher, subjects="Algebra", teaching_context="School")
        url = f"/api/admin/teaching-requests/{item.id}/"
        self.assertEqual(self.client.patch(url, {"status": "declined"}, format="json").status_code, 200)
        self.assertEqual(self.client.patch(url, {"status": "approved"}, format="json").status_code, 400)
        self.assertFalse(TeachingEntitlement.objects.filter(user=self.teacher, enabled=True).exists())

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

    def test_staff_cannot_approve_teaching_for_inactive_account(self):
        self.teacher.is_active = False
        self.teacher.save(update_fields=["is_active"])
        teaching_request = TeachingAccessRequest.objects.create(
            user=self.teacher,
            teaching_context="School / college",
            subjects="Database Systems",
            student_count="45",
        )
        self.client.force_authenticate(self.admin)

        response = self.client.patch(
            f"/api/admin/teaching-requests/{teaching_request.id}/",
            {"status": "approved"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        teaching_request.refresh_from_db()
        self.assertEqual(teaching_request.status, TeachingAccessRequest.Status.PENDING)
        self.assertFalse(
            TeachingEntitlement.objects.filter(user=self.teacher, enabled=True).exists()
        )
        self.assertFalse(
            AdminAuditEvent.objects.filter(
                action="teaching_request.approved",
                target_id=str(teaching_request.id),
            ).exists()
        )

    def test_support_api_requires_authentication(self):
        response = self.client.get("/api/support/cases/")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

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

    def test_support_queue_filters_counts_and_pages(self):
        url = "/api/admin/support-cases/"
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(self.admin)
        for state in ("open", "in_progress", "resolved"):
            SupportCase.objects.create(
                created_by=self.student, subject=state, message="Class notes", status=state,
                assigned_to=self.admin if state == "in_progress" else self.teacher if state == "resolved" else None,
            )
        params = {"q": "NOTES", "status": "all", "order": "oldest", "limit": 1}
        first = self.client.get(url, params).data
        self.assertEqual(first["counts"], {"open": 1, "in_progress": 1, "resolved": 1, "active": 2, "all": 3})
        self.assertEqual(first["results"][0]["status"], "open")
        self.assertEqual(self.client.get(url, {**params, "page": 3}).data["results"][0]["status"], "resolved")
        self.assertEqual(self.client.get(url, {"status": "active"}).data["count"], 2)
        self.assertEqual(self.client.get(url, {**params, "owner": "mine"}).data["results"][0]["status"], "in_progress")
        self.assertEqual(self.client.get(url, {**params, "owner": "unassigned"}).data["count"], 1)
        self.assertEqual(self.client.get(url, {**params, "q": "unknown"}).data["count"], 0)
        for params in ({"owner": "x"}, {"order": "x"}, {"page": "x"}, {"limit": 201}, {"status": "x"}):
            self.assertEqual(self.client.get(url, params).status_code, 400)

    def test_staff_support_stale_update_cannot_overwrite_resolution(self):
        case = SupportCase.objects.create(created_by=self.student, subject="Help", message="Class notes")
        self.client.force_authenticate(self.admin)
        url = f"/api/admin/support-cases/{case.id}/"
        original = self.client.get("/api/admin/support-cases/").json()["results"][0]["updated_at"]
        result = self.client.patch(url, {
            "expected_updated_at": original, "status": "resolved", "resolution_note": "Access restored",
        }, format="json")
        self.assertEqual(result.status_code, 200)
        stale = self.client.patch(url, {"expected_updated_at": original, "status": "open"}, format="json")
        self.assertEqual(stale.status_code, 409)
        case.refresh_from_db()
        self.assertEqual(case.status, "resolved")
        self.assertEqual(case.resolution_note, "Access restored")
        self.assertEqual(AdminAuditEvent.objects.filter(action="support_case.updated").count(), 1)
        reopened = self.client.patch(url, {
            "expected_updated_at": result.json()["updated_at"], "status": "open",
        }, format="json")
        self.assertEqual(reopened.status_code, 200)
        self.assertEqual(reopened.data["resolution_note"], "Access restored")
        self.assertIsNone(reopened.data["assigned_to"])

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

    def test_audit_filters_pages_and_permissions(self):
        url = "/api/admin/audit/"
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(self.admin)
        for action in ("institution.created", "user.access.updated"):
            AdminAuditEvent.objects.create(actor=self.admin, action=action,
                                           target_type="user", summary="Updated record")
        first = self.client.get(url, {"limit": 1}).data
        last = self.client.get(url, {"limit": 1, "page": 9}).data
        self.assertEqual(first["count"], 2)
        self.assertEqual(last["page"], 2)
        self.assertNotEqual(first["results"][0]["id"], last["results"][0]["id"])
        result = self.client.get(url, {"action": "user.access.updated", "q": "operator"})
        self.assertEqual(result.data["count"], 1)
        self.assertEqual(result.data["actions"], ["institution.created", "user.access.updated"])
        self.assertEqual(result["Cache-Control"], "private, no-store")
        self.assertEqual(self.client.get(url, {"q": "access.updated"}).data["count"], 1)
        self.assertEqual(self.client.get(url, {"q": first["results"][0]["id"]}).data["count"], 1)
        for params in ({"page": 0}, {"period": "bad"}, {"limit": 301}):
            self.assertEqual(self.client.get(url, params).status_code, 400)

    def test_audit_nepal_calendar_day(self):
        from unittest.mock import patch

        self.client.force_authenticate(self.admin)
        midnight = datetime(2026, 12, 26, 18, 15, tzinfo=dt_timezone.utc)
        for stamp in (midnight, midnight - timedelta(seconds=1)):
            event = AdminAuditEvent.objects.create(actor=self.admin, action="institution.created",
                                                   target_type="institution", summary="Created school")
            AdminAuditEvent.objects.filter(pk=event.pk).update(created_at=stamp)
        with patch("operations.views.timezone.now", return_value=midnight + timedelta(minutes=10)):
            self.assertEqual(self.client.get("/api/admin/audit/?period=1").data["count"], 1)
            self.assertEqual(self.client.get("/api/admin/audit/?period=7").data["count"], 2)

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

    def test_staff_can_create_username_only_student_and_reset_password(self):
        self.client.force_authenticate(self.admin)

        created = self.client.post(
            "/api/admin/accounts/",
            {
                "name": "No Email Student",
                "username": "noemail.student",
                "account_mode": "student",
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertTrue(created.data["temporary_password"])
        self.assertEqual(created.data["account"]["username"], "noemail.student")
        self.assertIsNone(created.data["account"]["email"])
        self.assertTrue(created.data["account"]["must_change_password"])

        managed = User.objects.get(id=created.data["account"]["id"])
        self.assertTrue(managed.check_password(created.data["temporary_password"]))
        self.assertFalse(
            TeachingEntitlement.objects.filter(user=managed, enabled=True).exists()
        )

        reset = self.client.post(
            f"/api/admin/accounts/{managed.id}/password/",
            {},
            format="json",
        )
        self.assertEqual(reset.status_code, status.HTTP_200_OK)
        managed.refresh_from_db()
        self.assertTrue(managed.must_change_password)
        self.assertTrue(managed.check_password(reset.data["temporary_password"]))

        actions = list(
            AdminAuditEvent.objects.filter(target_id=str(managed.id))
            .values_list("action", flat=True)
        )
        self.assertIn("user.created", actions)
        self.assertIn("user.password_reset", actions)

    def test_staff_can_create_teacher_attached_to_institution(self):
        self.client.force_authenticate(self.admin)
        institution = Institution.objects.create(
            name="Kakshya College",
            code="KC",
            created_by=self.admin,
        )

        created = self.client.post(
            "/api/admin/accounts/",
            {
                "name": "Institution Teacher",
                "email": "institution.teacher@example.com",
                "account_mode": "teacher",
                "institution_id": str(institution.id),
            },
            format="json",
        )

        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        teacher = User.objects.get(id=created.data["account"]["id"])
        self.assertTrue(TeachingEntitlement.objects.filter(user=teacher, enabled=True).exists())
        self.assertTrue(
            InstitutionMembership.objects.filter(
                institution=institution,
                user=teacher,
                role=InstitutionMembership.Role.TEACHER,
                active=True,
            ).exists()
        )

    def test_institution_subscription_tracks_seats_and_blocks_over_allocation(self):
        self.client.force_authenticate(self.admin)

        institution_response = self.client.post(
            "/api/admin/institutions/",
            {
                "name": "Everest School",
                "code": "EVEREST",
                "contact_email": "admin@everest.example",
            },
            format="json",
        )
        self.assertEqual(institution_response.status_code, status.HTTP_201_CREATED)
        institution_id = institution_response.data["id"]

        subscription = self.client.post(
            "/api/admin/subscriptions/",
            {
                "target_type": "institution",
                "target_id": institution_id,
                "plan": "institution",
                "status": "active",
                "teacher_seats": 1,
            },
            format="json",
        )
        self.assertEqual(subscription.status_code, status.HTTP_201_CREATED)
        self.assertEqual(subscription.data["teacher_seats"], 1)

        first = self.client.post(
            f"/api/admin/institutions/{institution_id}/teachers/",
            {"identifier": self.teacher.email},
            format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_200_OK)

        second_teacher = User.objects.create_user(
            username="teacher-two",
            email="teacher-two@example.com",
            display_name="Teacher Two",
            password="Correct-Horse-71!",
        )
        second = self.client.post(
            f"/api/admin/institutions/{institution_id}/teachers/",
            {"identifier": second_teacher.email},
            format="json",
        )
        self.assertEqual(second.status_code, status.HTTP_409_CONFLICT)

        expanded = self.client.patch(
            f"/api/admin/subscriptions/{subscription.data['id']}/",
            {"teacher_seats": 2},
            format="json",
        )
        self.assertEqual(expanded.status_code, status.HTTP_200_OK)

        second_retry = self.client.post(
            f"/api/admin/institutions/{institution_id}/teachers/",
            {"identifier": second_teacher.email},
            format="json",
        )
        self.assertEqual(second_retry.status_code, status.HTTP_200_OK)

    def test_staff_teacher_actions_cannot_change_existing_leadership_roles(self):
        self.client.force_authenticate(self.admin)
        institution = Institution.objects.create(
            name="Role Protected Academy",
            code="ROLE-PROTECTED",
            created_by=self.admin,
        )
        endpoint = f"/api/admin/institutions/{institution.id}/teachers/"
        owner_member = InstitutionMembership.objects.create(
            institution=institution, user=self.teacher,
            role=InstitutionMembership.Role.OWNER, active=True,
        )
        coordinator_member = InstitutionMembership.objects.create(
            institution=institution, user=self.student,
            role=InstitutionMembership.Role.COORDINATOR, active=True,
        )

        for member in (owner_member, coordinator_member):
            with self.subTest(role=member.role):
                wrong_add = self.client.post(
                    endpoint, {"identifier": member.user.email}, format="json",
                )
                self.assertEqual(wrong_add.status_code, status.HTTP_409_CONFLICT)
                wrong_remove = self.client.delete(
                    endpoint + str(member.id) + "/",
                )
                self.assertEqual(wrong_remove.status_code, status.HTTP_409_CONFLICT)
                member.refresh_from_db()
                self.assertTrue(member.active)
                self.assertEqual(
                    member.role,
                    InstitutionMembership.Role.OWNER if member == owner_member
                    else InstitutionMembership.Role.COORDINATOR,
                )
        self.assertFalse(AdminAuditEvent.objects.filter(
            action__in=["institution.teacher_added", "institution.teacher_removed"],
            target_id__in=[str(owner_member.id), str(coordinator_member.id)],
        ).exists())

    def test_staff_teacher_removal_pauses_classroom_assignments_until_reassigned(self):
        self.client.force_authenticate(self.admin)
        institution = Institution.objects.create(
            name="Reassignment Academy",
            code="REASSIGN",
            created_by=self.admin,
        )
        classroom = Classroom.objects.create(
            name="Grade 9 Science", subject="Science",
            institution=institution.name, organization=institution,
            created_by=self.admin,
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        teacher_route = f"/api/admin/institutions/{institution.id}/teachers/"
        assigned = self.client.post(
            teacher_route, {"identifier": self.teacher.email}, format="json",
        )
        self.assertEqual(assigned.status_code, status.HTTP_200_OK)
        member = InstitutionMembership.objects.get(
            institution=institution, user=self.teacher,
        )
        classroom_assignment = ClassMembership.objects.create(
            classroom=classroom, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        )
        self.assertIsNotNone(active_membership(self.teacher, classroom))
        daily_code = TeacherDailyPin.objects.create(
            institution=institution, teacher=self.teacher,
            local_date=timezone.localdate(), pin_verifier="a" * 64,
            issued_by=self.admin,
        )

        removed = self.client.delete(teacher_route + str(member.id) + "/")
        self.assertEqual(removed.status_code, status.HTTP_204_NO_CONTENT)
        member.refresh_from_db()
        classroom_assignment.refresh_from_db()
        self.assertFalse(member.active)
        self.assertEqual(classroom_assignment.status, ClassMembership.Status.PAUSED)
        self.assertIsNone(active_membership(self.teacher, classroom))
        daily_code.refresh_from_db()
        self.assertIsNotNone(daily_code.revoked_at)
        self.assertEqual(daily_code.generation, 2)
        self.assertTrue(ClassroomAccessAudit.objects.filter(
            institution=institution, actor=self.admin,
            action="teacher_daily_pin_revoked_on_access_removal",
            target_id=str(daily_code.pk),
        ).exists())

        # Reattaching the teacher is not permission to rejoin old classes.
        reattached = self.client.post(
            teacher_route, {"identifier": self.teacher.email}, format="json",
        )
        self.assertEqual(reattached.status_code, status.HTTP_200_OK)
        member.refresh_from_db()
        classroom_assignment.refresh_from_db()
        self.assertTrue(member.active)
        self.assertEqual(classroom_assignment.status, ClassMembership.Status.PAUSED)
        self.assertIsNone(active_membership(self.teacher, classroom))

        # Only a new, authorized classroom assignment restores class access.
        InstitutionMembership.objects.create(
            institution=institution, user=self.student,
            role=InstitutionMembership.Role.OWNER, active=True,
        )
        self.client.force_authenticate(self.student)
        reassigned = self.client.post(
            f"/api/institutions/{institution.id}/classes/{classroom.id}/assignments/",
            {"membership_id": str(member.id)}, format="json",
        )
        self.assertEqual(reassigned.status_code, status.HTTP_200_OK, reassigned.data)
        classroom_assignment.refresh_from_db()
        self.assertEqual(classroom_assignment.status, ClassMembership.Status.ACTIVE)
        self.assertIsNotNone(active_membership(self.teacher, classroom))

    def test_staff_account_creation_respects_teacher_seats_after_other_grant(self):
        self.client.force_authenticate(self.admin)
        institution = Institution.objects.create(
            name="One Seat School",
            code="ONE-SEAT",
            created_by=self.admin,
        )
        Subscription.objects.create(
            institution=institution, plan=Subscription.Plan.INSTITUTION,
            status=Subscription.Status.ACTIVE, teacher_seats=1,
            starts_at=timezone.now(),
        )
        endpoint = f"/api/admin/institutions/{institution.id}/teachers/"
        assigned = self.client.post(
            endpoint, {"identifier": self.teacher.email}, format="json",
        )
        self.assertEqual(assigned.status_code, status.HTTP_200_OK)
        denied = self.client.post("/api/admin/accounts/", {
            "name": "Second Managed Teacher",
            "email": "second-managed@school.example",
            "account_mode": "teacher",
            "institution_id": str(institution.id),
        }, format="json")
        self.assertEqual(denied.status_code, status.HTTP_409_CONFLICT)
        self.assertFalse(User.objects.filter(
            email="second-managed@school.example",
        ).exists())
        self.assertEqual(InstitutionMembership.objects.filter(
            institution=institution, role=InstitutionMembership.Role.TEACHER,
            active=True,
        ).count(), 1)

    def test_subscription_seats_cannot_be_lowered_below_active_teacher_count(self):
        self.client.force_authenticate(self.admin)
        institution = Institution.objects.create(
            name="Occupied School",
            code="OCCUPIED",
            created_by=self.admin,
        )
        plan = Subscription.objects.create(
            institution=institution, plan=Subscription.Plan.INSTITUTION,
            status=Subscription.Status.ACTIVE,
            teacher_seats=2, starts_at=timezone.now(),
        )
        second_teacher = User.objects.create_user(
            username="school-second-teacher",
            email="second-school-teacher@example.com",
            password="Correct-Horse-71!",
        )
        for user in (self.teacher, second_teacher):
            InstitutionMembership.objects.create(
                institution=institution, user=user,
                role=InstitutionMembership.Role.TEACHER, active=True,
            )

        denied = self.client.patch(
            f"/api/admin/subscriptions/{plan.id}/",
            {"teacher_seats": 1}, format="json",
        )
        self.assertEqual(denied.status_code, status.HTTP_409_CONFLICT)
        plan.refresh_from_db()
        self.assertEqual(plan.teacher_seats, 2)
        self.assertEqual(InstitutionMembership.objects.filter(
            institution=institution, role=InstitutionMembership.Role.TEACHER,
            active=True,
        ).count(), 2)

        # The same seat invariant must apply to create and activation,
        # not just explicit edits of an existing seat count.
        denied_create = self.client.post("/api/admin/subscriptions/", {
            "target_type": "institution", "target_id": str(institution.pk),
            "plan": "institution", "status": "active", "teacher_seats": 1,
        }, format="json")
        self.assertEqual(denied_create.status_code, 409)
        old = Subscription.objects.create(institution=institution, plan=Subscription.Plan.INSTITUTION,
            status=Subscription.Status.PAUSED, teacher_seats=1, starts_at=timezone.now())
        denied_activation = self.client.patch(f"/api/admin/subscriptions/{old.pk}/",
            {"status": "active"}, format="json")
        self.assertEqual(denied_activation.status_code, 409)
        old.refresh_from_db()
        self.assertEqual(old.status, Subscription.Status.PAUSED)
        for invalid in (True, 1.5, 2**40):
            denied_value = self.client.patch(f"/api/admin/subscriptions/{plan.pk}/",
                {"teacher_seats": invalid}, format="json")
            self.assertEqual(denied_value.status_code, 400)

    def test_class_suspension_ends_live_session_and_locks_teacher_changes(self):
        # Exercise the classroom moderation guard, not the entitlement guard.
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        sheet = WhiteboardSheet.objects.create(session=self.session, name="Saved ink", position=1)
        ink = [{"id": "stroke", "points": [{"x": 10, "y": 20}]}]
        TeachingMoment.objects.create(session=self.session, kind=TeachingMoment.Kind.WHITEBOARD,
                                      whiteboard=sheet, sequence=1, strokes_snapshot=ink)
        self.client.force_authenticate(self.admin)

        moderated = self.client.patch(
            f"/api/admin/classes/{self.classroom.id}/moderation/",
            {
                "operational_status": "suspended",
                "reason": "Safety review while support investigates the class.",
            },
            format="json",
        )
        self.assertEqual(moderated.status_code, status.HTTP_200_OK)
        self.assertEqual(moderated.data["operational_status"], "suspended")

        self.session.refresh_from_db()
        self.assertEqual(self.session.status, TeachingSession.Status.ENDED)
        self.assertIsNotNone(self.session.ended_at)

        memory = ClassMemory.objects.get(session=self.session)
        self.assertEqual(memory.snapshot["trace"][0]["strokes_snapshot"], ink)
        self.assertEqual(memory.committed_by_id, self.teacher.pk)
        teacher_client = self.client_class()
        teacher_client.force_login(self.teacher)
        blocked = teacher_client.post(
            f"/api/classes/{self.classroom.id}/memberships/",
            {"email": "newstudent@example.com", "role": "student"},
            format="json",
        )
        self.assertEqual(blocked.status_code, status.HTTP_409_CONFLICT)

        audit = AdminAuditEvent.objects.get(
            action="classroom.moderated",
            target_id=str(self.classroom.id),
        )
        self.assertEqual(audit.metadata["to"], "suspended")
        self.assertEqual(audit.metadata["terminated_live_sessions"], 1)

    def test_archived_class_is_hidden_from_normal_class_list(self):
        self.classroom.operational_status = Classroom.OperationalStatus.ARCHIVED
        self.classroom.save(update_fields=["operational_status"])

        teacher_client = self.client_class()
        teacher_client.force_login(self.teacher)
        response = teacher_client.get("/api/classes/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

