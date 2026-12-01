"""Standalone benchmark tests; no Django or DB imports."""
import io
import json
import unittest
from unittest.mock import patch

from backend.kakshya.api_benchmark import MEMORY_ROUTE, SQLCounter, workload_label, MEDIA_READ_ROUTES, declared_stream_length
from backend.kakshya.api_benchmark_summary import MARKER, parse_event, summarize, bounded_lines


def line(**overrides):
    event = dict(event="api_request", method="GET", workload="teacher_summary_one",
                 route=MEMORY_ROUTE, status=200, duration_ms=10,
                 response_body_bytes=100, sql_execute_calls=4, sql_execute_ms=2)
    return MARKER + json.dumps({**event, **overrides})


class ApiBenchmarkTests(unittest.TestCase):
    def test_memory_workload_separation_and_attacker_value_never_echoed(self):
        cases = [
            ({}, "memory_full"),
            ({"view": "summary", "page": "1", "limit": "1"}, "teacher_summary_one"),
            ({"view": "summary", "page": "2", "limit": "1"}, "teacher_summary_page"),
            ({"view": "student-index", "scope": "all"}, "student_index_all"),
            ({"view": "student-index", "scope": "latest", "resume": "private-id"}, "student_index_latest"),
            ({"view": "secret-id"}, "memory_other"),
            (None, "memory_other"),
        ]
        for params, label in cases:
            self.assertEqual(workload_label("GET", MEMORY_ROUTE, params), label)
        self.assertEqual(workload_label("GET", "/api/private-id/"), "other_read")
        self.assertEqual(workload_label("PATCH", "/api/notifications/"), "notification_receipt")

    def test_sql_counter_passes_through_and_counts_failed_execution(self):
        counter = SQLCounter()
        with patch("backend.kakshya.api_benchmark.perf_counter", side_effect=[1, 1.002, 2, 2.003]):
            self.assertEqual(counter(lambda *args: 17, "private sql", ["secret"], False, {}), 17)
            def fails(*args):
                raise RuntimeError("secret")
            with self.assertRaises(RuntimeError):
                counter(fails, "private sql", [], True, {})
        self.assertEqual(counter.calls, 2)
        self.assertAlmostEqual(counter.elapsed_ms, 5)
        self.assertNotIn("secret", repr(vars(counter)))

    def test_error_samples_do_not_make_success_latency_look_fast(self):
        result = summarize([line(duration_ms=50)] * 20 + [
            line(status=403, duration_ms=1), line(status=429, duration_ms=1),
            line(status=500, duration_ms=1), line(status=304, duration_ms=1),
        ])["workloads"][0]
        self.assertEqual(result["requests"], 24)
        self.assertEqual(result["success_2xx"], 20)
        self.assertEqual(result["client_errors_4xx"], 2)
        self.assertEqual(result["rate_limited_429"], 1)
        self.assertEqual(result["server_errors_5xx"], 1)
        self.assertEqual(result["other_status"], 1)
        self.assertEqual(result["successful_server_ms"]["p95"], 50)
        self.assertIsNone(result["successful_server_ms"]["p99"])

    def test_p99_requires_100_successful_samples(self):
        values = [line(duration_ms=i) for i in range(1, 101)]
        result = summarize(values)["workloads"][0]["successful_server_ms"]
        self.assertEqual((result["p50"], result["p95"], result["p99"]), (50, 95, 99))
        result = summarize(values[:19])["workloads"][0]["successful_server_ms"]
        self.assertIsNone(result["p50"])
        self.assertIsNone(result["p95"])

    def test_missing_streaming_and_sql_fields_not_zero(self):
        result = summarize([line(response_body_bytes=None, sql_execute_calls=None, sql_execute_ms=None),
                            line(response_body_bytes=0, sql_execute_calls=0, sql_execute_ms=0)])["workloads"][0]
        self.assertEqual(result["successful_buffered_body_bytes"]["samples"], 1)
        self.assertEqual(result["successful_buffered_body_bytes"]["max"], 0)
        self.assertEqual(result["successful_default_db_execute_calls"]["samples"], 1)

    def test_untrusted_labels_and_invalid_metrics_rejected(self):
        for change in ({"workload": "secret-id"}, {"workload": []}, {"method": {}},
                       {"duration_ms": True}, {"duration_ms": float("inf")},
                       {"duration_ms": 10**100}, {"status": 999},
                       {"response_body_bytes": -1}, {"sql_execute_calls": None},
                       {"sql_execute_calls": 1.5}):
            self.assertIsNone(parse_event(line(**change)))
        self.assertIsNone(parse_event(line(workload=None)))
        report = summarize([line(route="/api/secret-id/", arbitrary="private-body")])
        self.assertNotIn("secret-id", json.dumps(report))
        self.assertNotIn("private-body", json.dumps(report))

    def test_workloads_do_not_mix_and_input_bound_fails_closed(self):
        report = summarize([line(), line(workload="memory_full"), "legacy or unrelated"])
        self.assertEqual(report["enriched_events_accepted"], 2)
        self.assertEqual(report["lines_not_accepted"], 1)
        self.assertEqual(len(report["workloads"]), 2)
        with patch("backend.kakshya.api_benchmark_summary.MAX_LINES", 2):
            with self.assertRaises(ValueError):
                summarize([line()] * 3)


    def test_media_labels_and_declared_lengths_are_fixed_and_bounded(self):
        self.assertEqual(len(MEDIA_READ_ROUTES), 9)
        for route, label in MEDIA_READ_ROUTES.items():
            self.assertEqual(workload_label("GET", route), label)
            self.assertEqual(declared_stream_length("GET", route, 200, True, "123"), 123)
            for header in (None, "", "-1", "1.5", " 1", "١٢", "9" * 100, "1000000000000001"):
                self.assertIsNone(declared_stream_length("GET", route, 200, True, header))
            self.assertIsNone(declared_stream_length("GET", route, 403, True, "123"))
            self.assertIsNone(declared_stream_length("HEAD", route, 200, True, "123"))
            self.assertIsNone(declared_stream_length("GET", route, 200, False, "123"))
        self.assertIsNone(declared_stream_length("GET", "/api/private-id/", 200, True, "123"))

    def test_stream_lengths_are_not_buffered_or_unknown_bytes(self):
        rows = [
            line(workload="class_original_file", response_body_bytes=None, declared_stream_bytes=120),
            line(workload="class_original_file", response_body_bytes=None),
            line(workload="class_original_file", response_body_bytes=40),
            line(workload="class_original_file", response_body_bytes=None, declared_stream_bytes=0),
        ]
        out = summarize(rows)["workloads"][0]
        self.assertEqual(out["successful_buffered_body_total_bytes"], 40)
        self.assertEqual(out["successful_declared_stream_total_bytes"], 120)
        self.assertEqual(out["successful_declared_stream_bytes"]["samples"], 2)
        self.assertEqual(out["successful_responses_without_size"], 1)

    def test_malformed_stream_telemetry_not_accepted(self):
        for changes in (
            {"declared_stream_bytes": 100},
            {"response_body_bytes": None, "declared_stream_bytes": 100},
            {"workload": "class_original_file", "response_body_bytes": None, "declared_stream_bytes": -1},
            {"workload": "class_original_file", "response_body_bytes": None, "declared_stream_bytes": True},
            {"workload": "class_original_file", "response_body_bytes": None, "declared_stream_bytes": 100, "status": 403},
        ):
            self.assertIsNone(parse_event(line(**changes)))

    def test_core_workload_method_and_template_separation(self):
        memory = "/api/classroom-access/shifts/<uuid:shift_id>/teaching/memory/"
        self.assertEqual(workload_label("GET", memory), "board_memory_restore")
        self.assertEqual(workload_label("POST", memory), "board_checkpoint")
        self.assertEqual(workload_label("PUT", memory), "other_write")
        self.assertEqual(workload_label("POST", memory.replace("<uuid:shift_id>", "private-id")), "other_write")
        self.assertEqual(workload_label("POST", "/api/classroom-access/rooms/heartbeat/"), "board_heartbeat")
        self.assertEqual(workload_label("POST", "/api/library/assets/"), "library_upload")
        self.assertEqual(workload_label("GET", "/api/library/assets/"), "library_assets")
        report = summarize([line(method="POST", workload="board_checkpoint"),
                            line(method="POST", workload="board_heartbeat"),
                            line(method="POST", workload="board_memory_finish")])
        self.assertEqual(len(report["workloads"]), 3)
        self.assertNotIn("private-id", json.dumps(report))

    def test_cli_line_reader_is_bounded_and_never_emits_truncated_event(self):
        with patch("backend.kakshya.api_benchmark_summary.MAX_LINE_CHARS", 8):
            self.assertEqual(list(bounded_lines(io.StringIO("1234567\nshort"))), ["1234567\n", "short"])
            with self.assertRaises(ValueError):
                list(bounded_lines(io.StringIO("x" * 100000 + "\n")))
