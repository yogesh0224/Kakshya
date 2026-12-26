import re
import time
from unittest.mock import patch

from django.core import mail
from django.core.cache import cache
from django.utils import timezone
from django.core.management import call_command
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework.throttling import ScopedRateThrottle

from .models import EmailVerificationState, TeachingAccessRequest, TeachingEntitlement, User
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

    @override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        FRONTEND_ORIGIN="http://localhost:5173",
    )
    def test_register_requires_email_confirmation_and_does_not_login(self):
        response = self.client.post(
            "/api/auth/register/",
            {
                "name": "Aarav Shrestha",
                "email": "aarav@example.com",
                "password": "Correct-Horse-71!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_202_ACCEPTED)
        self.assertEqual(User.objects.count(), 1)
        user = User.objects.get(email="aarav@example.com")
        self.assertEqual(user.display_name, "Aarav Shrestha")
        self.assertFalse(user.is_active)
        self.assertTrue(EmailVerificationState.objects.get(user=user).required_for_activation)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("/auth/verify-email#token=", mail.outbox[0].body)

        me = self.client.get("/api/auth/me/")
        self.assertIn(me.status_code, (401, 403))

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

    def test_login_session_has_bounded_lifetime_and_logout_revokes_it(self):
        user = User.objects.create_user(
            username="session-teacher",
            email="session-teacher@example.com",
            display_name="Session Teacher",
            password="Correct-Horse-71!",
        )
        with override_settings(SESSION_COOKIE_AGE=43200):
            signed_in = self.client.post(
                "/api/auth/login/",
                {"identifier": user.email, "password": "Correct-Horse-71!"},
                format="json",
            )
            self.assertEqual(signed_in.status_code, status.HTTP_200_OK)
            cookie = signed_in.cookies.get("sessionid")
            self.assertIsNotNone(cookie)
            self.assertTrue(cookie["httponly"])
            self.assertLessEqual(int(cookie["max-age"]), 43200)
            self.assertGreater(int(cookie["max-age"]), 0)
            self.assertEqual(
                self.client.get("/api/auth/me/").status_code,
                status.HTTP_200_OK,
            )

            logout_response = self.client.post("/api/auth/logout/", {}, format="json")
            self.assertEqual(logout_response.status_code, status.HTTP_204_NO_CONTENT)
            self.assertIn(
                self.client.get("/api/auth/me/").status_code,
                (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
            )

    def test_session_expiry_is_not_refreshed_by_read_only_requests(self):
        user = User.objects.create_user(
            username="fixed-expiry-teacher",
            email="fixed-expiry@example.com",
            display_name="Fixed Expiry",
            password="Correct-Horse-71!",
        )
        with override_settings(SESSION_COOKIE_AGE=43200, SESSION_SAVE_EVERY_REQUEST=False):
            signed_in = self.client.post(
                "/api/auth/login/",
                {"identifier": user.email, "password": "Correct-Horse-71!"},
                format="json",
            )
            self.assertEqual(signed_in.status_code, status.HTTP_200_OK)
            self.assertNotIn("sessionid", self.client.get("/api/auth/me/").cookies)

    @override_settings(SESSION_COOKIE_AGE=43200)
    def test_expired_account_session_is_revoked_and_fresh_login_succeeds(self):
        user = User.objects.create_user(
            username="expired-session-teacher",
            email="expired-session@example.com",
            display_name="Expired Session Teacher",
            password="Correct-Horse-71!",
        )
        initial = self.client.post(
            "/api/auth/login/",
            {"identifier": user.email, "password": "Correct-Horse-71!"},
            format="json",
        )
        self.assertEqual(initial.status_code, status.HTTP_200_OK)

        session = self.client.session
        session["kakshya_session_started_at"] = int(time.time()) - 43201
        session.save()

        expired = self.client.get("/api/auth/me/")
        self.assertEqual(expired.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(expired.json()["code"], "session_expired")
        self.assertIn(
            self.client.get("/api/auth/me/").status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )

        # Expiry cannot trap users behind a failed CSRF or login request.
        csrf = self.client.get("/api/auth/csrf/")
        self.assertEqual(csrf.status_code, status.HTTP_200_OK)
        again = self.client.post(
            "/api/auth/login/",
            {"identifier": user.email, "password": "Correct-Horse-71!"},
            format="json",
        )
        self.assertEqual(again.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get("/api/auth/me/").status_code, status.HTTP_200_OK)

    @override_settings(SESSION_COOKIE_AGE=43200)
    def test_expired_login_allows_csrf_refresh_on_first_request(self):
        user = User.objects.create_user(
            username="csrf-recovery-teacher",
            email="csrf-recovery@example.com",
            display_name="CSRF Recovery Teacher",
            password="Correct-Horse-71!",
        )
        signed_in = self.client.post(
            "/api/auth/login/",
            {"identifier": user.email, "password": "Correct-Horse-71!"},
            format="json",
        )
        self.assertEqual(signed_in.status_code, status.HTTP_200_OK)
        session = self.client.session
        session["kakshya_session_started_at"] = int(time.time()) - 43201
        session.save()

        # A frontend attempting to sign in again fetches CSRF first. The old
        # session must be revoked without blocking that public endpoint.
        csrf = self.client.get("/api/auth/csrf/")
        self.assertEqual(csrf.status_code, status.HTTP_200_OK)
        self.assertTrue(csrf.json().get("csrfToken"))
        self.assertIn(
            self.client.get("/api/auth/me/").status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )
        fresh = self.client.post(
            "/api/auth/login/",
            {"identifier": user.email, "password": "Correct-Horse-71!"},
            format="json",
        )
        self.assertEqual(fresh.status_code, status.HTTP_200_OK)

    @override_settings(SESSION_COOKIE_AGE=43200)
    def test_existing_login_without_timestamp_gets_bounded_grace_period(self):
        user = User.objects.create_user(
            username="older-session-teacher",
            display_name="Older Session Teacher",
            password="Correct-Horse-71!",
        )
        self.client.force_login(user)
        self.assertNotIn("kakshya_session_started_at", self.client.session)
        self.assertEqual(self.client.get("/api/auth/me/").status_code, status.HTTP_200_OK)
        self.assertGreater(int(self.client.session["kakshya_session_started_at"]), 0)

    def test_repeat_login_rotates_cookie_and_revokes_previous_session(self):
        from django.conf import settings
        from rest_framework.test import APIClient
        user = User.objects.create_user(username="repeat-session", password="Correct-Horse-71!")
        payload = {"identifier": user.username, "password": "Correct-Horse-71!"}
        self.assertEqual(self.client.post("/api/auth/login/", payload, format="json").status_code, 200)
        name = settings.SESSION_COOKIE_NAME
        previous = self.client.cookies[name].value
        self.assertEqual(self.client.post("/api/auth/login/", payload, format="json").status_code, 200)
        self.assertNotEqual(self.client.cookies[name].value, previous)
        stale = APIClient()
        stale.cookies[name] = previous
        self.assertIn(stale.get("/api/auth/me/").status_code, (401, 403))
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 200)

    def test_invalid_existing_session_timestamps_fail_closed(self):
        user = User.objects.create_user(username="invalid-session", password="Correct-Horse-71!")
        for value in (None, False, True, 0, -1, "garbage", str(int(time.time())), 1.5, int(time.time()) + 120):
            with self.subTest(value=value):
                self.client.force_login(user)
                session = self.client.session
                session["kakshya_session_started_at"] = value
                session.save()
                response = self.client.get("/api/auth/me/")
                self.assertEqual(response.status_code, 401)
                self.assertEqual(response.json()["code"], "session_expired")

    def test_login_limits_repeated_requests_from_same_ip(self):
        # Override only this scope to make the throttle deterministic.
        cache.clear()
        try:
            with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"auth_login": "2/min"}):
                for _ in range(2):
                    response = self.client.post(
                        "/api/auth/login/",
                        {"identifier": "unknown@example.com", "password": "incorrect"},
                        format="json",
                    )
                    self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                limited = self.client.post(
                    "/api/auth/login/",
                    {"identifier": "unknown@example.com", "password": "incorrect"},
                    format="json",
                )
                self.assertEqual(limited.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        finally:
            cache.clear()

    def test_login_rejects_oversized_and_non_string_credentials_before_db_lookup(self):
        cases = [
            {"identifier": "a" * 255, "password": "anything"},
            {"identifier": ["teacher"], "password": "anything"},
            {"identifier": "someone@example.com", "password": "p" * 513},
            {"identifier": "someone@example.com", "password": {"nested": True}},
        ]
        for values in cases:
            with self.subTest(values=type(values["identifier"]).__name__):
                with patch("authenticate.views.User.objects.filter") as lookup:
                    response = self.client.post("/api/auth/login/", values, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                lookup.assert_not_called()

    def test_login_identifier_budget_is_network_scoped_and_does_not_lock_out_other_networks(self):
        # Use a unique identifier: don't clear unrelated cache entries.
        identifier = "no-such-user-budget-20261117@example.test"
        for _ in range(12):
            response = self.client.post(
                "/api/auth/login/",
                {"identifier": identifier, "password": "not-a-real-password"},
                format="json",
                REMOTE_ADDR="192.0.2.20",
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        limited = self.client.post(
            "/api/auth/login/",
            {"identifier": identifier, "password": "not-a-real-password"},
            format="json",
            REMOTE_ADDR="192.0.2.20",
        )
        self.assertEqual(limited.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        other_network = self.client.post(
            "/api/auth/login/",
            {"identifier": identifier, "password": "not-a-real-password"},
            format="json",
            REMOTE_ADDR="192.0.2.21",
        )
        self.assertEqual(other_network.status_code, status.HTTP_400_BAD_REQUEST)

    def test_correct_password_still_works_after_other_failures_on_shared_proxy(self):
        identifier = "shared-network-teacher-20261117@example.test"
        user = User.objects.create_user(
            username="shared-network-teacher-20261117",
            email=identifier, password="Correct-Horse-71!",
        )
        for _ in range(13):
            self.client.post(
                "/api/auth/login/",
                {"identifier": identifier, "password": "incorrect"},
                format="json", REMOTE_ADDR="203.0.113.77",
            )
        valid = self.client.post(
            "/api/auth/login/",
            {"identifier": identifier, "password": "Correct-Horse-71!"},
            format="json", REMOTE_ADDR="203.0.113.77",
        )
        self.assertEqual(valid.status_code, status.HTTP_200_OK, valid.data)
        self.assertEqual(valid.data["id"], str(user.pk))

    def test_login_identifier_budget_cannot_be_bypassed_with_casing(self):
        identity = "CaseFoldBudget20261117@example.test"
        for i in range(12):
            response = self.client.post(
                "/api/auth/login/",
                {"identifier": identity.upper() if i % 2 else identity.lower(),
                 "password": "incorrect"},
                format="json", REMOTE_ADDR="198.51.100.21",
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        denied = self.client.post(
            "/api/auth/login/",
            {"identifier": identity, "password": "incorrect"},
            format="json", REMOTE_ADDR="198.51.100.21",
        )
        self.assertEqual(denied.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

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

    def test_managed_password_change_rejects_reusing_current_password(self):
        user = User.objects.create_user(
            username="unchanged-managed-password",
            display_name="Managed Learner",
            password="Temporary-Horse-71!",
            must_change_password=True,
        )
        self.client.force_login(user)
        response = self.client.post(
            "/api/auth/change-password/",
            {
                "current_password": "Temporary-Horse-71!",
                "new_password": "Temporary-Horse-71!",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("different", response.data["detail"])
        user.refresh_from_db()
        self.assertTrue(user.must_change_password)
        self.assertTrue(user.check_password("Temporary-Horse-71!"))
        self.assertEqual(self.client.get("/api/classes/").status_code, 403)

    @override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        FRONTEND_ORIGIN="https://kakshyaa.com",
    )
    def test_password_reset_is_server_backed_and_clears_temporary_password_state(self):
        user = User.objects.create_user(
            username="reset-user",
            email="reset@example.com",
            display_name="Reset User",
            password="Original-Horse-71!",
            must_change_password=True,
        )
        EmailVerificationState.objects.create(user=user, verified_at=timezone.now(), verified_email=user.email)

        requested = self.client.post(
            "/api/auth/password-reset/",
            {"email": user.email},
            format="json",
        )
        self.assertEqual(requested.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)

        match = re.search(
            r"/auth/reset-password#uid=([^&\s]+)&token=([^\s]+)",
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

