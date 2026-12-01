"""Fixed offline packaged Gunicorn probe; no real API data or database."""
from concurrent.futures import ThreadPoolExecutor
import http.client
import json
import math
from pathlib import Path
import re
import statistics
import subprocess
import sys
import time

WAVES = (1, 4)
REQUESTS = 40
MIB = 1024 ** 2


def rss_bytes(text):
    matches = re.findall(r"^VmRSS:\s+([0-9]+)\s+kB$", text, flags=re.MULTILINE)
    if len(matches) != 1 or not 0 < int(matches[0]) < 2**53 // 1024:
        raise ValueError("RSS unavailable.")
    return int(matches[0]) * 1024


def one_child(text):
    values = text.split()
    if len(values) != 1 or not values[0].isascii() or not values[0].isdecimal():
        raise ValueError("Expected one worker.")
    child = int(values[0])
    if child <= 1:
        raise ValueError("Invalid worker identity.")
    return child


def sample_processes(master, expected_worker=None):
    child = one_child(Path(f"/proc/{master}/task/{master}/children").read_text(encoding="ascii"))
    if expected_worker is not None and child != expected_worker:
        raise ValueError("Worker changed during measurement.")
    return child, rss_bytes(Path(f"/proc/{master}/status").read_text(encoding="ascii")), rss_bytes(
        Path(f"/proc/{child}/status").read_text(encoding="ascii"))


def wave_metrics(latencies, wall_seconds, concurrency):
    if (concurrency not in WAVES or len(latencies) != REQUESTS
            or not math.isfinite(wall_seconds) or wall_seconds <= 0
            or any(not math.isfinite(x) or x < 0 for x in latencies)):
        raise ValueError("Invalid latency sample.")
    ordered = sorted(latencies)
    return {
        "concurrent_clients": concurrency, "successful_requests": len(ordered),
        "wall_seconds": round(wall_seconds, 6),
        "requests_per_second": round(len(ordered) / wall_seconds, 3),
        "p50_ms": round(statistics.median(ordered) * 1000, 3),
        "p95_ms": round(ordered[math.ceil(len(ordered) * .95) - 1] * 1000, 3),
        "max_ms": round(ordered[-1] * 1000, 3),
    }


def local_cgroup():
    # Interpret only a private unified cgroup, never an ancestor or host.
    if Path("/proc/self/cgroup").read_text(encoding="ascii").strip() != "0::/":
        raise ValueError("Require private cgroup v2 namespace.")
    root = Path("/sys/fs/cgroup")
    memory = int((root / "memory.max").read_text(encoding="ascii").strip())
    quota, period = map(int, (root / "cpu.max").read_text(encoding="ascii").split())
    if memory != 512 * MIB or quota <= 0 or period <= 0 or quota != period:
        raise ValueError("Require fixed 512 MiB and one CPU probe limits.")
    return root


def read_cgroup(root):
    events = {}
    for line in (root / "memory.events").read_text(encoding="ascii").splitlines():
        key, value = line.split()
        if key in ("oom", "oom_kill"):
            events[key] = int(value)
    if set(events) != {"oom", "oom_kill"}:
        raise ValueError("OOM counters unavailable.")
    peak = int((root / "memory.peak").read_text(encoding="ascii").strip())
    if peak <= 0:
        raise ValueError("Memory peak unavailable.")
    return events, peak


def profile():
    from backend_smoke import request, synthetic_environment
    # Operator invocation must use --network none, no host mounts/ports.
    root = local_cgroup()
    env = synthetic_environment()
    before_events, _ = read_cgroup(root)
    start = time.monotonic()
    process = subprocess.Popen([sys.executable, "/app/backend_entrypoint.py"],
                               cwd="/app", env=env, stdin=subprocess.DEVNULL,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        deadline = start + 30
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise RuntimeError("Server exited.")
            try:
                status, _, body = request("/healthz")
                if status == 200 and b'"alive"' in body:
                    break
            except (OSError, http.client.HTTPException):
                pass
            time.sleep(.1)
        else:
            raise RuntimeError("Startup probe failed.")
        startup = time.monotonic() - start
        worker, master_idle, worker_idle = sample_processes(process.pid)
        master_max, worker_max = master_idle, worker_idle
        waves = []

        def measure(index):
            path = "/healthz" if index % 2 == 0 else "/static/admin/css/base.css"
            began = time.monotonic()
            status, content_type, body = request(path, secure=True)
            elapsed = time.monotonic() - began
            if status != 200 or not body:
                raise RuntimeError("Unexpected response.")
            if index % 2 == 0 and b'"alive"' not in body:
                raise RuntimeError("Unexpected liveness response.")
            if index % 2 and (not content_type or "text/css" not in content_type):
                raise RuntimeError("Unexpected static response.")
            return elapsed

        for concurrency in WAVES:
            started = time.monotonic()
            latencies = []
            with ThreadPoolExecutor(max_workers=concurrency) as pool:
                for offset in range(0, REQUESTS, concurrency):
                    latencies.extend(pool.map(measure, range(offset, offset + concurrency)))
                    if process.poll() is not None:
                        raise RuntimeError("Server exited during measurement.")
                    _, master_rss, worker_rss = sample_processes(process.pid, worker)
                    master_max = max(master_max, master_rss)
                    worker_max = max(worker_max, worker_rss)
            waves.append(wave_metrics(latencies, time.monotonic() - started, concurrency))
        after_events, cgroup_peak = read_cgroup(root)
        if after_events != before_events:
            raise RuntimeError("OOM counters changed.")
        return {
            "status": "PASS_OFFLINE_WORKER_SAMPLE_ONLY",
            "scope": "one packaged sync Gunicorn worker; synthetic liveness and static CSS only",
            "workers": 1, "threads_per_worker": 1,
            "cpu_limit": 1, "memory_limit_bytes": 512 * MIB,
            "startup_seconds": round(startup, 6),
            "worker_idle_sample_rss_bytes": worker_idle,
            "worker_max_sampled_rss_bytes": worker_max,
            "master_idle_sample_rss_bytes": master_idle,
            "master_max_sampled_rss_bytes": master_max,
            "container_cgroup_peak_bytes": cgroup_peak,
            "oom_event_delta": 0, "waves": waves, "release_status": "HOLD",
            "not_measured": ["authenticated_api", "uploads_and_previews", "lesson_checkpoint",
                             "database_connections", "redis", "browser", "production_throughput",
                             "true_peak_worker_rss", "provider_billing"],
        }
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def main():
    try:
        print(json.dumps(profile(), indent=2, allow_nan=False))
        return 0
    except Exception:
        print("HOLD: offline worker sample unavailable; check fixed limits and packaged backend.", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
