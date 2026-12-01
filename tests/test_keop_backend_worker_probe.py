"""Pure synthetic policy tests; no actual worker, cgroup, DB or network."""
import unittest

from docker.backend_worker_probe import one_child, rss_bytes, wave_metrics, REQUESTS


class WorkerProbeTests(unittest.TestCase):
    def test_linux_rss_is_binary_kib(self):
        self.assertEqual(rss_bytes("Name:\tgunicorn\nVmRSS:\t123 kB\n"), 123 * 1024)
        for text in ("", "VmRSS: 0 kB", "VmRSS: 12 MB", "VmRSS: 12 kB\nVmRSS: 12 kB"):
            with self.assertRaises(ValueError):
                rss_bytes(text)

    def test_exactly_one_worker_required(self):
        self.assertEqual(one_child("123 "), 123)
        for text in ("", "1", "123 456", "abc", "0"):
            with self.assertRaises(ValueError):
                one_child(text)

    def test_percentiles_and_throughput(self):
        report = wave_metrics([i / 1000 for i in range(1, REQUESTS + 1)], 2, 4)
        self.assertEqual(report["p50_ms"], 20.5)
        self.assertEqual(report["p95_ms"], 38)
        self.assertEqual(report["max_ms"], 40)
        self.assertEqual(report["requests_per_second"], 20)

    def test_missing_or_invalid_samples_are_refused(self):
        for values, elapsed, concurrency in (
            ([0.01], 1, 1), ([float("nan")] * REQUESTS, 1, 1),
            ([.01] * REQUESTS, 0, 1), ([.01] * REQUESTS, 1, 100),
        ):
            with self.assertRaises(ValueError):
                wave_metrics(values, elapsed, concurrency)
