"""Standalone benchmark tests; no Django or DB imports."""
import json
import unittest
from unittest.mock import patch

from backend.kakshya.api_benchmark import MEMORY_ROUTE, SQLCounter, workload_label
from backend.kakshya.api_benchmark_summary import MARKER, parse_event, summarize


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
