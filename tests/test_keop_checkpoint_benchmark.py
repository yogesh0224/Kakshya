"""Synthetic KEOP benchmark regressions. No Django or DB."""
import shutil
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from keop_checkpoint_benchmark import prepare, run_node, analyze


class CheckpointBenchmarkTests(unittest.TestCase):
    def test_real_proof_and_refusal_cases(self):
        rows = {row["name"]: row for row in prepare(1)}
        self.assertIsNotNone(rows["history-400"]["base_token"])
        self.assertIsNone(rows["unrecoverable-base"]["base_token"])

    @unittest.skipUnless(shutil.which("node"), "Node required for actual planner")
    def test_actual_planner_roundtrip_bytes_and_reconstruction(self):
        rows = prepare(1)
        report = {row["case"]: row for row in analyze(rows, run_node(rows, 1), 1)}
        single = report["single-growing-board"]
        self.assertEqual(single["mode"], "full")
        self.assertLess(single["roundtrip_bytes_avoided"], 0)
        self.assertEqual(report["unrecoverable-base"]["mode"], "full")
        large = report["history-400"]
        self.assertEqual(large["mode"], "delta")
        self.assertGreater(large["roundtrip_bytes_avoided"], 0)
        self.assertGreater(large["base_token_bytes"], 0)
        self.assertGreater(large["next_token_bytes"], 0)
        for row in report.values():
            self.assertEqual(row["roundtrip_bytes_avoided"],
                             row["baseline_roundtrip_json_bytes"] - row["experimental_roundtrip_json_bytes"])
