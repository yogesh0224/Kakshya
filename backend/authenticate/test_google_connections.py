from datetime import timedelta
from unittest import mock
from urllib.parse import parse_qs, urlsplit

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework.throttling import ScopedRateThrottle

from .google_identity import VerifiedGoogleIdentity, _fence
from .models import EmailVerificationState, GoogleIdentity, GoogleOAuthChallenge, User

ROOT = "/api/auth/google/"
PASSWORD = "Synthetic-test-password-93!"


@override_settings(
    DEBUG=True, FRONTEND_ORIGIN="http://localhost:5173",
    KAKSHYA_GOOGLE_AUTH_ENABLED=True,
    KAKSHYA_GOOGLE_CLIENT_ID="synthetic-test.apps.googleusercontent.com",
    KAKSHYA_GOOGLE_CLIENT_SECRET="synthetic-secret",
    KAKSHYA_GOOGLE_REDIRECT_URI="http://localhost:5173/auth/google/callback",
    REST_FRAMEWORK={
        "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
        "DEFAULT_THROTTLE_RATES": {
            "auth_google_start": "1000/min", "auth_google_callback": "1000/min",
            "auth_change_password": "1000/min",
        },
    },
)
class GoogleConnectionTests(TestCase):
    def setUp(self):
        cache.clear()
        rates = mock.patch.object(ScopedRateThrottle, "THROTTLE_RATES", {
            "auth_google_start": "1000/min", "auth_google_callback": "1000/min",
            "auth_change_password": "1000/min",
        })
        rates.start()
        self.addCleanup(rates.stop)
        self.user = User.objects.create_user(
            username="existing", email="existing@gmail.com", password=PASSWORD, self_service_account=True,
        )
        EmailVerificationState.objects.create(
            user=self.user, verified_at=timezone.now(), verified_email=self.user.email,
        )
        self.client = self.browser()
        self.identity = VerifiedGoogleIdentity("subject-existing", self.user.email, True)

    def browser(self, login=True):
        client = APIClient(enforce_csrf_checks=True)
        if login:
            client.force_login(self.user)
        client.get("/api/auth/csrf/")
        return client

    def post(self, path, data, client=None):
        client = client or self.client
        return client.post(ROOT + path, data, format="json", HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value)

    def start(self):
        result = self.post("link/start/", {})
        self.assertEqual(result.status_code, 200, result.data)
        return parse_qs(urlsplit(result.data["authorization_url"]).query)["state"][0]

    def proof(self, identity=None):
        state = self.start()
        with mock.patch("authenticate.google_connections.exchange_identity", return_value=identity or self.identity):
            response = self.post("link/callback/", {"state": state, "code": "synthetic-code"})
        self.assertEqual(response.status_code, 200, response.data)
        return response.data["confirmation_id"]

    def confirm(self, proof, password=PASSWORD):
        return self.post("link/confirm/", {"confirmation_id": proof, "password": password})

    def binding(self, stale=False):
        return GoogleIdentity.objects.create(
            user=self.user, subject=self.identity.subject, credential_fence="old" if stale else _fence(self.user),
        )

    def test_explicit_link_preserves_user_and_session(self):
        self.assertTrue(self.client.get(ROOT + "connection/").data["can_connect"])
        proof = self.proof()
        self.assertFalse(GoogleIdentity.objects.exists())
        self.assertEqual(self.confirm(proof).status_code, 200)
        self.assertEqual(GoogleIdentity.objects.get().user_id, self.user.pk)
        self.assertEqual(User.objects.count(), 1)
        self.assertTrue(self.client.get(ROOT + "connection/").data["linked"])
        self.assertEqual(self.confirm(proof).status_code, 400)
        self.assertEqual(self.post("link/start/", {}).status_code, 409)

    def test_wrong_password_consumes_proof(self):
        proof = self.proof()
        self.assertEqual(self.confirm(proof, "incorrect").status_code, 400)
        self.assertEqual(self.confirm(proof).status_code, 400)
        self.assertFalse(GoogleIdentity.objects.exists())

    def test_all_writes_require_csrf_and_authentication(self):
        anonymous = self.browser(login=False)
        for path in ("link/start/", "link/callback/", "link/confirm/", "disconnect/"):
            self.assertEqual(self.client.post(ROOT + path, {}, format="json").status_code, 403)
            self.assertEqual(self.post(path, {}, anonymous).status_code, 403)

    @mock.patch("authenticate.google_connections.exchange_identity")
    def test_state_cannot_cross_sessions_or_login_flow(self, exchange):
        state = self.start()
        other = self.browser()
        data = {"state": state, "code": "synthetic-code"}
        self.assertEqual(self.post("link/callback/", data, other).status_code, 400)
        self.assertEqual(self.post("callback/", data).status_code, 409)
        exchange.assert_not_called()

    @mock.patch("authenticate.google_connections.exchange_identity")
    def test_expired_state_never_calls_provider(self, exchange):
        state = self.start()
        GoogleOAuthChallenge.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.post("link/callback/", {"state": state, "code": "x"}).status_code, 400)
        exchange.assert_not_called()

    def test_different_email_rejected(self):
        state = self.start()
        with mock.patch("authenticate.google_connections.exchange_identity",
                        return_value=VerifiedGoogleIdentity("wrong-subject", "other@gmail.com", True)):
            self.assertEqual(self.post("link/callback/", {"state": state, "code": "x"}).status_code, 400)
        self.assertFalse(GoogleIdentity.objects.exists())

    def test_confirmation_cannot_cross_sessions(self):
        proof = self.proof()
        other = self.browser()
        self.assertEqual(self.post("link/confirm/", {"confirmation_id": proof, "password": PASSWORD}, other).status_code, 400)
        self.assertEqual(self.confirm(proof).status_code, 200)

    def test_expired_confirmation_cannot_create_binding(self):
        proof = self.proof()
        GoogleOAuthChallenge.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.confirm(proof).status_code, 400)
        self.assertFalse(GoogleIdentity.objects.exists())

    def test_subject_already_bound_to_another_account(self):
        other = User.objects.create_user(username="another", email="another@gmail.com", password=PASSWORD)
        GoogleIdentity.objects.create(user=other, subject=self.identity.subject, credential_fence=_fence(other))
        self.assertEqual(self.confirm(self.proof()).status_code, 400)
        self.assertEqual(GoogleIdentity.objects.get().user_id, other.pk)

    def test_revocation_between_callback_and_confirmation(self):
        proof = self.proof()
        self.user.rotate_account_credentials()
        self.user.save(update_fields=["account_credential_epoch"])
        self.assertEqual(self.confirm(proof).status_code, 403)
        self.client = self.browser()
        self.assertEqual(self.confirm(proof).status_code, 400)
        self.assertFalse(GoogleIdentity.objects.exists())

    def test_legacy_managed_and_staff_fail_closed(self):
        for changes in ({"self_service_account": False}, {"self_service_account": True, "is_staff": True}):
            User.objects.filter(pk=self.user.pk).update(**changes)
            self.assertFalse(self.client.get(ROOT + "connection/").data["can_connect"])
            self.assertEqual(self.post("link/start/", {}).status_code, 403)

    def test_reconnect_only_same_subject(self):
        self.binding(stale=True)
        self.assertTrue(self.client.get(ROOT + "connection/").data["needs_reconnect"])
        proof = self.proof(VerifiedGoogleIdentity("another-subject", self.user.email, True))
        self.assertEqual(self.confirm(proof).status_code, 400)
        self.assertEqual(GoogleIdentity.objects.get().subject, self.identity.subject)
        self.assertEqual(self.confirm(self.proof()).status_code, 200)
        self.assertFalse(self.client.get(ROOT + "connection/").data["needs_reconnect"])

    def test_disconnect_rejects_wrong_password_then_revokes_other_session(self):
        self.binding()
        other = self.browser()
        self.assertEqual(self.post("disconnect/", {"password": "wrong"}).status_code, 400)
        self.assertEqual(self.post("disconnect/", {"password": PASSWORD}).status_code, 200)
        self.assertFalse(GoogleIdentity.objects.exists())
        self.assertEqual(self.client.get(ROOT + "connection/").status_code, 200)
        self.assertEqual(other.get(ROOT + "connection/").status_code, 403)

    def test_google_only_cannot_disconnect(self):
        self.user.set_unusable_password()
        self.user.save(update_fields=["password"])
        self.client = self.browser()
        self.binding()
        self.assertFalse(self.client.get(ROOT + "connection/").data["can_disconnect"])
        self.assertEqual(self.post("disconnect/", {"password": PASSWORD}).status_code, 400)
        self.assertTrue(GoogleIdentity.objects.exists())

    @override_settings(KAKSHYA_GOOGLE_AUTH_ENABLED=False)
    def test_disabled_signin_still_allows_disconnect(self):
        self.binding()
        self.assertEqual(self.post("link/start/", {}).status_code, 404)
        self.assertEqual(self.post("disconnect/", {"password": PASSWORD}).status_code, 200)
