"""Standalone mocks and scenario arithmetic, no Django or database access."""
import json
import unittest
from unittest.mock import Mock

from backend.operations.keop_connection_budget import CONNECTION_SQL, collect, scenario


class ConnectionBudgetTests(unittest.TestCase):
    def test_cluster_and_local_counts_distinct_and_unknown_preserved(self):
        cursor = Mock()
        cursor.fetchone.return_value = (100, 3, 2, 12, 4, 2, 5, 1, 3, 1)
        result = collect(cursor)
        cursor.execute.assert_called_once_with(CONNECTION_SQL)
        self.assertEqual(result["ordinary_connection_ceiling"], 95)
        self.assertEqual(result["observed_cluster_client_backends"], 12)
        self.assertEqual(result["observed_current_database_client_backends"], 4)
        self.assertEqual(result["conservative_ordinary_headroom"], 83)
        self.assertEqual(result["client_states"]["unknown"], 3)
        for forbidden in ("datname", "usename", "query", "client_addr"):
            self.assertNotIn(forbidden, json.dumps(result))

    def test_reserved_slots_not_available_to_ordinary_apps(self):
        cursor = Mock()
        cursor.fetchone.return_value = (10, 3, 1, 9, 2, 2, 6, 0, 1, 0)
        result = collect(cursor)
        self.assertEqual(result["ordinary_connection_ceiling"], 6)
        self.assertEqual(result["conservative_ordinary_headroom"], 0)

    def test_missing_and_inconsistent_stats_fail_closed(self):
        cursor = Mock()
        for row in (None, (100, 3), (100, 3, 0, 1, 2, 1, 0, 0, 0, 0),
                    (100, 3, 0, 2, 1, 1, 0, 0, 0, 0),
                    (100, 101, 0, 1, 1, 1, 0, 0, 0, 0)):
            cursor.fetchone.return_value = row
            with self.subTest(row=row), self.assertRaises(ValueError):
                collect(cursor)

    def test_rollout_and_other_clients_are_budgeted(self):
        result = scenario(97, replicas=3, workers=4, threads=4,
                          rollout_extra_replicas=1, other_clients=8, safety_headroom=12)
        self.assertEqual(result["steady_app_connections"], 48)
        self.assertEqual(result["rollout_app_connections"], 64)
        self.assertEqual(result["required_ordinary_slots"], 84)
        self.assertEqual(result["remaining_ordinary_slots"], 13)
        self.assertTrue(result["within_assumed_budget"])

    def test_steady_fit_does_not_imply_rollout_fit(self):
        result = scenario(97, replicas=2, workers=8, threads=4,
                          rollout_extra_replicas=1, other_clients=4, safety_headroom=10)
        self.assertEqual(result["steady_app_connections"], 64)
        self.assertEqual(result["required_ordinary_slots"], 110)
        self.assertEqual(result["remaining_ordinary_slots"], -13)
        self.assertFalse(result["within_assumed_budget"])

    def test_invalid_scenario_values_rejected(self):
        valid = dict(replicas=1, workers=2, threads=2, rollout_extra_replicas=0,
                     other_clients=0, safety_headroom=0)
        for key, value in (("replicas", 0), ("workers", -1), ("threads", True),
                           ("other_clients", -1), ("safety_headroom", 1.5),
                           ("rollout_extra_replicas", -1)):
            with self.subTest(key=key), self.assertRaises(ValueError):
                scenario(97, **{**valid, key: value})
