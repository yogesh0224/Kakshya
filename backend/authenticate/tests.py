from django.contrib.auth.tokens import default_token_generator
from django.core import mail
from django.test import override_settings
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework import status
from rest_framework.test import APITestCase

from .models import TeachingEntitlement, User


class AuthApiTests(APITestCase):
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
        self.assertEqual(User.objects.count(), 1)

        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.status_code, status.HTTP_200_OK)
        self.assertEqual(me.data["id"], response.data["id"])

    def test_login_accepts_email_and_returns_teaching_entitlement(self):
        user = User.objects.create_user(
            username="suresh",
            email="suresh@example.com",
            display_name="Suresh Adhikari",
            password="Correct-Horse-71!",
        )
        TeachingEntitlement.objects.create(user=user, enabled=True)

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
        self.assertEqual(response.data["teaching_enabled"], True)

    @override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        FRONTEND_ORIGIN="http://localhost:5173",
    )
    def test_password_reset_request_sends_signed_frontend_link(self):
        User.objects.create_user(
            username="aarav",
            email="aarav@example.com",
            display_name="Aarav Shrestha",
            password="Correct-Horse-71!",
        )

        response = self.client.post(
            "/api/auth/password-reset/",
            {"email": "aarav@example.com"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("http://localhost:5173/auth/reset-password?uid=", mail.outbox[0].body)
        self.assertIn("&token=", mail.outbox[0].body)

    def test_password_reset_confirm_changes_password(self):
        user = User.objects.create_user(
            username="aarav",
            email="aarav@example.com",
            display_name="Aarav Shrestha",
            password="Correct-Horse-71!",
        )
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        token = default_token_generator.make_token(user)

        response = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "uid": uid,
                "token": token,
                "password": "New-Correct-Horse-84!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        user.refresh_from_db()
        self.assertTrue(user.check_password("New-Correct-Horse-84!"))
