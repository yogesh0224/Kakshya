"""Privacy and correctness tests for opt-in API request timing telemetry."""

import json
from unittest.mock import patch

from django.conf import settings
from django.http import HttpResponse, StreamingHttpResponse
from django.test import RequestFactory, SimpleTestCase, override_settings

from kakshya.api_timing import ApiTimingMiddleware, route_template
from kakshya.api_timing_summary import MARKER, parse_event, summarize


class ApiTimingMiddlewareTests(SimpleTestCase):
    def setUp(self):
        self.factory = RequestFactory()

    def test_middleware_is_registered_outside_auth_and_csrf(self):
        stack = settings.MIDDLEWARE
        self.assertLess(
            stack.index("kakshya.api_timing.ApiTimingMiddleware"),
            stack.index("django.middleware.csrf.CsrfViewMiddleware"),
        )
        self.assertLess(
            stack.index("kakshya.api_timing.ApiTimingMiddleware"),
            stack.index("authenticate.middleware.RequirePasswordChangeMiddleware"),
        )

    @override_settings(KAKSHYA_API_TIMING_LOG_ENABLED=True)
    def test_logs_route_template_but_never_uuid_query_secret_or_header(self):
        uuid = "12121212-1212-4212-8212-121212121212"
        request = self.factory.get(
            f"/api/classes/{uuid}/?password=TOP-SECRET&token=SECRET-TOKEN",
            HTTP_AUTHORIZATION="Bearer SECRET-BEARER",
        )
        self.assertEqual(route_template(request), "/api/classes/<uuid:class_id>/")
        middleware = ApiTimingMiddleware(lambda _: HttpResponse(status=403))

        with self.assertLogs("kakshya.api_timing", level="INFO") as logs:
            response = middleware(request)

        self.assertEqual(response.status_code, 403)
        entry = logs.output[0]
        self.assertNotIn(uuid, entry)
        self.assertNotIn("TOP-SECRET", entry)
        self.assertNotIn("SECRET-TOKEN", entry)
        self.assertNotIn("SECRET-BEARER", entry)
        event = json.loads(entry.split(MARKER, 1)[1])
        self.assertEqual(event["route"], "/api/classes/<uuid:class_id>/")
        self.assertEqual(event["method"], "GET")
        self.assertEqual(event["status"], 403)
        self.assertGreaterEqual(event["duration_ms"], 0)

    @override_settings(KAKSHYA_API_TIMING_LOG_ENABLED=True)
    def test_unknown_api_route_never_logs_attacker_supplied_path(self):
        request = self.factory.get("/api/private/secret-account-id/?email=secret@example.com")
        with self.assertLogs("kakshya.api_timing", level="INFO") as logs:
            ApiTimingMiddleware(lambda _: HttpResponse(status=404))(request)
        entry = logs.output[0]
        self.assertIn('"<unmatched>"', entry)
        self.assertNotIn("secret-account-id", entry)
        self.assertNotIn("secret@example.com", entry)

    @override_settings(KAKSHYA_API_TIMING_LOG_ENABLED=True)
    def test_exception_is_rethrown_and_counted_as_500_without_exception_body(self):
        request = self.factory.get("/api/auth/me/")
        def failing_response(_):
            raise RuntimeError("sensitive customer detail")

        with self.assertLogs("kakshya.api_timing", level="INFO") as logs:
            with self.assertRaises(RuntimeError):
                ApiTimingMiddleware(failing_response)(request)
        event = json.loads(logs.output[0].split(MARKER, 1)[1])
        self.assertEqual(event["status"], 500)
        self.assertEqual(event["route"], "/api/auth/me/")
        self.assertNotIn("sensitive customer detail", logs.output[0])

    @override_settings(KAKSHYA_API_TIMING_LOG_ENABLED=True, KAKSHYA_API_BENCHMARK_SQL_ENABLED=False)
    def test_logger_failure_never_changes_response_or_original_exception(self):
        request = self.factory.get("/api/auth/me/")
        response = HttpResponse(b"unchanged", status=200)
        with patch("kakshya.api_timing.logger.info", side_effect=OSError("private sink")):
            self.assertIs(ApiTimingMiddleware(lambda _: response)(request), response)
            def fails(_):
                raise RuntimeError("original application error")
            with self.assertRaisesRegex(RuntimeError, "original application error"):
                ApiTimingMiddleware(fails)(request)

    def test_disabled_and_non_api_routes_do_not_log(self):
        with patch("kakshya.api_timing.logger.info") as log:
            with override_settings(KAKSHYA_API_TIMING_LOG_ENABLED=False):
                ApiTimingMiddleware(lambda _: HttpResponse())(
                    self.factory.get("/api/auth/me/")
                )
            with override_settings(KAKSHYA_API_TIMING_LOG_ENABLED=True):
                ApiTimingMiddleware(lambda _: HttpResponse())(
                    self.factory.get("/admin/login/")
                )
            log.assert_not_called()

    @override_settings(KAKSHYA_API_TIMING_LOG_ENABLED=True, KAKSHYA_API_BENCHMARK_SQL_ENABLED=False)
    def test_workload_and_buffered_bytes_without_query_values(self):
        request = self.factory.get(
            "/api/classes/12121212-1212-4212-8212-121212121212/memories/"
            "?view=summary&page=1&limit=1&token=PRIVATE-QUERY",
        )
        with self.assertLogs("kakshya.api_timing", level="INFO") as logs:
            ApiTimingMiddleware(lambda _: HttpResponse(b"private response"))(request)
        event = json.loads(logs.output[0].split(MARKER, 1)[1])
        self.assertEqual(event["workload"], "teacher_summary_one")
        self.assertEqual(event["response_body_bytes"], len(b"private response"))
        self.assertIsNone(event["sql_execute_calls"])
        self.assertNotIn("PRIVATE-QUERY", logs.output[0])
        self.assertNotIn("private response", logs.output[0])

    @override_settings(KAKSHYA_API_TIMING_LOG_ENABLED=True, KAKSHYA_API_BENCHMARK_SQL_ENABLED=False)
    def test_streaming_body_is_not_consumed_for_metrics(self):
        def chunks():
            raise AssertionError("Streaming response must not be consumed")
            yield b"unreachable"
        request = self.factory.get("/api/auth/me/")
        with self.assertLogs("kakshya.api_timing", level="INFO") as logs:
            response = ApiTimingMiddleware(lambda _: StreamingHttpResponse(chunks()))(request)
        self.assertTrue(response.streaming)
        event = json.loads(logs.output[0].split(MARKER, 1)[1])
        self.assertIsNone(event["response_body_bytes"])


    @override_settings(KAKSHYA_API_TIMING_LOG_ENABLED=True, KAKSHYA_API_BENCHMARK_SQL_ENABLED=False)
    def test_media_stream_length_is_declared_without_consuming_body(self):
        def chunks():
            raise AssertionError("Streaming response must not be consumed")
            yield b"unreachable"
        request = self.factory.get("/api/resources/12121212-1212-4212-8212-121212121212/file/")
        response = StreamingHttpResponse(chunks())
        response["Content-Length"] = "123"
        with self.assertLogs("kakshya.api_timing", level="INFO") as logs:
            ApiTimingMiddleware(lambda _: response)(request)
        event = json.loads(logs.output[0].split(MARKER, 1)[1])
        self.assertEqual(event["workload"], "class_original_file")
        self.assertEqual(event["declared_stream_bytes"], 123)
        self.assertIsNone(event["response_body_bytes"])


class ApiTimingSummaryTests(SimpleTestCase):
    def line(self, status, duration, route="/api/auth/me/"):
        return "2026-11-03 INFO " + MARKER + json.dumps({
            "event": "api_request",
            "method": "GET",
            "route": route,
            "status": status,
            "duration_ms": duration,
        })

    def test_nearest_rank_latency_and_server_error_rate(self):
        rows = summarize([
            self.line(200, 10), self.line(200, 20),
            self.line(503, 30), self.line(200, 40),
        ], min_samples=4)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["count"], 4)
        self.assertEqual(rows[0]["p50_ms"], 20)
        self.assertEqual(rows[0]["p95_ms"], 40)
        self.assertEqual(rows[0]["p99_ms"], 40)
        self.assertEqual(rows[0]["server_error_pct"], 25.0)

    def test_small_sample_does_not_claim_reliable_percentiles(self):
        rows = summarize([self.line(429, 10)], min_samples=20)
        self.assertEqual(rows[0]["count"], 1)
        self.assertIsNone(rows[0]["p95_ms"])
        self.assertEqual(rows[0]["server_error_pct"], 0.0)

    def test_invalid_and_unrelated_log_lines_are_ignored(self):
        lines = [
            "ordinary access log",
            "INFO " + MARKER + "not-json",
            self.line(200, -1),
            self.line(200, 10, route="/user/secret"),
            self.line(200, 3),
        ]
        self.assertIsNone(parse_event(lines[0]))
        self.assertIsNone(parse_event(lines[1]))
        rows = summarize(lines, min_samples=1)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["count"], 1)
        self.assertEqual(rows[0]["p95_ms"], 3)
