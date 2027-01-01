# Monitoring pilot

Preparation only. The rehearsal uses a disposable database, mocked HTTPS, synthetic timing events, simulated cgroup readings, temporary audit records and promtool. No live delivery, public endpoints, new application middleware or production schedules are enabled.

## Deployment layout for a future pilot

Each command runs once. Use separate least-privilege jobs every minute with an external 20-second timeout, no overlapping runs and retries at the next interval. Keep Python imports rooted at the checkout. Use the existing backend dependencies. Give the job a private textfile directory readable by node_exporter (same group, files mode 0640). Use a different host for the public web probe so an application outage cannot stop its checks.

    python -m scripts.keop_monitor --textfile-dir "$METRICS" web --origin "$BACKEND_ORIGIN"
    python -m scripts.keop_monitor --textfile-dir "$METRICS" postgres
    python -m scripts.keop_monitor --textfile-dir "$METRICS" api --log "$TIMING_WINDOW"
    python -m scripts.keop_monitor --textfile-dir "$METRICS" resources
    python -m scripts.keop_monitor --textfile-dir "$METRICS" backup --heartbeat "$EXPECTED_SLOT" --index-sha256 "$TRUSTED_DIGEST"

- Web expects the backend HTTPS origin running the production URL configuration. It checks the exact /healthz response. It does not exercise sign-in, the frontend or database. A redirect, wrong body, certificate error or timeout must be investigated.
- PostgreSQL reads aggregate connection counts using the existing budget query. Configure a private libpq service named kakshya_monitor via PGSERVICEFILE. Use a dedicated read-only role and verified TLS for remote connections. Keep credentials in a protected password file. Never pass a database URL on the command line.
- API uses existing opt-in Django timing output. Supply a freshly rotated UTF-8 file containing the last five minutes of dedicated UTC log lines, with the native timestamp at the start of each line. Preserve milliseconds and the kakshya_api_request marker. Combine workers exactly once. Do not pipe general access logs or bodies. The input limit is 32 MiB in ASCII and 16,384 characters per line. The probe detects server responses, not offline edits or dropped replies. Idle periods and a stopped feed both give no samples.
- Resources reads the app container's own cgroup v2 files. CPU is a one-second usage sample divided by quota. Memory includes charged cache. A separate container will measure itself. If Railway does not expose these files or quotas, use platform metrics instead and adapt the corresponding rules before activation.
- Backup checks the existing archive audit heartbeat. Supply the expected slot path and current ledger digest from a trusted separate source. A missing, failed, mismatched or over-two-hour-old audit triggers an issue. A daily backup needs more frequent audits, for example hourly. This does not establish that a database can be restored. An unscheduled backup remains unverified.

## Alert routing and response

Scrape every 30 seconds. Load monitoring/kakshya.rules.yml in a dedicated Prometheus scope with one logical producer per probe. For multiple instances add expected-target and exporter up checks, since absent() detects loss of the entire series. Keep the monitor outside the failure domain. Use Alertmanager grouping by alertname, instance and reason and send resolved events to the on-call destination. Keep the route disabled until its owner tests both firing and resolution with synthetic data. No chat or email credentials belong in this project.

The command prints fixed JSON, replacing one .prom file atomically on each run. Exit 0 means no issues in the observed sample, 1 includes informational signals or a failed probe, and 2 means invalid invocation or output failure. Never treat an old file as current. Heartbeat rules cover stopped jobs and failed replacements.

| Initial condition | Response |
| --- | --- |
| One 5xx on a tracked lesson write | Check the last confirmed revision immediately. Preserve the teacher's local copy. Confirm commit status before retrying. |
| 3 save conflicts, or at least 3 API 5xx at 5% or more in 5 minutes | Check concurrent tabs, save receipts, current release and database waits. |
| API p95 at least 2 seconds with 20 samples | Compare timing by workload and class start times. |
| Database pressure at 85%, CPU or memory at 90% for 3 minutes | Inspect connection slots, long transactions, queueing and current app limits. |
| Web, database or backup unavailable | Verify the probe connection independently. Check the last successful release or trusted archive before intervening. |
| Missing or stale telemetry | Check job status, permissions, exporter, clock and log delivery. Quiet API periods are informational. |

Tune thresholds in staging. These thresholds are proposed defaults. Before turning on notifications, demonstrate that a synthetic incident reaches a person, clears correctly, and reveals no individual classroom information. Verify a missing monitor also reaches the recipient.
