"""Account abuse, reset privacy and single-use recovery regression tests."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from unittest import skipUnless
from unittest.mock import patch

from django.contrib.auth.tokens import default_token_generator
from django.core import mail
from django.core.cache import cache
from django.db import close_old_connections, connection, connections
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework.test import APIClient, APITestCase
from rest_framework.throttling import ScopedRateThrottle

from .models import EmailVerificationState, User


def verified_user():
    user = User.objects.create_user(
        username="recovery-target", email="recovery-target@example.test",
        password="Original-Horse-76!",
    )
    EmailVerificationState.objects.create(
        user=user, verified_email=user.email, verified_at=timezone.now(),
    )
    return user


def reset_payload(user, password="Replacement-Horse-82!"):
    return {
        "uid": urlsafe_base64_encode(force_bytes(user.pk)),
        "token": default_token_generator.make_token(user),
        "password": password,
    }


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class AuthHardeningTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    def test_password_endpoints_reject_non_object_and_oversized_input(self):
        user = verified_user()
        self.client.force_login(user)
        for endpoint, body in [
            ("login", []),
            ("register", {"name": "Someone", "email": "new@example.test", "password": "x" * 513}),
            ("change-password", []),
            ("change-password", {"current_password": {"nested": True}, "new_password": "Replacement-Horse-82!"}),
            ("change-password", {"current_password": "Original-Horse-76!", "new_password": "x" * 513}),
            ("password-reset/confirm", []),
            ("password-reset/confirm", {**reset_payload(user), "uid": urlsafe_base64_encode(b"not-a-uuid")}),
            ("password-reset/confirm", {**reset_payload(user), "token": "x" * 129}),
            ("password-reset/confirm", {**reset_payload(user), "password": "x" * 513}),
        ]:
            with self.subTest(endpoint=endpoint, body_type=type(body).__name__):
                response = self.client.post(f"/api/auth/{endpoint}/", body, format="json")
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response["Cache-Control"], "private, no-store")
        user.refresh_from_db()
        self.assertTrue(user.check_password("Original-Horse-76!"))

    def test_reset_delivery_budget_is_destination_scoped_across_clients(self):
        user = verified_user()
        first = self.client.post("/api/auth/password-reset/", {"email": user.email}, format="json", REMOTE_ADDR="192.0.2.1")
        repeated = self.client.post("/api/auth/password-reset/", {"email": user.email.upper()}, format="json", REMOTE_ADDR="192.0.2.2")
        unknown = self.client.post("/api/auth/password-reset/", {"email": "unknown@example.test"}, format="json", REMOTE_ADDR="192.0.2.3")
        self.assertEqual((first.status_code, first.data), (repeated.status_code, repeated.data))
        self.assertEqual((unknown.status_code, unknown.data), (first.status_code, first.data))
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("/auth/reset-password#uid=", mail.outbox[0].body)

    def test_delivery_and_cache_errors_do_not_disclose_account_or_tokens(self):
        user = verified_user()
        unknown = self.client.post("/api/auth/password-reset/", {"email": "unknown@example.test"}, format="json")
        with patch("authenticate.views.send_mail", side_effect=RuntimeError("private transport details")):
            with self.assertLogs("authenticate.views", level="WARNING") as logs:
                known = self.client.post("/api/auth/password-reset/", {"email": user.email}, format="json")
            self.assertNotIn("private transport details", str(logs.output))
        self.assertEqual((known.status_code, known.data), (unknown.status_code, unknown.data))
        with patch("authenticate.login_security.cache.add", side_effect=RuntimeError("private cache details")), patch("authenticate.views.send_mail") as send:
            # Isolate the mail reservation directly from DRF's separate cache.
            from .login_security import reserve_reset_delivery
            self.assertFalse(reserve_reset_delivery(user.email))
            send.assert_not_called()

    def test_successful_reset_invalidates_old_token_and_account_session(self):
        user = verified_user()
        signed_in = APIClient()
        signed_in.force_login(user)
        self.assertEqual(signed_in.get("/api/auth/me/").status_code, 200)
        proof = reset_payload(user)
        first = self.client.post("/api/auth/password-reset/confirm/", proof, format="json")
        repeat = self.client.post("/api/auth/password-reset/confirm/", {**proof, "password": "Different-Horse-93!"}, format="json")
        self.assertEqual(first.status_code, 204)
        self.assertEqual(repeat.status_code, 400)
        self.assertIn(signed_in.get("/api/auth/me/").status_code, (401, 403))
        user.refresh_from_db()
        self.assertTrue(user.check_password(proof["password"]))
        self.assertEqual(first["Cache-Control"], "private, no-store")

    def test_reset_token_expires_after_thirty_minutes(self):
        user = verified_user()
        proof = reset_payload(user)
        with patch.object(default_token_generator, "_now",
                          return_value=default_token_generator._now() + timedelta(seconds=1801)):
            response = self.client.post("/api/auth/password-reset/confirm/", proof, format="json")
        self.assertEqual(response.status_code, 400)

    def test_authenticated_password_guessing_is_throttled(self):
        user = verified_user()
        self.client.force_login(user)
        with patch.dict(ScopedRateThrottle.THROTTLE_RATES, {"auth_change_password": "1/min"}):
            data = {"current_password": "wrong", "new_password": "Replacement-Horse-82!"}
            self.assertEqual(self.client.post("/api/auth/change-password/", data, format="json").status_code, 400)
            self.assertEqual(self.client.post("/api/auth/change-password/", data, format="json").status_code, 429)

    def test_auth_sensitive_responses_are_not_cacheable(self):
        for path in ("csrf", "me"):
            response = self.client.get(f"/api/auth/{path}/")
            self.assertEqual(response["Cache-Control"], "private, no-store")
        csrf_client = APIClient(enforce_csrf_checks=True)
        denied = csrf_client.post("/api/auth/login/", {"identifier": "other", "password": "wrong"}, format="json")
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(denied["Cache-Control"], "private, no-store")

    def test_unknown_login_performs_dummy_hash(self):
        with patch.object(User, "set_password", autospec=True) as dummy:
            response = self.client.post("/api/auth/login/", {"identifier": "missing@example.test", "password": "wrong"}, format="json")
        self.assertEqual(response.status_code, 400)
        dummy.assert_called_once()


@skipUnless(connection.vendor == "postgresql", "Row-lock concurrency requires PostgreSQL")
class PasswordResetRaceTests(TransactionTestCase):
    def test_concurrent_recovery_link_consumption_has_only_one_winner(self):
        cache.clear()
        self.addCleanup(cache.clear)
        user = verified_user()
        proof = reset_payload(user)
        barrier = Barrier(2)

        def attempt(password):
            close_old_connections()
            try:
                client = APIClient()
                barrier.wait(timeout=10)
                result = client.post("/api/auth/password-reset/confirm/", {**proof, "password": password}, format="json")
                return result.status_code, password
            finally:
                connections["default"].close()

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt, ("Replacement-Horse-82!", "Another-Horse-93!")))
        self.assertEqual(sorted(status for status, _ in results), [204, 400])
        user.refresh_from_db()
        self.assertTrue(user.check_password(next(password for status, password in results if status == 204)))
