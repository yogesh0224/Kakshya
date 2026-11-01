"""Keep local HTTP development CSRF exceptions out of production settings."""
from django.conf import settings
from django.test import SimpleTestCase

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
