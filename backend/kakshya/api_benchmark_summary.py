"""Offline, bounded summary of enriched Kakshya API telemetry.

Run from repo root: python -m backend.kakshya.api_benchmark_summary < window.log
No Django import, network, database access, raw log output or writes.
"""
from collections import defaultdict
import json
import math
import sys

from .api_benchmark import WORKLOADS, MEDIA_READ_ROUTES

MARKER = "kakshya_api_request "
MAX_LINES = 100000
MAX_LINE_CHARS = 65536
METHODS = frozenset({"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "OTHER"})


def finite_number(value):
    # Avoid unbounded integers and bool coercion from malformed logs.
    return type(value) in (int, float) and 0 <= value <= 10**15 and math.isfinite(value)


def parse_event(line):
    if len(line) > MAX_LINE_CHARS:
        return None
    _, marker, raw = line.partition(MARKER)
    if not marker:
        return None
    try:
        event = json.loads(raw)
    except (ValueError, TypeError, RecursionError):
        return None
    if not isinstance(event, dict) or event.get("event") != "api_request":
        return None
    method, workload = event.get("method"), event.get("workload")
    status, duration = event.get("status"), event.get("duration_ms")
    if (not isinstance(method, str) or method not in METHODS
            or not isinstance(workload, str) or workload not in WORKLOADS
            or type(status) is not int or not 100 <= status <= 599
            or not finite_number(duration)):
        return None
    body = event.get("response_body_bytes")
    calls = event.get("sql_execute_calls")
    sql_ms = event.get("sql_execute_ms")
    if body is not None and (type(body) is not int or not finite_number(body)):
        return None
    if (calls is None) != (sql_ms is None):
        return None
    if calls is not None and (type(calls) is not int or not finite_number(calls)
                              or not finite_number(sql_ms)):
        return None
    declared = event.get("declared_stream_bytes")
    if declared is not None and (
        type(declared) is not int or not finite_number(declared) or
        body is not None or method != "GET" or not 200 <= status < 300 or
        workload not in MEDIA_READ_ROUTES.values()
    ):
        return None
    return method, workload, status, duration, body, calls, sql_ms, declared


def quantile(values, percentile, minimum):
    if len(values) < minimum:
        return None
    return sorted(values)[math.ceil(len(values) * percentile / 100) - 1]


def measure(values, *, latency=False):
    return {
        "samples": len(values),
        "min": min(values) if values else None,
        "max": max(values) if values else None,
        "p50": quantile(values, 50, 20),
        "p95": quantile(values, 95, 20),
        **({"p99": quantile(values, 99, 100)} if latency else {}),
    }


def summarize(lines):
    groups = defaultdict(list)
    scanned = accepted = 0
    for line in lines:
        scanned += 1
        if scanned > MAX_LINES:
            raise ValueError("Window too large; select a smaller observation window.")
        event = parse_event(line)
        if event is not None:
            method, workload, *sample = event
            groups[method, workload].append(sample)
            accepted += 1
    rows = []
    for (method, workload), samples in sorted(groups.items()):
        success = [row for row in samples if 200 <= row[0] < 300]
        total = len(samples)
        count_4xx = sum(400 <= row[0] < 500 for row in samples)
        count_5xx = sum(500 <= row[0] < 600 for row in samples)
        bodies = [row[2] for row in success if row[2] is not None]
        queries = [row[3] for row in success if row[3] is not None]
        sql_times = [row[4] for row in success if row[4] is not None]
        declared = [row[5] for row in success if row[5] is not None]
        rows.append({
            "method": method,
            "workload": workload,
            "requests": total,
            "success_2xx": len(success),
            "client_errors_4xx": count_4xx,
            "rate_limited_429": sum(row[0] == 429 for row in samples),
            "server_errors_5xx": count_5xx,
            "other_status": total - len(success) - count_4xx - count_5xx,
            "server_error_pct": round(100 * count_5xx / total, 2),
            "successful_server_ms": measure([row[1] for row in success], latency=True),
            "successful_buffered_body_bytes": measure(bodies),
            "successful_buffered_body_total_bytes": sum(bodies) if bodies else None,
            "successful_declared_stream_bytes": measure(declared),
            "successful_declared_stream_total_bytes": sum(declared) if declared else None,
            "successful_responses_without_size": len(success) - len(bodies) - len(declared),
            "successful_default_db_execute_calls": measure(queries),
            "successful_default_db_execute_ms": measure(sql_times, latency=True),
        })
    return {
        "format_version": 2,
        "size_scope": "Buffered response lengths and declared streaming lengths, not actual transmitted bytes or billing.",
        "lines_scanned": scanned,
        "enriched_events_accepted": accepted,
        "lines_not_accepted": scanned - accepted,
        "percentiles": "nearest_rank; p50/p95 require 20 samples; p99 requires 100",
        "workloads": rows,
    }


def bounded_lines(stream):
    """Read a capped physical line without allocating an unlimited log record.

    Oversized lines fail the window rather than admitting a partial record
    or silently dropping a possible error sample.
    """
    while True:
        line = stream.readline(MAX_LINE_CHARS + 1)
        if not line:
            return
        if len(line) > MAX_LINE_CHARS:
            raise ValueError("Log line exceeds observation bound.")
        yield line


def main():
    try:
        report = summarize(bounded_lines(sys.stdin))
    except (ValueError, OSError, UnicodeError):
        print("Benchmark summary unavailable; use a smaller readable log window.", file=sys.stderr)
        return 1
    if not report["enriched_events_accepted"]:
        print("No enriched benchmark records found; collect a window on the new candidate.", file=sys.stderr)
        return 1
    print(json.dumps(report, indent=2, allow_nan=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
