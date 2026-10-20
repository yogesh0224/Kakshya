from rest_framework.test import APIClient, APITestCase

from .models import User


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
        self.assertEqual(changed.data["email"], "new115@example.com")
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Strong-Pass-115!"))
        self.assertEqual(self.user.email, "new115@example.com")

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

    def test_unauthenticated_cannot_patch_profile(self):
        client = APIClient()
        self.assertIn(client.patch(
            "/api/auth/me/", {"name": "Intruder"}, format="json",
        ).status_code, (401, 403))
