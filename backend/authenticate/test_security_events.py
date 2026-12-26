"""Behavioral security-event tests: no database or private request data needed."""
from types import SimpleNamespace
from unittest.mock import patch
import json

from django.http import HttpResponse, StreamingHttpResponse
from django.test import RequestFactory, SimpleTestCase, override_settings

from kakshya.security_events import SecurityEventMiddleware

FIELDS = {"schema", "time", "action", "outcome", "method", "status"}


@override_settings(KAKSHYA_SECURITY_LOG_ENABLED=True)
class SecurityEventTests(SimpleTestCase):
    def run_event(self, url, status, route=None, method="post", expired=False):
        request = getattr(RequestFactory(), method)(
            url, data={"secret": "SYNTHETIC_PRIVATE_BODY"},
            HTTP_COOKIE="sessionid=SYNTHETIC_COOKIE",
            HTTP_AUTHORIZATION="Bearer SYNTHETIC_TOKEN",
            REMOTE_ADDR="192.0.2.44",
        )
        request.resolver_match = SimpleNamespace(url_name=route) if route is not None else None
        request.kakshya_account_expired = expired
        original = HttpResponse("SYNTHETIC_PRIVATE_RESPONSE", status=status)
        with self.assertLogs("kakshya.security", level="INFO") as captured:
            response = SecurityEventMiddleware(lambda _: original)(request)
        self.assertIs(response, original)
        records = [json.loads(log.getMessage()) for log in captured.records]
        for record in records:
            self.assertEqual(record.keys(), FIELDS)
        combined = "\n".join(log.getMessage() for log in captured.records)
        self.assertNotIn("SYNTHETIC", combined)
        self.assertNotIn("192.0.2.44", combined)
        return records

    def test_rejected_login_is_classified_without_exposing_request(self):
        event, = self.run_event("/api/auth/login/?email=SYNTHETIC_EMAIL", 400, "auth-login")
        self.assertEqual((event["action"], event["outcome"], event["status"]), ("login", "rejected", 400))

    def test_early_upload_limit_and_independent_claim(self):
        event, = self.run_event("/api/library/assets/", 413)
        self.assertEqual((event["action"], event["outcome"]), ("library_upload", "oversized"))
        event, = self.run_event("/api/classroom-access/independent/claim/", 403)
        self.assertEqual((event["action"], event["outcome"]), ("independent_claim", "denied"))

    def test_unmatched_or_unknown_route_cannot_become_a_log_label(self):
        event, = self.run_event("/api/classes/SYNTHETIC_ID/", 429, "SYNTHETIC_ROUTE", method="get")
        self.assertEqual((event["action"], event["outcome"]), ("classroom", "throttled"))

    def test_session_expiry_and_generic_reset_response(self):
        event, = self.run_event("/api/auth/me/", 401, expired=True, method="get")
        self.assertEqual((event["action"], event["outcome"]), ("account_session", "expired"))
        event, = self.run_event("/api/auth/password-reset/", 200, "auth-password-reset")
        self.assertEqual((event["action"], event["outcome"]), ("reset_request", "response_ok"))

    def test_disabled_and_ordinary_read_do_not_emit(self):
        request = RequestFactory().get("/api/auth/me/")
        original = HttpResponse()
        with patch("kakshya.security_events.emit") as emit:
            self.assertIs(SecurityEventMiddleware(lambda _: original)(request), original)
            emit.assert_not_called()
            with override_settings(KAKSHYA_SECURITY_LOG_ENABLED=False):
                failed = HttpResponse(status=403)
                self.assertIs(SecurityEventMiddleware(lambda _: failed)(request), failed)
                emit.assert_not_called()

    def test_logger_failure_does_not_change_response_or_original_exception(self):
        request = RequestFactory().post("/api/auth/login/")
        original = HttpResponse(status=403)
        with patch("kakshya.security_events.record_response", side_effect=OSError("sink unavailable")):
            self.assertIs(SecurityEventMiddleware(lambda _: original)(request), original)
            def failing(_):
                raise RuntimeError("original application exception")
            with self.assertRaisesRegex(RuntimeError, "original application exception"):
                SecurityEventMiddleware(failing)(request)

    def test_streaming_response_is_not_consumed(self):
        request = RequestFactory().get("/api/resources/example/file/")
        original = StreamingHttpResponse(iter([b"synthetic"]))
        with patch("kakshya.security_events.emit") as emit:
            response = SecurityEventMiddleware(lambda _: original)(request)
            emit.assert_not_called()
        self.assertIs(response, original)
        self.assertEqual(list(response.streaming_content), [b"synthetic"])
