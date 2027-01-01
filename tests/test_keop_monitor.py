from contextlib import redirect_stdout, redirect_stderr
from datetime import datetime, timedelta, timezone
from io import StringIO
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts import keop_monitor as m

NOW = datetime(2027, 1, 1, 12, tzinfo=timezone.utc)
BOARD = "/api/classroom-access/shifts/<uuid:shift_id>/teaching/memory/"


def event(route=BOARD, status=200, method="POST", ms=20, age=1):
    stamp = (NOW - timedelta(seconds=age)).strftime("%Y-%m-%d %H:%M:%S,%f")[:23]
    return stamp + " INFO " + m.MARKER + json.dumps(dict(
        event="api_request", method=method, route=route, duration_ms=ms, status=status))


class Monitor(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_routes_and_read_separation(self):
        for route, method in [(BOARD, "POST"), (BOARD+"finish/", "POST"),
                              (m.INDEPENDENT, "POST"), (m.INDEPENDENT+"finish/", "POST"),
                              ("/api/teaching-sessions/<uuid:session_id>/annotations/", "PUT"),
                              ("/api/teaching-sessions/<uuid:session_id>/end/", "POST")]:
            self.assertEqual(m.api([event(route, 503, method)], NOW)[0], ["lesson_save_failed"])
        self.assertEqual(m.api([event(status=500, method="GET")], NOW)[0], [])

    def test_rate_and_p95(self):
        alerts, stats = m.api([event(status=500, method="GET", ms=2050)]*3+[event()]*17, NOW)
        self.assertEqual(alerts, ["api_errors", "slow_api"])
        self.assertEqual(stats["p95_ms"], 2050)
        self.assertEqual(m.api([event(ms=4000)]*19, NOW)[0], [])

    def test_stale_and_corrupt_events(self):
        alerts, stats = m.api([event(age=300), event(age=-1), event(status=True),
                               "not a log line", event(status=409)] + [event(status=409)]*2, NOW)
        self.assertEqual(alerts, ["invalid_telemetry", "repeated_save_conflicts"])
        self.assertEqual(stats["requests"], 3)
        self.assertEqual(m.api([], NOW)[0], ["no_api_samples"])

    def test_length_limit(self):
        with self.assertRaises(ValueError):
            m.api(["x"*16385], NOW)

    @patch("scripts.keop_monitor.http.client.HTTPSConnection")
    def test_liveness(self, conn):
        response = conn.return_value.getresponse.return_value
        response.status = 200
        response.read.return_value = b'{"status":"alive"}'
        self.assertEqual(m.web("https://example.test")[0], [])
        response.status = 302
        self.assertEqual(m.web("https://example.test")[0], ["web_unavailable"])
        with self.assertRaises(ValueError):
            m.web("http://example.test")

    def test_watchdog(self):
        path = self.root / "audit"
        digest = "a"*64
        self.assertEqual(m.backup(path, digest, NOW)[0], ["backup_unverified"])
        for status, age, expected in [("PASS_ARCHIVE_COVERAGE_ONLY", 1, []),
                                     ("HOLD", 1, ["backup_audit_failed"]),
                                     ("PASS_ARCHIVE_COVERAGE_ONLY", 121, ["backup_unverified"])]:
            path.write_text(json.dumps(dict(format_version=1, index_sha256=digest,
                checked_at_utc=(NOW-timedelta(minutes=age)).isoformat(), audit_status=status)))
            self.assertEqual(m.backup(path, digest, NOW)[0], expected)

    def test_pressure(self):
        for name, data in [("cpu.max", "100000 100000"), ("memory.max", "1000"),
                           ("memory.current", "922")]:
            (self.root/name).write_text(data)
        with patch.object(m, "usage", side_effect=[0, 950000]), patch.object(m.time, "sleep"), \
                patch.object(m.time, "monotonic", side_effect=[1, 2]):
            self.assertEqual(m.resources(self.root)[0], ["memory_pressure", "cpu_pressure"])

    def test_output_replacement_and_privacy(self):
        out = StringIO()
        args = ["--textfile-dir", str(self.root), "postgres"]
        path = self.root / "kakshya_postgres_monitor.prom"
        with redirect_stdout(out), redirect_stderr(out):
            with patch.object(m, "postgres", side_effect=RuntimeError("private DSN")):
                self.assertEqual(m.main(args), 1)
                self.assertIn("probe_failed", path.read_text())
                self.assertNotIn("private", path.read_text())
            with patch.object(m, "postgres", return_value=([], {"connection_ratio": .4})):
                self.assertEqual(m.main(args), 0)
                self.assertNotIn("probe_failed", path.read_text())
                self.assertEqual(m.main(["--textfile-dir",str(self.root/"missing"),"postgres"]), 2)
        self.assertNotIn("private", out.getvalue())
