"""Offline arithmetic tests; no deployment, DB, Docker or provider access."""
import io
import json
import unittest
from contextlib import redirect_stdout, redirect_stderr

from scripts.keop_worker_capacity import plan, main
from backend.operations.keop_connection_budget import scenario


def inputs(**overrides):
    return {
        "ordinary_slots": 97, "old_overlap_replicas": 1,
        "old_workers": 3, "old_threads": 4,
        "new_replicas": 2, "new_extra_replicas": 0,
        "new_workers": 2, "new_threads": 4,
        "other_clients": 8, "connection_headroom": 10,
        "replica_memory_mib": 512, "worker_peak_rss_mib": 120,
        "replica_overhead_mib": 64, "memory_headroom_mib": 64,
        **overrides,
    }


class WorkerCapacityTests(unittest.TestCase):
    def test_mixed_rollout_accounts_for_old_new_and_reserves(self):
        result = plan(**inputs())
        db = result["database"]
        self.assertEqual(db["old_overlap_app_connections"], 12)
        self.assertEqual(db["new_steady_app_connections"], 16)
        self.assertEqual(db["steady_required_ordinary_slots"], 34)
        self.assertEqual(db["rollout_required_ordinary_slots"], 46)
        self.assertEqual(db["rollout_remaining_ordinary_slots"], 51)
        self.assertEqual(result["candidate_replica_memory"]["required_mib"], 368)
        self.assertEqual(result["combined_candidate_worker_bound_per_replica"], 3)
        self.assertEqual(result["limiting_arithmetic_constraint"], "memory")
        self.assertEqual(result["status"], "FIT_ASSUMPTIONS_ONLY")

    def test_same_topology_matches_existing_connection_budget(self):
        result = plan(**inputs(old_workers=2, old_threads=4))
        expected = scenario(97, replicas=2, workers=2, threads=4,
                            rollout_extra_replicas=1, other_clients=8, safety_headroom=10)
        self.assertEqual(result["database"]["rollout_required_ordinary_slots"],
                         expected["required_ordinary_slots"])

    def test_candidate_surge_and_old_overlap_both_count(self):
        db = plan(**inputs(new_extra_replicas=1))["database"]
        self.assertEqual(db["new_rollout_app_connections"], 24)
        self.assertEqual(db["rollout_required_ordinary_slots"], 54)

    def test_steady_fit_can_still_fail_rollout(self):
        result = plan(**inputs(ordinary_slots=40))
        self.assertEqual(result["database"]["steady_required_ordinary_slots"], 34)
        self.assertEqual(result["database"]["rollout_remaining_ordinary_slots"], -6)
        self.assertEqual(result["combined_candidate_worker_bound_per_replica"], 1)
        self.assertEqual(result["status"], "EXCEEDS_ASSUMPTIONS")
        self.assertEqual(result["limiting_arithmetic_constraint"], "database")

    def test_memory_constraint_and_exact_boundary(self):
        boundary = plan(**inputs(replica_memory_mib=368, ordinary_slots=46))
        self.assertEqual(boundary["status"], "FIT_ASSUMPTIONS_ONLY")
        self.assertEqual(boundary["combined_candidate_worker_bound_per_replica"], 2)
        self.assertEqual(boundary["limiting_arithmetic_constraint"], "both")
        result = plan(**inputs(replica_memory_mib=367))
        self.assertEqual(result["candidate_replica_memory"]["remaining_mib"], -1)
        self.assertEqual(result["status"], "EXCEEDS_ASSUMPTIONS")

    def test_no_feasible_candidate_worker_is_zero_not_one(self):
        self.assertEqual(plan(**inputs(ordinary_slots=20))[
            "combined_candidate_worker_bound_per_replica"], 0)
        self.assertEqual(plan(**inputs(replica_memory_mib=100))[
            "combined_candidate_worker_bound_per_replica"], 0)

    def test_input_bounds_fail_closed_and_no_implicit_defaults(self):
        for overrides in ({"ordinary_slots": True}, {"new_threads": 0},
                          {"worker_peak_rss_mib": 0}, {"old_overlap_replicas": -1},
                          {"other_clients": 1.5}, {"new_replicas": 10**12}):
            with self.subTest(overrides=overrides), self.assertRaises(ValueError):
                plan(**inputs(**overrides))
        self.assertEqual(plan(**inputs(old_overlap_replicas=0, other_clients=0,
                                      connection_headroom=0))["database"][
            "rollout_required_ordinary_slots"], 16)

    def test_cli_reports_assumption_label_and_distinct_exit_status(self):
        def run(**changes):
            args = ["--input-kind", "illustrative"]
            for key, value in inputs(**changes).items():
                args += ["--" + key.replace("_", "-"), str(value)]
            out = io.StringIO()
            with redirect_stdout(out), redirect_stderr(io.StringIO()):
                code = main(args)
            return code, out.getvalue()
        code, raw = run()
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(raw)["input_kind"], "illustrative")
        self.assertEqual(run(ordinary_slots=40)[0], 2)
        self.assertEqual(run(new_workers=0)[0], 1)
