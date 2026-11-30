"""Pure resource parsing and accounting tests; no subprocess or OS requirements."""
import unittest
from pathlib import Path

from scripts.keop_resource_profile import (
    CGROUP, WORKLOADS, counter, parse_cpu_max, parse_memory_max, parse_fields,
    cgroup_snapshot, counter_delta, cgroup_delta,
)


class ResourceProfileTests(unittest.TestCase):
    def test_counter_rejects_untrusted_and_out_of_range_values(self):
        for value in (None, "", "-1", "2.0", " 5", "١٢", "9" * 100, str(2**63)):
            self.assertIsNone(counter(value))
        self.assertEqual(counter("0"), 0)
        self.assertEqual(counter(str(2**63 - 1)), 2**63 - 1)

    def test_cpu_quota_distinguishes_unlimited_unknown_and_fractional(self):
        self.assertEqual(parse_cpu_max("150000 100000")["quota_cpu_equivalents"], 1.5)
        self.assertEqual(parse_cpu_max("max 100000")["quota_status"], "unlimited_at_visible_level")
        for value in (None, "bad", "0 100000", "1 0", "max 0", "-1 1"):
            self.assertEqual(parse_cpu_max(value)["quota_status"], "unknown")

    def test_memory_limit_does_not_convert_unknown_to_zero(self):
        self.assertEqual(parse_memory_max("536870912"), {"bytes": 536870912, "status": "limited"})
        self.assertEqual(parse_memory_max("max")["status"], "unlimited_at_visible_level")
        self.assertEqual(parse_memory_max(None)["status"], "unknown")
        self.assertIsNone(parse_memory_max("bad")["bytes"])

    def test_allowlisted_counter_fields_and_duplicate_detection(self):
        out = parse_fields("usage_usec 12\nprivate 99\noom 1\noom 2", ("usage_usec", "oom", "oom_kill"))
        self.assertEqual(out, {"usage_usec": 12, "oom": None, "oom_kill": None})

    def test_nonroot_cgroup_never_reads_host_tree(self):
        paths = []
        def read(path):
            paths.append(path)
            return "0::/private-host-path"
        self.assertEqual(cgroup_snapshot(read), {"scope": "unavailable_or_nonroot_v2"})
        self.assertEqual(paths, [Path("/proc/self/cgroup")])

    def test_cgroup_read_preserves_missing_peak_and_deltas(self):
        data = {
            Path("/proc/self/cgroup"): "0::/",
            CGROUP / "cgroup.controllers": "cpu memory",
            CGROUP / "cpu.max": "200000 100000",
            CGROUP / "memory.max": "536870912",
            CGROUP / "memory.current": "123",
            CGROUP / "cpu.stat": "usage_usec 100\nnr_throttled 2",
            CGROUP / "memory.events": "oom_kill 0",
        }
        before = cgroup_snapshot(data.get)
        self.assertIsNone(before["memory_peak_bytes"])
        data[CGROUP / "cpu.stat"] = "usage_usec 140\nnr_throttled 3"
        after = cgroup_snapshot(data.get)
        self.assertEqual(cgroup_delta(before, after)["cpu"]["usage_usec"], 40)
        self.assertIsNone(cgroup_delta(before, after)["cpu"]["user_usec"])
        data[CGROUP / "cpu.max"] = "100000 100000"
        self.assertIsNone(cgroup_delta(before, cgroup_snapshot(data.get)))
        self.assertEqual(counter_delta({"a": 4, "b": 0}, {"a": 1, "b": 0, "c": 1}),
                         {"a": None, "b": 0, "c": None})

    def test_workloads_are_fixed_and_do_not_import_django(self):
        self.assertEqual(set(WORKLOADS), {"runtime", "memory"})
        self.assertIn("scripts/keop_runtime_benchmark.mjs", WORKLOADS["runtime"])
        self.assertIn("synthetic_matrix", WORKLOADS["memory"][-1])
        self.assertNotIn("django", repr(WORKLOADS))
