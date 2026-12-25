"""Pure configuration tests; no Django import, environment or services."""
import json
import unittest

from backend.operations.keop_deployment_config import (
    LOCAL_STORAGE, REDIS_BACKEND, S3_BACKEND, SMTP_BACKEND, RESEND_BACKEND,
    https_origin, pilot_configuration, redis_location,
)


def example():
    return {
        "debug": False, "secret": "synthetic-secret-" * 4,
        "pin_pepper": "different-synthetic-pepper-" * 2,
        "allowed_hosts": ["api.example.test"], "ssl_redirect": True,
        "session_cookie_secure": True, "csrf_cookie_secure": True,
        "session_cookie_httponly": True, "hsts_seconds": 3600,
        "frontend_origin": "https://app.example.test",
        "csrf_origins": ["https://app.example.test"], "cors_origins": [],
        "database": {"ENGINE": "django.db.backends.postgresql", "HOST": "db.example.test",
                     "NAME": "example", "USER": "example", "PASSWORD": "synthetic-db-password"},
        "access_enabled": True, "lobby_enabled": True,
        "cache": {"BACKEND": REDIS_BACKEND, "LOCATION": "rediss://:synthetic-cache-password@cache.example.test:6380/0"},
        "storage": {"BACKEND": S3_BACKEND, "OPTIONS": {
            "bucket_name": "synthetic-private-bucket", "default_acl": None, "querystring_auth": True,
        }},
        "email": {"backend": SMTP_BACKEND, "host": "smtp.example.test", "user": "example",
                  "password": "synthetic-mail-password", "tls": True, "ssl": False},
    }


class DeploymentConfigurationTests(unittest.TestCase):
    def test_configured_shape_never_approves_release(self):
        report = pilot_configuration(example())
        self.assertEqual(report["configuration_status"], "PASS_CONFIGURATION_ONLY")
        self.assertEqual(report["release_status"], "HOLD")
        self.assertTrue(report["not_verified"])

    def test_debug_insecure_cookies_and_wildcard_refused(self):
        config = example()
        config.update(debug=True, session_cookie_secure=False, allowed_hosts=["*"])
        checks = pilot_configuration(config)["checks"]
        for key in ("debug_disabled", "https_and_secure_cookies", "explicit_allowed_hosts"):
            self.assertEqual(checks[key], "REVIEW")

    def test_secrets_and_database_defaults_refused(self):
        config = example()
        config["pin_pepper"] = config["secret"]
        config["database"]["PASSWORD"] = "kakshya"
        checks = pilot_configuration(config)["checks"]
        self.assertEqual(checks["independent_pin_pepper"], "REVIEW")
        self.assertEqual(checks["postgresql_configured"], "REVIEW")

    def test_local_cache_is_not_shared(self):
        config = example()
        config["cache"] = {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}
        self.assertEqual(pilot_configuration(config)["checks"]["shared_redis_configured"], "REVIEW")

    def test_origin_and_redis_shapes(self):
        for value in ("http://app.example.test", "https://localhost", "https://user@host.test",
                      "https://host.test/path", "https://host.test?x=1", "https://host.test:bad"):
            self.assertFalse(https_origin(value))
        self.assertTrue(https_origin("https://app.example.test"))
        self.assertFalse(redis_location("http://cache.example.test"))
        self.assertFalse(redis_location("redis://cache.example.test:bad"))
        self.assertTrue(redis_location("rediss://cache.example.test:6380/0"))

    def test_local_storage_needs_explicit_root(self):
        config = example()
        config["storage"] = {"BACKEND": LOCAL_STORAGE}
        self.assertEqual(pilot_configuration(config)["checks"]["private_storage_configuration"], "REVIEW")
        config["explicit_media_root"] = True
        self.assertEqual(pilot_configuration(config)["checks"]["private_storage_configuration"], "PASS")

    def test_console_email_and_public_acl_refused(self):
        config = example()
        config["email"]["backend"] = "django.core.mail.backends.console.EmailBackend"
        config["storage"]["OPTIONS"]["default_acl"] = "public-read"
        checks = pilot_configuration(config)["checks"]
        self.assertEqual(checks["email_delivery_configuration"], "REVIEW")
        self.assertEqual(checks["private_storage_configuration"], "REVIEW")

    def test_report_never_echoes_values(self):
        encoded = json.dumps(pilot_configuration(example()))
        for value in ("synthetic", "example.test", "redis://", "rediss://"):
            self.assertNotIn(value, encoded)

    def test_resend_configuration_is_supported_without_exposing_credentials(self):
        config = example()
        config["email"] = {
            "backend": RESEND_BACKEND, "resend_api_key": "re_synthetic-secret-for-test",
            "from_email": "Kakshya <sender@example.test>",
        }
        report = pilot_configuration(config)
        self.assertEqual(report["configuration_status"], "PASS_CONFIGURATION_ONLY")
        self.assertNotIn("re_synthetic", json.dumps(report))
        config["email"]["resend_api_key"] = ""
        self.assertEqual(pilot_configuration(config)["checks"]["email_delivery_configuration"], "REVIEW")

    def test_redis_gate_refuses_connection_option_overrides(self):
        for value in ("redis://cache.example.test?socket_timeout=99",
                      "redis://cache.example.test/abc", "redis://cache.example.test;other"):
            self.assertFalse(redis_location(value))
