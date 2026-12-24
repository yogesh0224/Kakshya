"""Integration tests; Django test runner MUST use an isolated disposable DB.

Do not run against the owner's persistent PostgreSQL database.
"""
import re
from urllib.parse import unquote
from unittest.mock import patch

from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from .models import EmailVerificationState, User


def latest_token():
    match = re.search(r"#token=([^\s]+)", mail.outbox[-1].body)
    assert match, "verification email must contain a URL-fragment token"
    return unquote(match.group(1))


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    FRONTEND_ORIGIN="http://localhost:5173",
    KAKSHYA_EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS=0,
    KAKSHYA_EMAIL_VERIFICATION_TTL_SECONDS=1800,
)
class EmailVerificationSecurityTests(APITestCase):
    def setUp(self):
        cache.clear()
        mail.outbox.clear()

    def tearDown(self):
        cache.clear()

    def register(self, email="learner@example.test"):
        return self.client.post(
            "/api/auth/register/",
            {"name": "Local Learner", "email": email, "password": "Correct-Horse-71!"},
            format="json",
        )

    @override_settings(KAKSHYA_EMAIL_BLOCKED_DOMAINS=frozenset({"mailinator.com"}))
    def test_disposable_domain_list_blocks_signup_and_email_reassignment(self):
        for email in ("test@mailinator.com", "test@sub.mailinator.com"):
            with self.subTest(email=email):
                response = self.register(email)
                self.assertEqual(response.status_code, 400)
        self.assertEqual(User.objects.count(), 0)
        self.assertEqual(len(mail.outbox), 0)

        existing = User.objects.create_user(
            username="existing-permanent",
            email="existing@example.test",
            display_name="Existing User",
            password="Strong-Pass-71!",
        )
        signed_in = APIClient()
        signed_in.force_authenticate(user=existing)
        change = signed_in.patch(
            "/api/auth/me/",
            {"email": "move@mailinator.com", "current_password": "Strong-Pass-71!"},
            format="json",
        )
        self.assertEqual(change.status_code, 400)
        existing.refresh_from_db()
        self.assertEqual(existing.email, "existing@example.test")
        self.assertFalse(EmailVerificationState.objects.filter(user=existing).exists())
        self.assertEqual(len(mail.outbox), 0)

        accepted = self.register("schooluser@trusted-education.example")
        self.assertEqual(accepted.status_code, 202)
        self.assertEqual(len(mail.outbox), 1)

    def test_signup_requires_email_proof_and_has_no_session(self):
        response = self.register()
        self.assertEqual(response.status_code, 202)
        self.assertNotIn("id", response.data)
        user = User.objects.get(email="learner@example.test")
        self.assertFalse(user.is_active)
        state = EmailVerificationState.objects.get(user=user)
        self.assertTrue(state.required_for_activation)
        self.assertIsNone(state.verified_at)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [user.email])
        self.assertIn("/auth/verify-email#token=", mail.outbox[0].body)
        self.assertNotIn("token=", response.content.decode())

        unauthorized = self.client.get("/api/auth/me/")
        self.assertIn(unauthorized.status_code, (401, 403))
        denied = self.client.post("/api/auth/login/", {
            "identifier": user.email, "password": "Correct-Horse-71!",
        }, format="json")
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(denied.data["code"], "email_verification_required")
        guessed = self.client.post("/api/auth/login/", {
            "identifier": user.email, "password": "incorrect",
        }, format="json")
        self.assertEqual(guessed.status_code, 400)

        token = latest_token()
        confirmed = self.client.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        )
        self.assertEqual(confirmed.status_code, 200)
        # Return only the email proven by a valid token, so the UI can
        # prefill the sign-in form without granting an authenticated session.
        self.assertEqual(confirmed.data["email"], "learner@example.test")
        replay = self.client.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        )
        self.assertEqual(replay.status_code, 400)
        user.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertIsNotNone(EmailVerificationState.objects.get(user=user).verified_at)
        # Clicking an email link does not automatically authenticate the browser.
        self.assertIn(self.client.get("/api/auth/me/").status_code, (401, 403))
        login = self.client.post("/api/auth/login/", {
            "identifier": user.email, "password": "Correct-Horse-71!",
        }, format="json")
        self.assertEqual(login.status_code, 200)
        self.assertTrue(login.data["email_verified"])

    def test_signup_rejects_bad_email_and_retains_duplicate_privacy(self):
        for bad in ("not-an-email", "", "a" * 255 + "@example.test"):
            result = self.register(bad)
            self.assertEqual(result.status_code, 400)
        self.assertEqual(User.objects.count(), 0)
        original = User.objects.create_user(
            username="existing", email="exists@example.test", password="Strong-Password-71!",
        )
        result = self.register(original.email)
        self.assertEqual(result.status_code, 202)
        self.assertEqual(len(mail.outbox), 0)
        duplicate_resend = self.client.post(
            "/api/auth/verification/resend/", {"email": original.email}, format="json",
        )
        self.assertEqual(duplicate_resend.status_code, 200)
        self.assertEqual(len(mail.outbox), 0)

    def test_duplicate_verified_signup_notifies_only_owner_then_allows_reset(self):
        user = User.objects.create_user(username="owner", email="owner@example.test", password="Original-71!")
        EmailVerificationState.objects.create(user=user, verified_email=user.email, verified_at=timezone.now())
        new = self.register()
        mail.outbox.clear()
        for _ in range(2):
            duplicate = self.register(user.email.upper())
            self.assertEqual((duplicate.status_code, duplicate.data), (new.status_code, new.data))
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [user.email])
        self.assertIn("/auth/forgot-password", mail.outbox[0].body)
        self.assertNotIn("token=", mail.outbox[0].body)
        user.refresh_from_db()
        self.assertTrue(user.check_password("Original-71!"))
        self.client.post("/api/auth/password-reset/", {"email": user.email}, format="json")
        self.assertIn("/auth/reset-password#", mail.outbox[-1].body)

    def test_resend_rotates_link_and_old_token_is_rejected(self):
        self.register()
        old_token = latest_token()
        resent = self.client.post(
            "/api/auth/verification/resend/", {"email": "learner@example.test"}, format="json",
        )
        self.assertEqual(resent.status_code, 200)
        self.assertEqual(len(mail.outbox), 2)
        new_token = latest_token()
        self.assertNotEqual(old_token, new_token)
        self.assertEqual(self.client.post(
            "/api/auth/verification/confirm/", {"token": old_token}, format="json",
        ).status_code, 400)
        self.assertEqual(self.client.post(
            "/api/auth/verification/confirm/", {"token": new_token}, format="json",
        ).status_code, 200)

    def test_expired_and_tampered_tokens_cannot_activate(self):
        self.register()
        token = latest_token()
        self.assertEqual(self.client.post(
            "/api/auth/verification/confirm/", {"token": token + "tampered"}, format="json",
        ).status_code, 400)
        import django.core.signing
        issued = django.core.signing.time.time()
        with patch("django.core.signing.time.time", return_value=issued + 1801):
            expired = self.client.post(
                "/api/auth/verification/confirm/", {"token": token}, format="json",
            )
        self.assertEqual(expired.status_code, 400)
        self.assertFalse(User.objects.get(email="learner@example.test").is_active)

    def test_email_backend_failure_does_not_leave_pending_account(self):
        with override_settings(EMAIL_BACKEND="missing_backend.module.EmailBackend"):
            response = self.register("fails@example.test")
        self.assertEqual(response.status_code, 503)
        self.assertFalse(User.objects.filter(email="fails@example.test").exists())

    def test_legacy_account_login_survives_but_reset_requires_email_proof(self):
        user = User.objects.create_user(
            username="legacy", email="legacy@example.test",
            password="Correct-Horse-71!", is_active=True,
        )
        login = self.client.post("/api/auth/login/", {
            "identifier": user.email, "password": "Correct-Horse-71!",
        }, format="json")
        self.assertEqual(login.status_code, 200)
        self.assertFalse(login.data["email_verified"])
        reset = self.client.post(
            "/api/auth/password-reset/", {"email": user.email}, format="json",
        )
        self.assertEqual(reset.status_code, 200)
        self.assertEqual(len(mail.outbox), 0)

        resend = self.client.post(
            "/api/auth/verification/resend/", {"email": user.email}, format="json",
        )
        self.assertEqual(resend.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        token = latest_token()
        confirm = self.client.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        )
        self.assertEqual(confirm.status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertIsNotNone(EmailVerificationState.objects.get(user=user).verified_at)
        reset2 = self.client.post(
            "/api/auth/password-reset/", {"email": user.email}, format="json",
        )
        self.assertEqual(reset2.status_code, 200)
        self.assertEqual(len(mail.outbox), 2)

    def test_profile_email_change_requires_proof_and_preserves_old_address(self):
        user = User.objects.create_user(
            username="profile", email="old@example.test",
            password="Strong-Pass-71!", is_active=True,
        )
        client = APIClient()
        client.force_authenticate(user=user)
        result = client.patch("/api/auth/me/", {
            "email": "new@example.test", "current_password": "Strong-Pass-71!",
            "name": "Updated profile",
        }, format="json")
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data["email"], "old@example.test")
        self.assertEqual(result.data["pending_email"], "new@example.test")
        user.refresh_from_db()
        self.assertEqual(user.email, "old@example.test")
        self.assertEqual(len(mail.outbox), 1)
        token = latest_token()
        # Unauthenticated recipients cannot approve a change to another account.
        self.assertEqual(self.client.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        ).status_code, 403)
        confirm = client.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        )
        self.assertEqual(confirm.status_code, 200)
        user.refresh_from_db()
        self.assertEqual(user.email, "new@example.test")
        state = EmailVerificationState.objects.get(user=user)
        self.assertEqual(state.pending_email, "")
        self.assertIsNotNone(state.verified_at)
        self.assertEqual(client.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        ).status_code, 400)

    def test_old_proof_does_not_verify_admin_reassigned_email(self):
        user = User.objects.create_user(
            username="admin-change", email="first@example.test",
            password="Strong-Pass-71!", is_active=True,
        )
        EmailVerificationState.objects.create(
            user=user, verified_at=timezone.now(), verified_email="first@example.test",
        )
        user.email = "second@example.test"  # Simulates an out-of-band admin edit.
        user.save(update_fields=["email"])
        client = APIClient()
        client.force_authenticate(user=user)
        profile = client.get("/api/auth/me/")
        self.assertEqual(profile.status_code, 200)
        self.assertFalse(profile.data["email_verified"])
        self.assertEqual(self.client.post(
            "/api/auth/password-reset/", {"email": "second@example.test"}, format="json",
        ).status_code, 200)
        self.assertEqual(len(mail.outbox), 0)

    def test_existing_email_proof_requires_original_account_session(self):
        user = User.objects.create_user(
            username="original", email="original@example.test",
            password="Strong-Pass-71!", is_active=True,
        )
        signed_in = APIClient()
        signed_in.force_authenticate(user=user)
        requested = signed_in.post(
            "/api/auth/verification/resend/", {"email": user.email}, format="json",
        )
        self.assertEqual(requested.status_code, 200)
        token = latest_token()
        self.assertEqual(self.client.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        ).status_code, 403)
        self.assertEqual(signed_in.post(
            "/api/auth/verification/confirm/", {"token": token}, format="json",
        ).status_code, 200)

    def test_reset_confirmation_refuses_unverified_legacy_email(self):
        from django.contrib.auth.tokens import default_token_generator
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode
        user = User.objects.create_user(
            username="unverified-reset", email="unverified@example.test",
            password="Strong-Pass-71!",
        )
        response = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "uid": urlsafe_base64_encode(force_bytes(user.pk)),
                "token": default_token_generator.make_token(user),
                "password": "Replacement-Horse-82!",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        user.refresh_from_db()
        self.assertTrue(user.check_password("Strong-Pass-71!"))

    def test_resend_cooldown_blocks_repeat_delivery(self):
        self.register()
        self.assertEqual(len(mail.outbox), 1)
        with override_settings(KAKSHYA_EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS=120):
            self.assertEqual(self.client.post(
                "/api/auth/verification/resend/",
                {"email": "learner@example.test"}, format="json",
            ).status_code, 200)
        self.assertEqual(len(mail.outbox), 1)

    def test_authenticated_email_target_rotation_is_limited(self):
        user = User.objects.create_user(
            username="change-limited", email="first@example.test",
            display_name="Change Limited", password="Strong-Pass-71!",
        )
        client = APIClient()
        client.force_authenticate(user=user)
        self.assertEqual(client.patch("/api/auth/me/", {
            "email": "second@example.test", "current_password": "Strong-Pass-71!",
        }, format="json").status_code, 200)
        with override_settings(KAKSHYA_EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS=120):
            self.assertEqual(client.patch("/api/auth/me/", {
                "email": "third@example.test", "current_password": "Strong-Pass-71!",
            }, format="json").status_code, 429)
        user.refresh_from_db()
        self.assertEqual(user.email, "first@example.test")
        self.assertEqual(EmailVerificationState.objects.get(user=user).pending_email, "second@example.test")
        self.assertEqual(len(mail.outbox), 1)

    def test_managed_account_without_email_is_not_disabled(self):
        managed = User.objects.create_user(
            username="managed", email=None, must_change_password=True,
            password="Temporary-71!", is_active=True,
        )
        login = self.client.post("/api/auth/login/", {
            "identifier": managed.username, "password": "Temporary-71!",
        }, format="json")
        self.assertEqual(login.status_code, 200)
        self.assertFalse(login.data["email_verified"])
        self.assertTrue(login.data["must_change_password"])
        self.assertFalse(EmailVerificationState.objects.filter(user=managed).exists())

    def test_zero_message_acceptance_rolls_back_signup(self):
        with patch("authenticate.email_verification.send_mail", return_value=0):
            response = self.register("not-sent@example.test")
        self.assertEqual(response.status_code, 503)
        self.assertFalse(User.objects.filter(email="not-sent@example.test").exists())

    def test_zero_message_acceptance_preserves_previous_resend_token(self):
        self.assertEqual(self.register().status_code, 202)
        token = latest_token()
        user = User.objects.get(email="learner@example.test")
        before = EmailVerificationState.objects.get(user=user)
        with patch("authenticate.email_verification.send_mail", return_value=0):
            result = self.client.post("/api/auth/verification/resend/",
                {"email": user.email}, format="json")
        self.assertEqual(result.status_code, 503)
        after = EmailVerificationState.objects.get(user=user)
        self.assertEqual(after.token_nonce, before.token_nonce)
        self.assertEqual(after.last_sent_at, before.last_sent_at)
        self.assertEqual(self.client.post("/api/auth/verification/confirm/",
            {"token": token}, format="json").status_code, 200)
