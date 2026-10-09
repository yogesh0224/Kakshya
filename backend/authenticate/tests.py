from rest_framework import status
from rest_framework.test import APITestCase

from .models import User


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
        self.assertEqual(response.data["is_staff"], False)
        self.assertEqual(response.data["is_superuser"], False)
        self.assertEqual(response.data["is_active"], True)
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
