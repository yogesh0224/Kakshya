"""Summarize sanitized Kakshya API timing lines from an existing log file.

Usage (from backend/): python -m kakshya.api_timing_summary < api.log
Does not contact a server, collect identifiers or modify a database.
"""

import argparse
from collections import defaultdict
import json
import math
import sys


MARKER = "kakshya_api_request "


def parse_event(line):
    """Ignore non-telemetry records and malformed records without raising."""
    _, marker, raw = line.partition(MARKER)
    if not marker:
        return None
    try:
        event = json.loads(raw)
    except (ValueError, TypeError):
        return None
    if not isinstance(event, dict) or event.get("event") != "api_request":
        return None

    method = event.get("method")
    route = event.get("route")
    status = event.get("status")
    duration = event.get("duration_ms")
    if (
        not isinstance(method, str)
        or method not in {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "OTHER"}
        or not isinstance(route, str)
        or (not route.startswith("/api/") and route != "<unmatched>")
        or isinstance(status, bool)
        or not isinstance(status, int)
        or not 100 <= status <= 599
        or isinstance(duration, bool)
        or not isinstance(duration, (int, float))
        or not math.isfinite(duration)
        or duration < 0
    ):
        return None
    return (method, route, status, duration)


def nearest_rank(values, percentile):
    """Return the nearest-rank percentile for a nonempty sorted sample."""
    return values[max(0, math.ceil(len(values) * percentile / 100) - 1)]


def summarize(lines, min_samples=20):
    """Group by method and route, suppress unreliable percentiles for small n."""
    if min_samples < 1:
        raise ValueError("min_samples must be positive")

    groups = defaultdict(list)
    for line in lines:
        event = parse_event(line)
        if event is not None:
            method, route, status, duration = event
            groups[(method, route)].append((status, duration))

    results = []
    for (method, route), samples in groups.items():
        values = sorted(duration for _, duration in samples)
        count = len(values)
        enough = count >= min_samples
        results.append({
            "method": method,
            "route": route,
            "count": count,
            "server_error_pct": round(100 * sum(status >= 500 for status, _ in samples) / count, 1),
            "p50_ms": nearest_rank(values, 50) if enough else None,
            "p95_ms": nearest_rank(values, 95) if enough else None,
            "p99_ms": nearest_rank(values, 99) if enough else None,
        })
    return sorted(results, key=lambda row: (-row["count"], row["route"], row["method"]))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--min-samples", type=int, default=20,
                        help="Minimum requests for percentile reporting (default: 20)")
    args = parser.parse_args(argv)
    if args.min_samples < 1:
        parser.error("--min-samples must be positive")

    rows = summarize(sys.stdin, min_samples=args.min_samples)
    if not rows:
        print("No valid Kakshya API timing records found.")
        return 0

    print("METHOD ROUTE COUNT 5XX% P50_MS P95_MS P99_MS")
    for row in rows:
        def displayed(value):
            return "-" if value is None else f"{value:.2f}"
        print(
            f"{row['method']} {row['route']} {row['count']} "
            f"{row['server_error_pct']:.1f} "
            f"{displayed(row['p50_ms'])} "
            f"{displayed(row['p95_ms'])} "
            f"{displayed(row['p99_ms'])}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
