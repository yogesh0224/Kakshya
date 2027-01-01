"""Opt-in, single-run probes. Emit bounded aggregates to a node_exporter textfile."""
import argparse
from datetime import datetime, timezone
import http.client
import json
import math
import os
from pathlib import Path
import sys
import tempfile
import time
from urllib.parse import urlsplit

from backend.kakshya.api_benchmark import workload_label
from backend.kakshya.api_timing_summary import MARKER, nearest_rank, parse_event
from backend.operations.keop_connection_budget import collect
from scripts.keop_backup_archive import watchdog
from scripts.keop_backup_seal import BackupFailure

SAVE_LABELS = frozenset({
    "board_checkpoint", "board_memory_finish", "personal_stage_write",
    "personal_annotations_write", "personal_moment_write", "personal_session_finish",
})
INDEPENDENT = "/api/classroom-access/independent/<uuid:shift_id>/teaching/memory/"
PROBES = ("web", "postgres", "api", "resources", "backup")
WINDOW = 300


def web(origin):
    url = urlsplit(origin)
    if (url.scheme != "https" or not url.hostname or url.username is not None
            or url.path not in ("", "/") or url.query or url.fragment):
        raise ValueError("Expected HTTPS origin")
    conn = http.client.HTTPSConnection(url.hostname, url.port or 443, timeout=4)
    try:
        conn.request("GET", "/healthz", headers={"Accept": "application/json"})
        response = conn.getresponse()
        body = response.read(1025)
        if response.status != 200 or len(body) > 1024 or json.loads(body) != {"status": "alive"}:
            return ["web_unavailable"], {}
        return [], {}
    finally:
        conn.close()


def postgres():
    import psycopg
    # A dedicated libpq service file supplies the private connection settings.
    with psycopg.connect(service="kakshya_monitor", connect_timeout=4, autocommit=True,
                         options="-c default_transaction_read_only=on -c statement_timeout=4000") as db:
        with db.cursor() as cursor:
            report = collect(cursor)
    ratio = report["observed_cluster_client_backends"] / report["ordinary_connection_ceiling"]
    return (["connection_pressure"] if ratio >= .85 else []), {"connection_ratio": ratio}


def api(lines, now):
    durations = []
    errors = saves = conflicts = invalid = total = 0
    for line in lines:
        total += len(line)
        if total > 32 * 1024**2 or len(line) > 16384:
            raise ValueError("Input budget exceeded")
        if MARKER not in line:
            continue
        try:
            stamp = datetime.strptime(line[:23], "%Y-%m-%d %H:%M:%S,%f").replace(tzinfo=timezone.utc)
            age = (now - stamp).total_seconds()
            if age >= WINDOW:
                continue
            if age < 0:
                raise ValueError("Clock skew")
            method, route, status, duration = parse_event(line)
        except (ValueError, TypeError, OverflowError, RecursionError):
            invalid += 1
            continue
        durations.append(duration)
        errors += status >= 500
        save = workload_label(method, route) in SAVE_LABELS or (
            method == "POST" and route in (INDEPENDENT, INDEPENDENT + "finish/"))
        if save:
            conflicts += status == 409
            saves += status >= 500
    count = len(durations)
    stats = {"requests": count, "errors": errors, "save_errors": saves,
             "save_conflicts": conflicts, "invalid_events": invalid}
    alerts = []
    if invalid:
        alerts.append("invalid_telemetry")
    if not count:
        alerts.append("no_api_samples")
    if saves:
        alerts.append("lesson_save_failed")
    if conflicts >= 3:
        alerts.append("repeated_save_conflicts")
    if errors >= 3 and errors * 100 >= count * 5:
        alerts.append("api_errors")
    if count >= 20:
        stats["p95_ms"] = nearest_rank(sorted(durations), 95)
        if stats["p95_ms"] >= 2000:
            alerts.append("slow_api")
    return alerts, stats


def usage(root):
    fields = dict(line.split() for line in (root / "cpu.stat").read_text().splitlines())
    return int(fields["usage_usec"])


def resources(root):
    # cgroup v2 quotas, measured within the application container.
    quota, period = (root / "cpu.max").read_text().split()
    limit = (root / "memory.max").read_text().strip()
    stats, alerts = {}, []
    if limit != "max":
        used = int((root / "memory.current").read_text())
        if used < 0 or int(limit) <= 0:
            raise ValueError("Invalid memory counter")
        stats["memory_ratio"] = used / int(limit)
        if stats["memory_ratio"] >= .90:
            alerts.append("memory_pressure")
    else:
        alerts.append("memory_limit_unknown")
    if quota != "max":
        if min(int(quota), int(period)) <= 0:
            raise ValueError("Invalid CPU quota")
        before = usage(root)
        start = time.monotonic()
        time.sleep(1)
        delta = usage(root) - before
        elapsed = time.monotonic() - start
        if before < 0 or delta < 0 or elapsed <= 0:
            raise ValueError("Invalid CPU counter")
        stats["cpu_ratio"] = delta * int(period) / (elapsed * 1_000_000 * int(quota))
        if stats["cpu_ratio"] >= .90:
            alerts.append("cpu_pressure")
    else:
        alerts.append("cpu_limit_unknown")
    return alerts, stats


def backup(path, digest, now):
    try:
        result = watchdog(path, digest, now=now)
    except BackupFailure as exc:
        if str(exc) == "LAST_AUDIT_FAILED":
            return ["backup_audit_failed"], {}
        return ["backup_unverified"], {}
    return [], {"audit_age_seconds": result["age_seconds"]}


def run(args, now):
    if args.probe == "web":
        return web(args.origin)
    if args.probe == "postgres":
        return postgres()
    if args.probe == "resources":
        return resources(Path("/sys/fs/cgroup"))
    if args.probe == "backup":
        return backup(args.heartbeat, args.index_sha256, now)
    with args.log.open("r", encoding="utf-8") as stream:
        return api(iter(lambda: stream.readline(16385), ""), now)


def emit(directory, probe, now, alerts, stats):
    prefix = "kakshya_" + probe + "_"
    rows = [f'{prefix}checked_seconds {int(now.timestamp())}']
    for alert in alerts:
        rows.append(f'kakshya_issue{{probe="{probe}",reason="{alert}"}} 1')
    for key, value in sorted(stats.items()):
        if not math.isfinite(value):
            raise ValueError("Invalid reading")
        rows.append(f"{prefix}{key} {value}")
    with tempfile.NamedTemporaryFile(dir=directory, delete=False, mode="w") as tmp:
        path = Path(tmp.name)
        try:
            tmp.write("\n".join(rows) + "\n")
            tmp.flush()
            os.fchmod(tmp.fileno(), 0o640)
            tmp.close()
            os.replace(path, directory / (prefix + "monitor.prom"))
        finally:
            path.unlink(missing_ok=True)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--textfile-dir", type=Path, required=True)
    commands = parser.add_subparsers(dest="probe", required=True)
    commands.add_parser("web").add_argument("--origin", required=True)
    commands.add_parser("postgres")
    commands.add_parser("resources")
    commands.add_parser("api").add_argument("--log", type=Path, required=True)
    command = commands.add_parser("backup")
    command.add_argument("--heartbeat", type=Path, required=True)
    command.add_argument("--index-sha256", required=True)
    args = parser.parse_args(argv)
    now = datetime.now(timezone.utc)
    try:
        alerts, stats = run(args, now)
    except Exception:
        # Driver errors may embed DSNs, identifiers or private filesystem paths.
        alerts, stats = ["probe_failed"], {}
    try:
        emit(args.textfile_dir, args.probe, now, alerts, stats)
    except (OSError, ValueError, OverflowError):
        print('{"status":"OUTPUT_FAILED"}', file=sys.stderr)
        return 2
    print(json.dumps({"probe": args.probe, "alerts": alerts, "metrics": stats}))
    return 1 if alerts else 0


if __name__ == "__main__":
    sys.exit(main())
