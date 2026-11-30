"""Profile one fixed synthetic workload in a fresh, isolated Linux container.

No Django, DB, Redis, network, arbitrary commands, host mounts or provider
queries. Measure process and visible cgroup counters, not production usage.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
CGROUP = Path("/sys/fs/cgroup")
MAX_COUNTER = 2**63 - 1
TIMEOUT_SECONDS = 120

WORKLOADS = {
    "runtime": (
        "node", "--experimental-loader", "./tests/extensionless-loader.mjs",
        "scripts/keop_runtime_benchmark.mjs",
    ),
    "memory": (
        sys.executable, "-B", "-c",
        "from backend.operations.keop_memory_growth import synthetic_matrix; "
        "assert len(synthetic_matrix()) == 9",
    ),
}


def counter(value):
    if (not isinstance(value, str) or not value.isascii()
            or not value.isdecimal() or len(value) > 19):
        return None
    number = int(value)
    return number if number <= MAX_COUNTER else None


def parse_cpu_max(value):
    parts = value.split() if isinstance(value, str) else []
    if len(parts) != 2:
        return {"quota_us": None, "period_us": None, "quota_cpu_equivalents": None,
                "quota_status": "unknown"}
    period = counter(parts[1])
    quota = counter(parts[0])
    valid_period = period is not None and period > 0
    if valid_period and parts[0] == "max":
        return {"quota_us": None, "period_us": period, "quota_cpu_equivalents": None,
                "quota_status": "unlimited_at_visible_level"}
    if valid_period and quota is not None and quota > 0:
        return {"quota_us": quota, "period_us": period, "quota_cpu_equivalents": quota / period,
                "quota_status": "limited"}
    return {"quota_us": None, "period_us": None, "quota_cpu_equivalents": None,
            "quota_status": "unknown"}


def parse_memory_max(value):
    if value == "max":
        return {"bytes": None, "status": "unlimited_at_visible_level"}
    size = counter(value)
    return {"bytes": size, "status": "limited" if size is not None else "unknown"}


def parse_fields(text, allowed):
    result = dict.fromkeys(allowed)
    seen = set()
    for line in (text or "").splitlines():
        parts = line.split()
        if len(parts) != 2 or parts[0] not in result:
            continue
        key, value = parts
        result[key] = None if key in seen else counter(value)
        seen.add(key)
    return result


def read_small(path):
    try:
        with path.open("r", encoding="ascii") as stream:
            value = stream.read(16385)
        return value.strip() if len(value) <= 16384 else None
    except (OSError, UnicodeError):
        return None


def cgroup_snapshot(read=read_small):
    # Only interpret the root of a private unified cgroup namespace. Do
    # not guess an ancestor or traverse a host cgroup path. An ancestor
    # can impose additional limits not visible inside this namespace.
    membership = read(Path("/proc/self/cgroup"))
    if membership != "0::/" or read(CGROUP / "cgroup.controllers") is None:
        return {"scope": "unavailable_or_nonroot_v2"}
    memory_events = parse_fields(
        read(CGROUP / "memory.events"), ("low", "high", "max", "oom", "oom_kill"),
    )
    cpu = parse_fields(
        read(CGROUP / "cpu.stat"), ("usage_usec", "user_usec", "system_usec",
                                   "nr_periods", "nr_throttled", "throttled_usec"),
    )
    return {
        "scope": "visible_cgroup_v2_root",
        "cpu_max": parse_cpu_max(read(CGROUP / "cpu.max")),
        "memory_max": parse_memory_max(read(CGROUP / "memory.max")),
        "memory_current_bytes": counter(read(CGROUP / "memory.current")),
        "memory_peak_bytes": counter(read(CGROUP / "memory.peak")),
        "cpu_cumulative": cpu,
        "memory_events_cumulative": memory_events,
    }


def counter_delta(before, after):
    return {
        key: (value - before[key] if value is not None and before.get(key) is not None
              and value >= before[key] else None)
        for key, value in after.items()
    }


def cgroup_delta(before, after):
    if before.get("scope") != "visible_cgroup_v2_root" or after.get("scope") != before["scope"]:
        return None
    if (before["cpu_max"] != after["cpu_max"] or before["memory_max"] != after["memory_max"]):
        return None
    return {
        "cpu": counter_delta(before["cpu_cumulative"], after["cpu_cumulative"]),
        "memory_events": counter_delta(before["memory_events_cumulative"], after["memory_events_cumulative"]),
    }


def profile(workload):
    if sys.platform != "linux":
        raise ValueError("Run inside the verified Linux Docker image.")
    # RUSAGE_CHILDREN.ru_maxrss is a lifetime maximum of reaped children,
    # not a subtractable counter. Use a fresh profiler process per workload,
    # launching exactly one direct workload command, not a shared test loop.
    import resource
    before = cgroup_snapshot()
    start_usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    if start_usage.ru_maxrss != 0:
        raise ValueError("Use a fresh process for each workload.")
    started = perf_counter()
    status = None
    timed_out = False
    try:
        completed = subprocess.run(
            WORKLOADS[workload], cwd=ROOT, check=False,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=TIMEOUT_SECONDS,
        )
        status = completed.returncode
    except subprocess.TimeoutExpired:
        timed_out = True
    elapsed = max(0.0, perf_counter() - started)
    end_usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    after = cgroup_snapshot()
    delta = cgroup_delta(before, after)
    user_cpu = max(0.0, end_usage.ru_utime - start_usage.ru_utime)
    system_cpu = max(0.0, end_usage.ru_stime - start_usage.ru_stime)
    try:
        affinity = len(os.sched_getaffinity(0))
    except (OSError, AttributeError):
        affinity = None
    oom_kills = delta["memory_events"].get("oom_kill") if delta is not None else None
    return {
        "status": "PASS_SYNTHETIC_RESOURCE_SAMPLE" if status == 0 and not oom_kills else "FAIL",
        "workload": workload,
        "scope": "fresh Linux process and visible container cgroup; not production service capacity",
        "python_version": ".".join(map(str, sys.version_info[:3])),
        "logical_cpus_visible": os.cpu_count(),
        "affinity_logical_cpus": affinity,
        "workload_exit_code": status, "timed_out": timed_out,
        "elapsed_seconds": round(elapsed, 6),
        "child_user_cpu_seconds": round(user_cpu, 6),
        "child_system_cpu_seconds": round(system_cpu, 6),
        "child_cpu_equivalents": round((user_cpu + system_cpu) / elapsed, 6) if elapsed > 0 else None,
        "largest_reaped_child_peak_rss_bytes": end_usage.ru_maxrss * 1024,
        "cgroup_before": before, "cgroup_after": after, "cgroup_counter_delta": delta,
        "not_measured": ["django_worker_rss", "postgres_cpu_ram", "redis_cpu_ram",
                         "browser_memory", "production_concurrency", "provider_billing"],
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workload", required=True, choices=tuple(WORKLOADS))
    args = parser.parse_args(argv)
    try:
        result = profile(args.workload)
    except (OSError, ValueError, KeyError, OverflowError):
        print("Resource profile unavailable; use a fresh verified Linux Docker image.", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2, allow_nan=False))
    return 0 if result["status"] == "PASS_SYNTHETIC_RESOURCE_SAMPLE" else 1


if __name__ == "__main__":
    raise SystemExit(main())
