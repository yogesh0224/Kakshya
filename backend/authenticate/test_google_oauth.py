from datetime import timedelta
import json
import time
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit
from unittest import mock

from django.conf import settings
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .google_identity import VerifiedGoogleIdentity
from .google_oauth import (
    AUTH_URL, CERT_URL, TOKEN_URL, GoogleOAuthDenied, _configuration,
    _pkce, _verified_claims, exchange_identity,
)
from .models import GoogleOAuthChallenge, User


CLIENT = "synthetic-test.apps.googleusercontent.com"
REDIRECT = "http://localhost:5173/auth/google/callback"
CONFIG = (CLIENT, "synthetic-secret", REDIRECT)
START = "/api/auth/google/start/"
CALLBACK = "/api/auth/google/callback/"


@override_settings(
    DEBUG=True, FRONTEND_ORIGIN="http://localhost:5173",
    KAKSHYA_GOOGLE_AUTH_ENABLED=True, KAKSHYA_GOOGLE_CLIENT_ID=CLIENT,
    KAKSHYA_GOOGLE_CLIENT_SECRET=CONFIG[1], KAKSHYA_GOOGLE_REDIRECT_URI=REDIRECT,
    REST_FRAMEWORK={
        "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
        "DEFAULT_THROTTLE_RATES": {"auth_google_start": "1000/min", "auth_google_callback": "1000/min"},
        "NUM_PROXIES": 0,
    },
)
class GoogleOAuthTests(TestCase):
    def setUp(self):
        from django.core.cache import cache
        cache.clear()
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.get("/api/auth/csrf/")
        self.identity = VerifiedGoogleIdentity("google-test-sub", "new@gmail.com", True)

    def post(self, path, data, client=None):
        client = client or self.client
        return client.post(path, data, format="json", HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value)

    def start(self):
        response = self.post(START, {})
        self.assertEqual(response.status_code, 200, response.data)
        url = response.data["authorization_url"]
        self.assertTrue(url.startswith(AUTH_URL + "?"))
        return {k: v[0] for k, v in parse_qs(urlsplit(url).query).items()}

    @override_settings(KAKSHYA_GOOGLE_AUTH_ENABLED=False)
    def test_disabled_by_default_surface(self):
        self.assertEqual(self.client.get("/api/auth/google/status/").data, {"enabled": False})
        self.assertEqual(self.post(START, {}).status_code, 404)
        self.assertEqual(self.post(CALLBACK, {}).status_code, 404)
        self.assertEqual(GoogleOAuthChallenge.objects.count(), 0)

    def test_csrf_required_on_both_posts(self):
        self.assertEqual(self.client.post(START, {}, format="json").status_code, 403)
        self.assertEqual(self.client.post(CALLBACK, {}, format="json").status_code, 403)

    def test_start_only_returns_public_values(self):
        params = self.start()
        session = self.client.session["kakshya_google_challenge"]
        self.assertEqual(params["code_challenge"], _pkce(session["verifier"]))
        self.assertEqual(params["nonce"], session["nonce"])
        self.assertEqual(params["state"], session["state"])
        self.assertEqual(params["code_challenge_method"], "S256")
        self.assertEqual(params["scope"], "openid email")
        self.assertNotIn("client_secret", params)
        self.assertNotIn("code_verifier", params)
        self.assertEqual(GoogleOAuthChallenge.objects.count(), 1)
        self.assertNotEqual(self.start()["state"], params["state"])
        self.assertEqual(GoogleOAuthChallenge.objects.count(), 1)

    @mock.patch("authenticate.google_oauth.exchange_identity")
    def test_genuine_callback_creates_existing_session(self, exchange):
        exchange.return_value = self.identity
        params = self.start()
        old = self.client.session.session_key
        response = self.post(CALLBACK, {"code": "synthetic-code", "state": params["state"]})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(User.objects.get().email, self.identity.email)
        self.assertEqual(self.client.session["_auth_user_id"], response.data["id"])
        self.assertNotEqual(self.client.session.session_key, old)
        self.assertIsInstance(self.client.session["kakshya_session_started_at"], int)
        self.assertEqual(GoogleOAuthChallenge.objects.count(), 0)
        self.assertEqual(exchange.call_count, 1)

    @mock.patch("authenticate.google_oauth.exchange_identity")
    def test_mismatched_and_cross_browser_state(self, exchange):
        params = self.start()
        stranger = APIClient(enforce_csrf_checks=True)
        stranger.get("/api/auth/csrf/")
        self.assertEqual(self.post(CALLBACK, {"code": "code", "state": params["state"]}, stranger).status_code, 400)
        self.assertEqual(self.post(CALLBACK, {"code": "code", "state": "wrong"}).status_code, 400)
        exchange.assert_not_called()
        self.assertEqual(GoogleOAuthChallenge.objects.count(), 1)

    @mock.patch("authenticate.google_oauth.exchange_identity", side_effect=GoogleOAuthDenied())
    def test_consumed_challenge_cannot_replay_even_after_failure(self, exchange):
        params = self.start()
        request = {"code": "code", "state": params["state"]}
        self.assertEqual(self.post(CALLBACK, request).status_code, 400)
        self.assertEqual(self.post(CALLBACK, request).status_code, 400)
        self.assertEqual(exchange.call_count, 1)
        self.assertEqual(GoogleOAuthChallenge.objects.count(), 0)
        self.assertEqual(User.objects.count(), 0)

    @mock.patch("authenticate.google_oauth.exchange_identity")
    def test_expired_challenge_never_contacts_provider(self, exchange):
        params = self.start()
        GoogleOAuthChallenge.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.post(CALLBACK, {"code": "code", "state": params["state"]}).status_code, 400)
        exchange.assert_not_called()

    @mock.patch("authenticate.google_oauth.exchange_identity")
    def test_existing_authenticated_session_cannot_switch(self, exchange):
        params = self.start()
        user = User.objects.create_user(username="current", password="synthetic")
        self.client.force_login(user)
        self.client.get("/api/auth/csrf/")
        self.assertEqual(self.post(START, {}).status_code, 409)
        self.assertEqual(self.post(CALLBACK, {"code": "code", "state": params["state"]}).status_code, 409)
        exchange.assert_not_called()

    @mock.patch("authenticate.google_oauth.exchange_identity")
    def test_existing_email_does_not_login_or_link(self, exchange):
        exchange.return_value = self.identity
        User.objects.create_user(username="existing", email=self.identity.email, password="synthetic")
        params = self.start()
        self.assertEqual(self.post(CALLBACK, {"code": "code", "state": params["state"]}).status_code, 400)
        self.assertNotIn("_auth_user_id", self.client.session)
        self.assertEqual(User.objects.count(), 1)

    @override_settings(DEBUG=False)
    def test_http_redirect_is_development_only(self):
        self.assertIsNone(_configuration())

    @override_settings(KAKSHYA_GOOGLE_REDIRECT_URI="https://other.example/auth/google/callback")
    def test_redirect_must_match_exact_frontend(self):
        self.assertIsNone(_configuration())

    def test_verified_claim_binding(self):
        claims = {"iss": "https://accounts.google.com", "aud": CLIENT, "nonce": "challenge",
                  "exp": int(time.time()) + 60, "iat": int(time.time()),
                  "sub": "subject", "email": self.identity.email, "email_verified": True}
        self.assertEqual(_verified_claims(claims, client=CLIENT, expected_nonce="challenge").subject, "subject")
        for key, value in (("nonce", "other"), ("iss", "other"), ("aud", "other"),
                           ("azp", "other"), ("exp", 0), ("iat", int(time.time()) + 500)):
            with self.subTest(key=key), self.assertRaises(GoogleOAuthDenied):
                _verified_claims(dict(claims, **{key: value}), client=CLIENT, expected_nonce="challenge")

    def test_real_signature_and_nonce_verification(self):
        # No live Google request; use a synthetic RSA cert and signed JWT.
        try:
            from google.auth import crypt, jwt
            from cryptography import x509
            from cryptography.hazmat.primitives import hashes, serialization
            from cryptography.hazmat.primitives.asymmetric import rsa
            from cryptography.x509.oid import NameOID
        except ImportError:
            if getattr(settings, "KAKSHYA_TEST_NO_GOOGLE_LIBRARY", False):
                self.skipTest("Google verifier library not installed in isolated test environment")
            raise
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "synthetic-google")])
        now = timezone.now()
        cert = (x509.CertificateBuilder().subject_name(subject).issuer_name(subject)
                .public_key(key.public_key()).serial_number(1)
                .not_valid_before(now - timedelta(minutes=1)).not_valid_after(now + timedelta(minutes=10))
                .sign(key, hashes.SHA256()).public_bytes(serialization.Encoding.PEM).decode())
        signer = crypt.RSASigner.from_string(key.private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption()), key_id="synthetic")
        claims = {"iss": "https://accounts.google.com", "aud": CLIENT, "nonce": "challenge",
                  "exp": int(time.time()) + 60, "iat": int(time.time()),
                  "sub": "subject", "email": "new@gmail.com", "email_verified": True}
        token = jwt.encode(signer, claims).decode()
        def response(url, **kwargs):
            if url == TOKEN_URL:
                return SimpleNamespace(status=200, data=json.dumps({"id_token": token}).encode(), headers={})
            self.assertEqual(url, CERT_URL)
            return SimpleNamespace(status=200, data=json.dumps({"synthetic": cert}).encode(), headers={})
        with mock.patch("authenticate.google_oauth._https", side_effect=response):
            identity = exchange_identity("test-code", {"verifier": "v", "nonce": "challenge"}, CONFIG)
            self.assertEqual(identity.subject, "subject")
            with self.assertRaises(GoogleOAuthDenied):
                exchange_identity("test-code", {"verifier": "v", "nonce": "wrong"}, CONFIG)
            parts = token.split(".")
            parts[2] = ("A" if parts[2][0] != "A" else "B") + parts[2][1:]
            token = ".".join(parts)
            with self.assertRaises(GoogleOAuthDenied):
                exchange_identity("test-code", {"verifier": "v", "nonce": "challenge"}, CONFIG)
