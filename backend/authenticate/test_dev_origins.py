"""Keep local HTTP development CSRF exceptions out of production settings."""
import json

from django.conf import settings
from django.test import Client, SimpleTestCase, TestCase, override_settings

from authenticate.models import User
from kakshya.settings import with_local_dev_origins


class DevelopmentFrontendOriginsTests(SimpleTestCase):
    def test_debug_supports_both_exact_vite_loopback_origins(self):
        configured = ["http://localhost:5173"]
        actual = with_local_dev_origins(configured, debug=True)
        self.assertEqual(actual, [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ])

    def test_debug_does_not_duplicate_existing_origin(self):
        configured = ["http://127.0.0.1:5173", "http://localhost:5173"]
        self.assertEqual(with_local_dev_origins(configured, debug=True), configured)

    def test_production_never_implicitly_trusts_local_http(self):
        configured = ["https://app.example.edu"]
        self.assertEqual(
            with_local_dev_origins(configured, debug=False), configured
        )
        self.assertNotIn(
            "http://127.0.0.1:5173",
            with_local_dev_origins(configured, debug=False),
        )

    def test_both_configurations_use_debug_guard(self):
        if settings.DEBUG:
            self.assertIn("http://localhost:5173", settings.CSRF_TRUSTED_ORIGINS)
            self.assertIn("http://127.0.0.1:5173", settings.CSRF_TRUSTED_ORIGINS)
            self.assertIn("http://127.0.0.1:5173", settings.CORS_ALLOWED_ORIGINS)


@override_settings(
    SECURE_SSL_REDIRECT=False,
    SESSION_COOKIE_SECURE=False,
    CSRF_COOKIE_SECURE=False,
)
class RegisterCsrfOriginTests(TestCase):
    def setUp(self):
        self.browser = Client(enforce_csrf_checks=True)

    def register(self, origin, email):
        csrf = self.browser.get("/api/auth/csrf/")
        self.assertEqual(csrf.status_code, 200)
        return self.browser.post(
            "/api/auth/register/",
            data=json.dumps({
                "name": "Registration Origin Test",
                "email": email,
                "password": "Correct-Horse-71!",
            }),
            content_type="application/json",
            HTTP_ORIGIN=origin,
            HTTP_X_CSRFTOKEN=csrf.json()["csrfToken"],
        )

    @override_settings(
        CSRF_TRUSTED_ORIGINS=with_local_dev_origins(["http://localhost:5173"], True)
    )
    def test_local_127_origin_can_register_with_valid_csrf_token(self):
        response = self.register("http://127.0.0.1:5173", "loopback@example.test")
        self.assertEqual(response.status_code, 202, response.content[:300])
        self.assertTrue(User.objects.filter(email="loopback@example.test").exists())

    @override_settings(CSRF_TRUSTED_ORIGINS=["https://app.example.edu"])
    def test_untrusted_origin_cannot_register_or_create_account(self):
        response = self.register("http://127.0.0.1:5173", "denied@example.test")
        self.assertEqual(response.status_code, 403)
        self.assertFalse(User.objects.filter(email="denied@example.test").exists())
