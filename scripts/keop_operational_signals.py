"""Offline advisory signals from sanitized reports, never a live monitor."""
import argparse
from datetime import datetime, timezone
import json
import math
import sys

from backend.kakshya.api_benchmark import WORKLOADS
from scripts.keop_cost_model import amount, CURRENCY, unique_object

MAX_FILE_BYTES = 1024 * 1024
MAX_COUNT = 2**63 - 1
MAX_AGE_SECONDS = 24 * 3600
STORAGE_MAX_AGE_SECONDS = 7 * MAX_AGE_SECONDS
METHODS = frozenset({"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "OTHER"})


def mapping(value):
    return value if isinstance(value, dict) else {}


def count(value):
    return value if type(value) is int and 0 <= value <= MAX_COUNT else None


def observation_age(value, now):
    if not isinstance(value, str) or len(value) > 64:
        return None
    try:
        stamp = datetime.fromisoformat(value)
        if stamp.utcoffset() is None:
            return None
        age = (now - stamp.astimezone(timezone.utc)).total_seconds()
        return age if 0 <= age <= 10**10 else None
    except (ValueError, TypeError, OverflowError):
        return None


def fresh(stamp, now, limit=MAX_AGE_SECONDS):
    age = observation_age(stamp, now)
    return age is not None and age <= limit


def signal(code, severity, **metrics):
    return {"code": code, "severity": severity, **metrics}


def ratio_signal(code, used, limit):
    if used is None or limit is None or limit <= 0:
        return signal(code, "UNKNOWN")
    severity = "CRITICAL" if used * 10 >= limit * 9 else (
        "WARNING" if used * 10 >= limit * 7 else "BELOW_THRESHOLD")
    return signal(code, severity, observed=used, ceiling=limit)


def connection_signals(report, now):
    report = mapping(report)
    if (report.get("scope") != "existing_local_postgresql"
            or report.get("read_only") is not True
            or not fresh(report.get("observed_at_utc"), now)):
        return [signal("postgres_snapshot", "UNKNOWN")]
    slots = count(report.get("ordinary_connection_ceiling"))
    clients = count(report.get("observed_cluster_client_backends"))
    states = mapping(report.get("client_states"))
    state_counts = [count(states.get(key)) for key in (
        "active", "idle", "idle_in_transaction", "unknown", "other",
    )]
    if (clients is None or any(value is None for value in state_counts)
            or sum(state_counts) != clients):
        return [signal("postgres_snapshot", "UNKNOWN")]
    idle_tx = state_counts[2]
    unknown = state_counts[3]
    return [
        ratio_signal("postgres_ordinary_connection_pressure", clients, slots),
        signal("postgres_idle_in_transaction",
               "WARNING" if idle_tx else ("UNKNOWN" if unknown else "BELOW_THRESHOLD"),
               observed=idle_tx, unknown_states=unknown),
    ]


def cache_signals(report, now):
    report = mapping(report)
    if not fresh(report.get("observed_at_utc"), now):
        return [signal("cache_snapshot", "UNKNOWN")]
    config = mapping(report.get("configuration"))
    backend = config.get("backend")
    if backend != "redis" or config.get("distributed_cache_configured") is not True:
        return [signal("shared_cache_runtime", "UNKNOWN"),
                signal("shared_cache_not_verified", "WARNING")]
    redis = mapping(report.get("redis"))
    if redis.get("status") not in ("INFO_OBSERVED", "PARTIAL_OR_UNAVAILABLE"):
        return [signal("redis_info", "UNKNOWN")]
    memory = mapping(redis.get("memory_bytes"))
    counters = mapping(redis.get("cumulative_stats"))
    evicted = count(counters.get("evicted_keys"))
    rejected = count(counters.get("rejected_connections"))
    maximum = count(memory.get("maxmemory"))
    policy = redis.get("maxmemory_policy")
    return [
        ratio_signal("redis_raw_memory_pressure", count(memory.get("used_memory")), maximum),
        signal("redis_eviction_policy_review",
               "WARNING" if isinstance(policy, str) and policy in (
                   "allkeys-lru", "allkeys-lfu", "allkeys-random", "allkeys-lrm",
                   "volatile-lru", "volatile-lfu", "volatile-random", "volatile-ttl",
                   "volatile-lrm",
               ) else "UNKNOWN"),
        signal("redis_historical_evictions", "UNKNOWN" if evicted is None else
               ("WARNING" if evicted else "BELOW_THRESHOLD"), observed=evicted),
        signal("redis_historical_rejected_connections", "UNKNOWN" if rejected is None else
               ("WARNING" if rejected else "BELOW_THRESHOLD"), observed=rejected),
        signal("shared_throttle_runtime_acceptance", "UNKNOWN"),
    ]


def storage_signals(report, now):
    report = mapping(report)
    if (report.get("scope") != "existing_local_postgresql_and_referenced_local_file_metadata"
            or report.get("read_only") is not True
            or not fresh(report.get("observed_at_utc"), now, STORAGE_MAX_AGE_SECONDS)):
        return [signal("storage_snapshot", "UNKNOWN")]
    statuses = (
        ("original_file_reconciliation", mapping(report.get("files")).get("originals_status")),
        ("derivative_file_reconciliation", mapping(report.get("files")).get("derivatives_status")),
        ("original_quota_parity", mapping(report.get("quota")).get("status")),
        ("historical_reference_guard", mapping(report.get("historical_references")).get("status")),
    )
    return [
        signal(name, "CRITICAL" if value == "FAIL" else
               ("BELOW_THRESHOLD" if value == "PASS" else "UNKNOWN"))
        for name, value in statuses
    ]


def api_signals(report, window_end, now):
    # End time is operator supplied, not authenticated by the v2 summary.
    report = mapping(report)
    if report.get("format_version") != 2 or not fresh(window_end, now):
        return [signal("api_window", "UNKNOWN")]
    rows = report.get("workloads")
    accepted = count(report.get("enriched_events_accepted"))
    if not isinstance(rows, list) or not rows or len(rows) > len(METHODS) * len(WORKLOADS):
        return [signal("api_window", "UNKNOWN")]
    seen = set()
    total = 0
    result = []
    for row in rows:
        row = mapping(row)
        method, workload = row.get("method"), row.get("workload")
        requests, success, errors, client_errors, other, limited = (
            count(row.get(key)) for key in (
                "requests", "success_2xx", "server_errors_5xx", "client_errors_4xx",
                "other_status", "rate_limited_429",
            )
        )
        if (not isinstance(method, str) or method not in METHODS
                or not isinstance(workload, str) or workload not in WORKLOADS
                or (method, workload) in seen or None in (
                    requests, success, errors, client_errors, other, limited,
                ) or not requests or requests != success + errors + client_errors + other
                or limited > client_errors):
            return [signal("api_window", "UNKNOWN")]
        seen.add((method, workload))
        total += requests
        # Small samples never declare normal; any observed 5xx is worth review.
        severity = ("CRITICAL" if requests >= 20 and errors * 100 >= requests * 5 else
                    "WARNING" if errors and (requests < 20 or errors * 100 >= requests) else
                    "UNKNOWN" if requests < 20 else "BELOW_THRESHOLD")
        result.append(signal("api_server_errors", severity, method=method, workload=workload,
                             requests=requests, errors_5xx=errors, rate_limited_429=limited))
        latency = mapping(row.get("successful_server_ms"))
        p95 = latency.get("p95")
        valid = (success >= 20 and count(latency.get("samples")) == success
                 and type(p95) in (int, float) and 0 <= p95 <= 10**15 and math.isfinite(p95))
        result.append(signal("api_successful_server_p95", (
            "CRITICAL" if p95 >= 1000 else "WARNING" if p95 >= 500 else "BELOW_THRESHOLD"
        ) if valid else "UNKNOWN", method=method, workload=workload,
            p95_ms=p95 if valid else None))
    if not accepted or accepted != total or total > 100000:
        return [signal("api_window", "UNKNOWN")]
    return result


def spend_signals(report, now):
    report = mapping(report)
    # Explicit operator-attested month-to-date spending, not a cost-model
    # forecast. UTC month used only when provider's actual cycle matches.
    if (set(report) != {"basis", "currency", "billing_month_utc",
                        "observed_at_utc", "budget", "spend_to_date"}
            or report.get("basis") != "operator_reported_provider_spend"
            or report.get("billing_month_utc") != now.strftime("%Y-%m")
            or not fresh(report.get("observed_at_utc"), now)
            or not isinstance(report.get("currency"), str)
            or not CURRENCY.fullmatch(report["currency"])):
        return [signal("provider_spend", "UNKNOWN")]
    try:
        stamp = datetime.fromisoformat(report["observed_at_utc"]).astimezone(timezone.utc)
        if stamp.strftime("%Y-%m") != report["billing_month_utc"]:
            raise ValueError()
        budget, used = amount(report["budget"]), amount(report["spend_to_date"])
        if budget <= 0:
            raise ValueError()
    except (ValueError, TypeError, OverflowError):
        return [signal("provider_spend", "UNKNOWN")]
    severity = ("CRITICAL" if used * 10 >= budget * 9 else
                "WARNING" if used * 10 >= budget * 7 else "BELOW_THRESHOLD")
    return [signal("provider_spend", severity, currency=report["currency"],
                   budget=str(budget), spend_to_date=str(used), budget_reached=used >= budget)]


def evaluate(*, connection=None, cache=None, storage=None, api=None,
             api_window_end=None, spend=None, now=None):
    now = now or datetime.now(timezone.utc)
    rows = [
        *connection_signals(connection, now),
        *cache_signals(cache, now),
        *storage_signals(storage, now),
        *api_signals(api, api_window_end, now),
        *spend_signals(spend, now),
    ]
    counts = {level: sum(row["severity"] == level for row in rows)
              for level in ("CRITICAL", "WARNING", "UNKNOWN", "BELOW_THRESHOLD")}
    return {
        "evaluated_at_utc": now.isoformat(),
        "status": "REVIEW_REQUIRED" if counts["CRITICAL"] or counts["WARNING"] else
                  "INCOMPLETE_EVIDENCE" if counts["UNKNOWN"] else "BELOW_THRESHOLDS_ONLY",
        "severity_counts": counts,
        "signals": rows,
        "scope": "offline_advisory_operator_supplied_reports",
        "not_certified": ["live_alert_delivery", "same_instance_or_environment",
                          "complete_traffic_or_provider_billing", "production_slo",
                          "security_or_release_readiness"],
    }


def read_report(path):
    if path is None:
        return None
    with open(path, "rb") as stream:
        raw = stream.read(MAX_FILE_BYTES + 1)
    if len(raw) > MAX_FILE_BYTES:
        raise ValueError("Report too large.")
    return json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique_object)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("connection", "cache", "storage", "api", "spend"):
        parser.add_argument("--" + name, help="Sanitized local JSON report")
    parser.add_argument("--api-window-end", help="Operator-attested offset-aware ISO timestamp")
    args = parser.parse_args(argv)
    try:
        result = evaluate(
            **{name: read_report(getattr(args, name))
               for name in ("connection", "cache", "storage", "api", "spend")},
            api_window_end=args.api_window_end,
        )
    except (OSError, ValueError, TypeError, RecursionError, OverflowError):
        print("Operational report unavailable; review sanitized input files.", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2, allow_nan=False))
    # Alert severity is not a release gate or a process crash.
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
