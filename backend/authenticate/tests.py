import re

from django.core import mail
from django.core.management import call_command
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework import status
from rest_framework.test import APITestCase

from .models import TeachingAccessRequest, TeachingEntitlement, User
from .views import serialize_user


class AuthApiTests(APITestCase):
    def test_user_serialization_reads_teaching_entitlement_once(self):
        teacher = User.objects.create_user(
            username="startup-teacher",
            email="startup-teacher@example.com",
            display_name="Startup Teacher",
            password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(
            user=teacher, enabled=True, personal_class_creation_allowed=False,
        )

        with CaptureQueriesContext(connection) as queries:
            payload = serialize_user(teacher)

        entitlement_queries = [query for query in queries if "authenticate_teachingentitlement" in query["sql"].lower()]
        self.assertEqual(len(entitlement_queries), 1)
        self.assertTrue(payload["teaching_enabled"])
        self.assertFalse(payload["can_create_personal_class"])

    def test_register_creates_session_and_me_returns_same_account(self):
        response = self.client.post(
            "/api/auth/register/",
            {
                "name": "Aarav Shrestha",
                "email": "aarav@example.com",
                "password": "Correct-Horse-71!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["email"], "aarav@example.com")
        self.assertEqual(response.data["name"], "Aarav Shrestha")
        self.assertEqual(response.data["teaching_enabled"], False)
        self.assertEqual(response.data["is_staff"], False)
        self.assertEqual(response.data["is_superuser"], False)
        self.assertEqual(response.data["is_active"], True)
        self.assertEqual(response.data["must_change_password"], False)
        self.assertEqual(User.objects.count(), 1)

        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.status_code, status.HTTP_200_OK)
        self.assertEqual(me.data["id"], response.data["id"])

    def test_login_accepts_email(self):
        user = User.objects.create_user(
            username="suresh",
            email="suresh@example.com",
            display_name="Suresh Adhikari",
            password="Correct-Horse-71!",
        )

        response = self.client.post(
            "/api/auth/login/",
            {
                "identifier": user.email,
                "password": "Correct-Horse-71!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], str(user.id))
        self.assertEqual(response.data["teaching_enabled"], False)

    def test_teaching_access_request_is_server_backed(self):
        user = User.objects.create_user(
            username="maya",
            email="maya@example.com",
            display_name="Maya Rai",
            password="Correct-Horse-71!",
        )
        self.client.force_authenticate(user)

        response = self.client.post(
            "/api/auth/teaching-access/",
            {
                "teaching_context": "School / college",
                "subjects": "Mathematics, Physics",
                "student_count": "35",
                "phone": "9800000000",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["status"], "requested")
        self.assertEqual(TeachingAccessRequest.objects.count(), 1)

        current = self.client.get("/api/auth/teaching-access/")
        self.assertEqual(current.status_code, status.HTTP_200_OK)
        self.assertEqual(current.data["application"]["subjects"], "Mathematics, Physics")

    def test_revoked_managed_teacher_without_application_shows_paused_not_apply_again(self):
        teacher = User.objects.create_user(
            username="managed-paused-teacher",
            email="paused-teacher@example.test",
            display_name="Managed Teacher",
            password="Correct-Horse-71!",
        )
        entitlement = TeachingEntitlement.objects.create(user=teacher, enabled=True)
        self.client.force_authenticate(teacher)
        active = self.client.get("/api/auth/teaching-access/")
        self.assertEqual(active.status_code, status.HTTP_200_OK)
        self.assertEqual(active.data["status"], "approved")
        self.assertTrue(active.data["teaching_enabled"])

        entitlement.enabled = False
        entitlement.save(update_fields=["enabled"])
        paused = self.client.get("/api/auth/teaching-access/")
        self.assertEqual(paused.status_code, status.HTTP_200_OK)
        self.assertEqual(paused.data["status"], "suspended")
        self.assertFalse(paused.data["teaching_enabled"])
        rejected = self.client.post("/api/auth/teaching-access/", {
            "teaching_context": "School / college", "subjects": "Chemistry"
        }, format="json")
        self.assertEqual(rejected.status_code, status.HTTP_409_CONFLICT)
        self.assertIn("paused", rejected.data["detail"])
        self.assertEqual(TeachingAccessRequest.objects.filter(user=teacher).count(), 0)

    def test_temporary_password_blocks_product_api_until_changed(self):
        user = User.objects.create_user(
            username="managed-student",
            email=None,
            display_name="Managed Student",
            password="Temporary-71!",
            must_change_password=True,
        )
        self.client.force_login(user)

        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.status_code, status.HTTP_200_OK)
        self.assertTrue(me.data["must_change_password"])

        blocked = self.client.get("/api/classes/")
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(blocked.json()["code"], "password_change_required")

        changed = self.client.post(
            "/api/auth/change-password/",
            {
                "current_password": "Temporary-71!",
                "new_password": "Replacement-Horse-82!",
            },
            format="json",
        )
        self.assertEqual(changed.status_code, status.HTTP_200_OK)
        self.assertFalse(changed.data["must_change_password"])

        allowed = self.client.get("/api/classes/")
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)

    def test_signed_in_password_change_requires_current_secret_and_preserves_session(self):
        user = User.objects.create_user(
            username="password-security-user",
            email="security@example.com",
            display_name="Account Security",
            password="Current-Horse-71!",
        )
        self.client.force_login(user)

        incorrect = self.client.post(
            "/api/auth/change-password/",
            {
                "current_password": "incorrect-password",
                "new_password": "New-Horse-82!",
            },
            format="json",
        )
        self.assertEqual(incorrect.status_code, status.HTTP_400_BAD_REQUEST)
        user.refresh_from_db()
        self.assertTrue(user.check_password("Current-Horse-71!"))

        reused = self.client.post(
            "/api/auth/change-password/",
            {
                "current_password": "Current-Horse-71!",
                "new_password": "Current-Horse-71!",
            },
            format="json",
        )
        self.assertEqual(reused.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("different", reused.data["detail"])

        weak = self.client.post(
            "/api/auth/change-password/",
            {
                "current_password": "Current-Horse-71!",
                "new_password": "short",
            },
            format="json",
        )
        self.assertEqual(weak.status_code, status.HTTP_400_BAD_REQUEST)

        success = self.client.post(
            "/api/auth/change-password/",
            {
                "current_password": "Current-Horse-71!",
                "new_password": "Replacement-Horse-82!",
            },
            format="json",
        )
        self.assertEqual(success.status_code, status.HTTP_200_OK)
        self.assertFalse(success.data["must_change_password"])
        user.refresh_from_db()
        self.assertFalse(user.check_password("Current-Horse-71!"))
        self.assertTrue(user.check_password("Replacement-Horse-82!"))
        self.assertEqual(self.client.get("/api/auth/me/").status_code, status.HTTP_200_OK)

    @override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        FRONTEND_ORIGIN="http://localhost:5173",
    )
    def test_password_reset_is_server_backed_and_clears_temporary_password_state(self):
        user = User.objects.create_user(
            username="reset-user",
            email="reset@example.com",
            display_name="Reset User",
            password="Original-Horse-71!",
            must_change_password=True,
        )

        requested = self.client.post(
            "/api/auth/password-reset/",
            {"email": user.email},
            format="json",
        )
        self.assertEqual(requested.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)

        match = re.search(
            r"/auth/reset-password\?uid=([^&\s]+)&token=([^\s]+)",
            mail.outbox[0].body,
        )
        self.assertIsNotNone(match)
        uid, token = match.groups()

        confirmed = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "uid": uid,
                "token": token,
                "password": "Replacement-Horse-82!",
            },
            format="json",
        )
        self.assertEqual(confirmed.status_code, status.HTTP_204_NO_CONTENT)

        user.refresh_from_db()
        self.assertTrue(user.check_password("Replacement-Horse-82!"))
        self.assertFalse(user.must_change_password)

    @override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    )
    def test_password_reset_request_does_not_enumerate_unknown_email(self):
        response = self.client.post(
            "/api/auth/password-reset/",
            {"email": "missing@example.com"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 0)

    def test_seed_demo_restores_development_accounts_and_entitlement(self):
        call_command("seed_demo")

        teacher = User.objects.get(email="suresh@example.com")
        learner = User.objects.get(email="aarav@example.com")

        self.assertTrue(teacher.check_password("Kakshya123!"))
        self.assertTrue(learner.check_password("Kakshya123!"))
        self.assertTrue(
            TeachingEntitlement.objects.filter(user=teacher, enabled=True).exists()
        )
        self.assertFalse(
            TeachingEntitlement.objects.filter(user=learner, enabled=True).exists()
        )

