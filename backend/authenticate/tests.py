from rest_framework import status
from rest_framework.test import APITestCase

from .models import TeachingAccessRequest, User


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

