"""Standalone cache diagnostic tests; no Redis, Django or network."""
import json
import unittest
from unittest.mock import Mock

from backend.operations.keop_cache_report import (
    REDIS_BACKEND, local_redis_url, cache_configuration, summarize, collect_info,
)


class CacheReportTests(unittest.TestCase):
    def test_single_loopback_url_and_no_overrides(self):
        for url in ("redis://localhost:6379/0", "rediss://:secret@127.0.0.1:6380/1",
                    "redis://[::1]:6379"):
            self.assertTrue(local_redis_url(url))
        for url in (None, [], "redis://remote.invalid", "redis://127.0.0.1.evil.test",
                    "redis://127.0.0.1:0", "redis://localhost:99999",
                    "redis://localhost/1?socket_timeout=999", "redis://localhost/#secret",
                    "redis://localhost/0?", "redis://localhost/a", "redis://localhost/0\n",
                    "unix:///private/socket"):
            self.assertFalse(local_redis_url(url))

    def test_config_only_never_claims_shared_enforcement(self):
        redis = cache_configuration(REDIS_BACKEND, True, False)
        self.assertTrue(redis["distributed_cache_configured"])
        self.assertFalse(redis["distributed_throttle_enforcement_verified"])
        local = cache_configuration("django.core.cache.backends.locmem.LocMemCache", True, True)
        self.assertEqual(local["backend"], "process-local")
        self.assertFalse(local["distributed_cache_configured"])
        self.assertNotIn("private", json.dumps(cache_configuration("private-backend", False, True)))

    def test_pressure_thresholds_are_exact_and_advisory(self):
        for used, expected in ((69, "below_advisory_threshold"), (70, "warning"),
                               (89, "warning"), (90, "critical"), (101, "critical")):
            out = summarize({"used_memory": used, "maxmemory": 100}, {}, {})
            self.assertEqual(out["raw_memory_pressure_signal"], expected)
        self.assertEqual(summarize({"maxmemory": 0}, {}, {})["raw_memory_pressure_signal"],
                         "no_redis_maxmemory_configured")
        self.assertIsNone(summarize({}, {}, {})["raw_used_vs_maxmemory_pct"])

    def test_eviction_risk_is_not_removed_by_noeviction(self):
        for policy, expected in (
            ("allkeys-lru", "policy_can_evict_throttle_or_presence_state"),
            ("volatile-ttl", "policy_can_evict_throttle_or_presence_state"),
            ("noeviction", "writes_can_fail_at_capacity"),
            ("secret-policy", "unknown"),
        ):
            out = summarize({"maxmemory_policy": policy}, {}, {})
            self.assertEqual(out["security_state_eviction_risk"], expected)
            self.assertNotIn("secret-policy", json.dumps(out))

    def test_counters_missing_invalid_or_zero_remain_distinct(self):
        out = summarize({"used_memory": True, "maxmemory": -1, "used_memory_peak": 2**63},
                        {"keyspace_hits": 0, "keyspace_misses": 0, "evicted_keys": 0},
                        {"connected_clients": "12", "blocked_clients": 0})
        self.assertIsNone(out["memory_bytes"]["used_memory"])
        self.assertIsNone(out["memory_bytes"]["maxmemory"])
        self.assertIsNone(out["memory_bytes"]["used_memory_peak"])
        self.assertIsNone(out["cumulative_lookup_hit_pct"])
        self.assertEqual(out["historical_eviction_signal"], "zero_in_reported_counter")
        self.assertIsNone(out["client_counts"]["connected_clients"])
        self.assertEqual(out["client_counts"]["blocked_clients"], 0)
        self.assertEqual(summarize({}, {}, {})["historical_eviction_signal"], "unknown")
        out = summarize({}, {"keyspace_hits": 3, "keyspace_misses": 1, "evicted_keys": 7}, {})
        self.assertEqual(out["cumulative_lookup_hit_pct"], 75)
        self.assertEqual(out["historical_eviction_signal"], "observed_since_counter_start")

    def test_fixed_info_sections_and_sanitized_partial_failure(self):
        client = Mock()
        client.info.side_effect = [
            {"used_memory": 123, "private_path": "secret"},
            RuntimeError("private endpoint password"),
            {"connected_clients": 2, "private_client": "secret"},
        ]
        out = collect_info(client)
        self.assertEqual([call.args for call in client.info.call_args_list],
                         [("memory",), ("stats",), ("clients",)])
        self.assertEqual(len(client.method_calls), 3)
        self.assertEqual(out["status"], "PARTIAL_OR_UNAVAILABLE")
        self.assertEqual(out["unavailable_sections"], ["stats"])
        self.assertIsNone(out["cumulative_stats"]["evicted_keys"])
        self.assertNotIn("secret", json.dumps(out))
        self.assertNotIn("password", json.dumps(out))

    def test_nonmapping_info_not_certified_as_observed(self):
        client = Mock()
        client.info.side_effect = [None, {}, []]
        out = collect_info(client)
        self.assertEqual(out["unavailable_sections"], ["memory", "clients"])
        self.assertEqual(out["status"], "PARTIAL_OR_UNAVAILABLE")
