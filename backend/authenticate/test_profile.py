import re
from urllib.parse import unquote

from django.core import mail
from django.test import override_settings

from rest_framework.test import APIClient, APITestCase

from .models import EmailVerificationState, User


class AccountProfileTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="teacher115", email="teacher115@example.com",
            display_name="Original Name", password="Strong-Pass-115!",
        )
        self.other = User.objects.create_user(
            username="other115", email="other115@example.com",
            display_name="Other", password="Strong-Pass-115!",
        )
        self.client.force_authenticate(user=self.user)

    def test_profile_changes_persist_for_separate_session_and_leave_privileges_unchanged(self):
        response = self.client.patch(
            "/api/auth/me/",
            {"name": "  New Teacher  ", "email": "teacher115@example.com",
             "phone": "+977-9800000000", "institution": "School A"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["name"], "New Teacher")
        self.assertEqual(response.data["institution"], "School A")
        self.assertFalse(response.data["is_staff"])
        reader = APIClient()
        reader.force_authenticate(user=User.objects.get(pk=self.user.pk))
        current = reader.get("/api/auth/me/")
        self.assertEqual(current.data["name"], "New Teacher")
        self.assertEqual(current.data["phone"], "+977-9800000000")

    @override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        FRONTEND_ORIGIN="http://localhost:5173",
    )
    def test_email_change_requires_current_password_and_rejects_duplicate(self):
        url = "/api/auth/me/"
        fields = {"email": "NEW115@example.com"}
        self.assertEqual(self.client.patch(url, fields, format="json").status_code, 400)
        self.assertEqual(self.client.patch(
            url, {**fields, "current_password": "wrong"}, format="json",
        ).status_code, 400)
        self.assertEqual(self.client.patch(
            url, {"email": "OTHER115@EXAMPLE.COM", "current_password": "Strong-Pass-115!"},
            format="json",
        ).status_code, 409)
        changed = self.client.patch(
            url, {**fields, "current_password": "Strong-Pass-115!"}, format="json",
        )
        self.assertEqual(changed.status_code, 200)
        self.assertEqual(changed.data["email"], "teacher115@example.com")
        self.assertEqual(changed.data["pending_email"], "new115@example.com")
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Strong-Pass-115!"))
        self.assertEqual(self.user.email, "teacher115@example.com")
        self.assertEqual(len(mail.outbox), 1)
        token = unquote(re.search(r"#token=([^\s]+)", mail.outbox[0].body).group(1))
        confirmed = self.client.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        )
        self.assertEqual(confirmed.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "new115@example.com")
        self.assertIsNotNone(EmailVerificationState.objects.get(user=self.user).verified_at)

    def test_rejects_empty_bad_email_oversized_and_privileged_fields(self):
        for patch in (
            {"name": ""}, {"email": "not-an-email", "current_password": "Strong-Pass-115!"},
            {"phone": "p" * 81}, {"institution": "i" * 181},
            {"is_staff": True}, {"teaching_enabled": True}, {"username": "admin"},
            {"current_password": False, "name": "Invalid"},
        ):
            with self.subTest(patch=str(patch)[:40]):
                response = self.client.patch("/api/auth/me/", patch, format="json")
                self.assertEqual(response.status_code, 400)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_staff)
        self.assertEqual(self.user.username, "teacher115")

    def test_saved_profile_is_readable_after_real_password_login(self):
        changed = self.client.patch(
            "/api/auth/me/",
            {"name": "Renamed Teacher", "phone": "9841234567", "institution": "Test College"},
            format="json",
        )
        self.assertEqual(changed.status_code, 200)

        # Use a separate authenticated cookie session instead of the test-only
        # force_authenticate shortcut used by the other API permission checks.
        browser_two = APIClient()
        self.assertTrue(browser_two.login(
            username="teacher115", password="Strong-Pass-115!",
        ))
        profile = browser_two.get("/api/auth/me/")
        self.assertEqual(profile.status_code, 200)
        self.assertEqual(profile.data["name"], "Renamed Teacher")
        self.assertEqual(profile.data["phone"], "9841234567")
        self.assertEqual(profile.data["institution"], "Test College")
        self.assertEqual(profile.data["email"], "teacher115@example.com")

    @override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        FRONTEND_ORIGIN="http://localhost:5173",
    )
    def test_managed_learner_can_update_ordinary_details_without_elevating_account(self):
        learner = User.objects.create_user(
            username="managed115", display_name="Managed Learner",
            email=None, password="Temporary-115!",
            must_change_password=True,
        )
        client = APIClient()
        self.assertTrue(client.login(username="managed115", password="Temporary-115!"))
        response = client.patch(
            "/api/auth/me/",
            {"name": "Learner Updated", "phone": "+977 9800011155",
             "institution": "Learning Center"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["email"], None)
        self.assertTrue(response.data["must_change_password"])
        self.assertFalse(response.data["teaching_enabled"])
        denied = client.patch(
            "/api/auth/me/", {"must_change_password": False}, format="json",
        )
        self.assertEqual(denied.status_code, 400)
        learner.refresh_from_db()
        self.assertEqual(learner.display_name, "Learner Updated")
        self.assertTrue(learner.must_change_password)
        self.assertFalse(learner.is_staff)

        # A managed learner's new sign-in email is also password-protected.
        self.assertEqual(client.patch(
            "/api/auth/me/", {"email": "learner115@example.com"}, format="json",
        ).status_code, 400)
        updated = client.patch(
            "/api/auth/me/",
            {"email": "learner115@example.com", "current_password": "Temporary-115!"},
            format="json",
        )
        self.assertEqual(updated.status_code, 200)
        self.assertIsNone(updated.data["email"])
        self.assertEqual(updated.data["pending_email"], "learner115@example.com")
        learner.refresh_from_db()
        # Django's create_user normalizes email=None to an empty string.
        # Either storage value means no email, while the API returns null.
        self.assertFalse(learner.email)
        old_token = unquote(re.search(r"#token=([^\s]+)", mail.outbox[-1].body).group(1))
        self.assertEqual(client.post(
            "/api/auth/verification/confirm/", {"token": old_token}, format="json",
        ).status_code, 403)

        # A temporary-password holder cannot carry pending email ownership
        # proof across password rotation. The current browser stays signed in.
        rotated = client.post(
            "/api/auth/change-password/",
            {"current_password": "Temporary-115!", "new_password": "Replacement-Horse-82!"},
            format="json",
        )
        self.assertEqual(rotated.status_code, 200)
        self.assertFalse(rotated.data["must_change_password"])
        self.assertEqual(rotated.data["pending_email"], "")
        self.assertEqual(client.get("/api/auth/me/").status_code, 200)
        self.assertEqual(client.post(
            "/api/auth/verification/confirm/", {"token": old_token}, format="json",
        ).status_code, 400)
        learner.refresh_from_db()
        self.assertFalse(learner.email)

        # Resubmit with the new password and verify fresh ownership proof.
        self.assertEqual(client.patch(
            "/api/auth/me/",
            {"email": "learner115@example.com", "current_password": "Temporary-115!"},
            format="json",
        ).status_code, 400)
        requested = client.patch(
            "/api/auth/me/",
            {"email": "learner115@example.com", "current_password": "Replacement-Horse-82!"},
            format="json",
        )
        self.assertEqual(requested.status_code, 200)
        self.assertEqual(requested.data["pending_email"], "learner115@example.com")
        token = unquote(re.search(r"#token=([^\s]+)", mail.outbox[-1].body).group(1))
        self.assertNotEqual(token, old_token)
        self.assertEqual(client.post(
            "/api/auth/verification/confirm/", {"token": old_token}, format="json",
        ).status_code, 400)
        self.assertEqual(client.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        ).status_code, 200)
        self.assertEqual(client.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        ).status_code, 400)
        learner.refresh_from_db()
        self.assertEqual(learner.email, "learner115@example.com")
        self.assertFalse(learner.is_staff)
        self.assertFalse(learner.must_change_password)

    def test_unique_email_race_reports_email_error_and_rolls_back(self):
        from unittest.mock import patch
        from django.db import IntegrityError

        with patch("authenticate.views.User.save", side_effect=IntegrityError("duplicate key")):
            response = self.client.patch(
                "/api/auth/me/",
                {"name": "Not Persisted", "email": "race115@example.com",
                 "current_password": "Strong-Pass-115!"},
                format="json",
            )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["field"], "email")
        self.user.refresh_from_db()
        self.assertEqual(self.user.display_name, "Original Name")
        self.assertEqual(self.user.email, "teacher115@example.com")

    def test_unauthenticated_cannot_patch_profile(self):
        client = APIClient()
        self.assertIn(client.patch(
            "/api/auth/me/", {"name": "Intruder"}, format="json",
        ).status_code, (401, 403))
