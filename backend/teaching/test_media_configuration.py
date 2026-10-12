from unittest.mock import patch
from types import SimpleNamespace

import jwt

from django.test import SimpleTestCase

from .media_service import (
    issue_media_token,
    media_available,
    media_configuration_problem,
    media_http_url,
)


class LiveKitConfigurationDiagnosticsTests(SimpleTestCase):
    def test_missing_settings_names_are_reported_without_values(self):
        with patch.dict("os.environ", {}, clear=True):
            problem = media_configuration_problem()
            self.assertIn("LIVEKIT_URL", problem)
            self.assertIn("LIVEKIT_API_KEY", problem)
            self.assertIn("LIVEKIT_API_SECRET", problem)
            self.assertFalse(media_available())

    def test_invalid_endpoint_fails_configuration_readiness(self):
        credentials = {
            "LIVEKIT_URL": "https://not-a-websocket.example.com",
            "LIVEKIT_API_KEY": "my-private-key",
            "LIVEKIT_API_SECRET": "my-private-secret",
        }
        with patch.dict("os.environ", credentials, clear=True):
            problem = media_configuration_problem()
            self.assertIn("wss://", problem)
            self.assertNotIn("my-private-key", problem)
            self.assertNotIn("my-private-secret", problem)
            self.assertFalse(media_available())

    def test_livekit_cloud_websocket_url_is_locally_ready(self):
        credentials = {
            "LIVEKIT_URL": "wss://example-project.livekit.cloud",
            "LIVEKIT_API_KEY": "key",
            "LIVEKIT_API_SECRET": "secret",
        }
        with patch.dict("os.environ", credentials, clear=True):
            self.assertIsNone(media_configuration_problem())
            self.assertTrue(media_available())
            self.assertEqual(
                media_http_url(), "https://example-project.livekit.cloud"
            )

    def test_locally_valid_credentials_do_not_imply_provider_authentication(self):
        # Credentials can be nonempty but wrong for the specified LiveKit project.
        # Provider authentication is only established by a successful room join.
        with patch.dict("os.environ", {
            "LIVEKIT_URL": "wss://example-project.livekit.cloud",
            "LIVEKIT_API_KEY": "incorrect-key",
            "LIVEKIT_API_SECRET": "incorrect-secret",
        }, clear=True):
            self.assertTrue(media_available())

    def test_malformed_port_is_reported_without_crashing(self):
        with patch.dict("os.environ", {
            "LIVEKIT_URL": "wss://livekit.example.com:invalid",
            "LIVEKIT_API_KEY": "key",
            "LIVEKIT_API_SECRET": "secret",
        }, clear=True):
            self.assertIn("wss://", media_configuration_problem())
            self.assertFalse(media_available())

    def test_join_token_allows_fifteen_minutes_without_broad_permissions(self):
        credentials = {
            "LIVEKIT_URL": "wss://kakshya.livekit.cloud",
            "LIVEKIT_API_KEY": "test-key",
            "LIVEKIT_API_SECRET": "test-secret-for-signature-validation",
        }
        with patch.dict("os.environ", credentials, clear=True):
            room = SimpleNamespace(id="diagnostics")
            user = SimpleNamespace(pk="teacher-1", username="teacher", display_name="Teacher")
            token = issue_media_token(room, user, is_teacher=True, may_speak=True)

            claims = jwt.decode(
                token,
                credentials["LIVEKIT_API_SECRET"],
                algorithms=["HS256"],
                issuer=credentials["LIVEKIT_API_KEY"],
            )
            self.assertEqual(claims["sub"], "user-teacher-1")
            self.assertEqual(claims["video"]["room"], "kakshya-session-diagnostics")
            self.assertTrue(claims["video"]["roomJoin"])
            self.assertEqual(
                set(claims["video"]["canPublishSources"]),
                {"microphone", "screen_share"},
            )
            self.assertGreaterEqual(claims["exp"] - claims["nbf"], 14 * 60)
            self.assertLessEqual(claims["exp"] - claims["nbf"], 16 * 60)
