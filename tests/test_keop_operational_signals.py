"""Offline advisory tests; no provider, DB, Redis or network."""
from datetime import datetime, timezone
import json
import unittest

from scripts.keop_operational_signals import evaluate, observation_age

NOW = datetime(2026, 11, 30, 16, 0, tzinfo=timezone.utc)
STAMP = NOW.isoformat()


def connection(clients=31, idle_tx=0, unknown=0, stamp=STAMP):
    return {
        "scope": "existing_local_postgresql", "read_only": True,
        "observed_at_utc": stamp, "ordinary_connection_ceiling": 97,
        "observed_cluster_client_backends": clients,
        "client_states": {"active": 1, "idle": clients - 1 - idle_tx - unknown,
                          "idle_in_transaction": idle_tx, "unknown": unknown, "other": 0},
    }


def api_row(**changes):
    return {
        "method": "GET", "workload": "teacher_summary_one", "requests": 20,
        "success_2xx": 20, "server_errors_5xx": 0, "client_errors_4xx": 0,
        "other_status": 0, "rate_limited_429": 0,
        "successful_server_ms": {"samples": 20, "p95": 100},
        **changes,
    }


def api(row):
    return {"format_version": 2, "workloads": [row], "enriched_events_accepted": row["requests"]}


def lookup(report, name):
    return next(row for row in report["signals"] if row["code"] == name)


class OperationalSignalsTests(unittest.TestCase):
    def test_empty_inputs_are_not_healthy(self):
        result = evaluate(now=NOW)
        self.assertEqual(result["status"], "INCOMPLETE_EVIDENCE")
        self.assertEqual(result["severity_counts"]["BELOW_THRESHOLD"], 0)

    def test_connection_pressure_thresholds_and_idle_transaction(self):
        for clients, expected in ((67, "BELOW_THRESHOLD"), (68, "WARNING"),
                                  (87, "WARNING"), (88, "CRITICAL")):
            result = evaluate(now=NOW, connection=connection(clients))
            self.assertEqual(lookup(result, "postgres_ordinary_connection_pressure")["severity"], expected)
        result = evaluate(now=NOW, connection=connection(idle_tx=1))
        self.assertEqual(lookup(result, "postgres_idle_in_transaction")["severity"], "WARNING")
        result = evaluate(now=NOW, connection=connection(unknown=1))
        self.assertEqual(lookup(result, "postgres_idle_in_transaction")["severity"], "UNKNOWN")

    def test_stale_future_naive_and_inconsistent_observations_not_healthy(self):
        for stamp in ("2026-11-29T15:59:59+00:00", "2026-11-30T16:00:01+00:00",
                      "2026-11-30T16:00:00", "private-time"):
            self.assertEqual(lookup(evaluate(now=NOW, connection=connection(stamp=stamp)),
                                    "postgres_snapshot")["severity"], "UNKNOWN")
        self.assertIsNone(observation_age("private-time", NOW))
        data = connection()
        data["client_states"]["idle"] = 0
        self.assertEqual(lookup(evaluate(now=NOW, connection=data), "postgres_snapshot")["severity"], "UNKNOWN")

    def test_redis_missing_and_eviction_risk_separate(self):
        report = {"observed_at_utc": STAMP, "configuration": {
            "backend": "redis", "distributed_cache_configured": True,
        }, "redis": {"status": "INFO_OBSERVED", "memory_bytes": {
            "used_memory": 90, "maxmemory": 100,
        }, "maxmemory_policy": "volatile-ttl", "cumulative_stats": {
            "evicted_keys": 1, "rejected_connections": 0,
        }}}
        result = evaluate(now=NOW, cache=report)
        self.assertEqual(lookup(result, "redis_raw_memory_pressure")["severity"], "CRITICAL")
        self.assertEqual(lookup(result, "redis_eviction_policy_review")["severity"], "WARNING")
        self.assertEqual(lookup(result, "redis_historical_evictions")["severity"], "WARNING")
        self.assertEqual(lookup(result, "shared_throttle_runtime_acceptance")["severity"], "UNKNOWN")
        report["redis"]["memory_bytes"]["maxmemory"] = 0
        self.assertEqual(lookup(evaluate(now=NOW, cache=report),
                                "redis_raw_memory_pressure")["severity"], "UNKNOWN")

    def test_storage_derivative_unknown_and_failure_distinguished(self):
        report = {"scope": "existing_local_postgresql_and_referenced_local_file_metadata",
                  "read_only": True, "observed_at_utc": STAMP,
                  "files": {"originals_status": "PASS", "derivatives_status": "INCONCLUSIVE"},
                  "quota": {"status": "PASS"}, "historical_references": {"status": "FAIL"}}
        result = evaluate(now=NOW, storage=report)
        self.assertEqual(lookup(result, "derivative_file_reconciliation")["severity"], "UNKNOWN")
        self.assertEqual(lookup(result, "historical_reference_guard")["severity"], "CRITICAL")
        self.assertEqual(result["status"], "REVIEW_REQUIRED")

    def test_api_sample_and_latency_boundaries(self):
        row = api_row(successful_server_ms={"samples": 20, "p95": 500})
        result = evaluate(now=NOW, api=api(row), api_window_end=STAMP)
        self.assertEqual(lookup(result, "api_successful_server_p95")["severity"], "WARNING")
        row = api_row(success_2xx=19, server_errors_5xx=1,
                      successful_server_ms={"samples": 19, "p95": None})
        result = evaluate(now=NOW, api=api(row), api_window_end=STAMP)
        self.assertEqual(lookup(result, "api_server_errors")["severity"], "CRITICAL")
        self.assertEqual(lookup(result, "api_successful_server_p95")["severity"], "UNKNOWN")
        row = api_row(requests=1, success_2xx=1, successful_server_ms={"samples": 1, "p95": None})
        result = evaluate(now=NOW, api=api(row), api_window_end=STAMP)
        self.assertEqual(lookup(result, "api_server_errors")["severity"], "UNKNOWN")

    def test_api_requires_consistent_allowlisted_window_and_never_echoes_secret(self):
        for row in (api_row(workload="private-secret"), api_row(requests=21),
                    api_row(rate_limited_429=1), api_row(server_errors_5xx=True)):
            result = evaluate(now=NOW, api=api(row), api_window_end=STAMP)
            self.assertEqual(lookup(result, "api_window")["severity"], "UNKNOWN")
            self.assertNotIn("private-secret", json.dumps(result))
        self.assertEqual(lookup(evaluate(now=NOW, api=api(api_row())), "api_window")["severity"], "UNKNOWN")
        report = api(api_row())
        report["enriched_events_accepted"] = 21
        self.assertEqual(lookup(evaluate(now=NOW, api=report, api_window_end=STAMP),
                                "api_window")["severity"], "UNKNOWN")

    def test_spend_requires_current_operator_billing_snapshot_not_forecast(self):
        data = {"basis": "operator_reported_provider_spend", "currency": "USD",
                "billing_month_utc": "2026-11", "observed_at_utc": STAMP,
                "budget": "100", "spend_to_date": "0"}
        for used, severity in (("69.999", "BELOW_THRESHOLD"), ("70", "WARNING"),
                               ("90", "CRITICAL"), ("100", "CRITICAL")):
            result = evaluate(now=NOW, spend={**data, "spend_to_date": used})
            self.assertEqual(lookup(result, "provider_spend")["severity"], severity)
        for change in ({"basis": "illustrative"}, {"billing_month_utc": "2026-10"},
                       {"budget": "0"}, {"spend_to_date": None}, {"spend_to_date": "-1"}):
            result = evaluate(now=NOW, spend={**data, **change})
            self.assertEqual(lookup(result, "provider_spend")["severity"], "UNKNOWN")

    def test_critical_findings_not_hidden_by_unknown_coverage(self):
        result = evaluate(now=NOW, connection=connection(95))
        self.assertEqual(result["status"], "REVIEW_REQUIRED")
        self.assertGreater(result["severity_counts"]["UNKNOWN"], 0)
        self.assertEqual(result["severity_counts"]["CRITICAL"], 1)
