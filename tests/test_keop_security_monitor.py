from datetime import datetime, timedelta, timezone
from io import BytesIO, StringIO
import json
import unittest

from scripts.security_monitor import AlertWindow, LIMITS, MAX_LINE_BYTES, WINDOW, bounded_lines, category, main

NOW = datetime(2026, 12, 26, 0, 0, tzinfo=timezone.utc)


def event(**overrides):
    return {
        "schema": "kakshya.security.v1", "time": NOW.isoformat(),
        "action": "login", "outcome": "rejected", "method": "POST",
        "status": 400, **overrides,
    }


class MonitorTests(unittest.TestCase):
    def test_supported_signals(self):
        for fields, expected in (
            ({}, "sign_in_rejections"),
            ({"action": "independent_claim", "outcome": "denied", "status": 403}, "board_rejections"),
            ({"action": "library_upload", "outcome": "oversized", "status": 413}, "upload_rejections"),
            ({"action": "material", "outcome": "denied", "status": 403}, "access_denials"),
            ({"action": "api", "outcome": "throttled", "status": 429}, "throttled"),
            ({"action": "api", "outcome": "server_error", "status": 503}, "server_errors"),
        ):
            with self.subTest(fields=fields):
                self.assertEqual(category(event(**fields), now=NOW), expected)

    def test_untrusted_invalid_and_stale_records(self):
        for fields in (
            {"schema": "other"}, {"time": None}, {"action": []},
            {"action": "UNKNOWN_PAYLOAD"}, {"secret": "SYNTHETIC"},
            {"time": (NOW - timedelta(seconds=301)).isoformat()},
            {"time": (NOW + timedelta(seconds=31)).isoformat()},
            {"time": NOW.replace(tzinfo=None).isoformat()},
            {"status": True}, {"status": "400"}, {"method": "PRIVATE"},
            {"outcome": "denied", "status": 200},
            {"outcome": "response_ok", "status": 200},
            {"outcome": "expired", "status": 401},
        ):
            with self.subTest(fields=fields):
                self.assertIsNone(category(event(**fields), now=NOW))
        self.assertIsNone(category([], now=NOW))

    def test_window_threshold_cooldown_and_expiry(self):
        window = AlertWindow()
        key = "throttled"
        for i in range(LIMITS[key] - 1):
            self.assertFalse(window.observe(key, i))
        self.assertTrue(window.observe(key, 4))
        self.assertFalse(window.observe(key, 5))
        self.assertFalse(window.observe(key, WINDOW + 10))
        for i in range(1, LIMITS[key] - 1):
            self.assertFalse(window.observe(key, WINDOW + 10 + i))
        self.assertTrue(window.observe(key, WINDOW + 10 + LIMITS[key] - 1))
        self.assertFalse(window.observe("UNKNOWN", WINDOW + 100))

    def test_oversize_line_is_discarded_entirely(self):
        stream = BytesIO(b"x" * (MAX_LINE_BYTES + 5) + b'{"fake":true}\n' + b'{"next":true}\n')
        self.assertEqual(list(bounded_lines(stream)), [b'{"next":true}\n'])

    def test_end_of_stream_is_not_reported_as_active_monitoring(self):
        fresh = event(time=datetime.now(timezone.utc).isoformat(), action="api", outcome="throttled", status=429)
        source = BytesIO(b"not JSON SYNTHETIC\n" + (json.dumps(fresh).encode() + b"\n") * LIMITS["throttled"])
        out, err = StringIO(), StringIO()
        self.assertEqual(main(source, out, err), 2)
        alert = json.loads(out.getvalue())
        self.assertEqual(alert["alert"], "throttled")
        self.assertEqual(set(alert), {"time", "alert", "at_least", "window_seconds"})
        self.assertIn("no longer active", err.getvalue())
        self.assertNotIn("SYNTHETIC", out.getvalue() + err.getvalue())
