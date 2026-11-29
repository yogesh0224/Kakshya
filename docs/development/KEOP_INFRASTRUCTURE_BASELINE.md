# KEOP — infrastructure baseline and cost decision gates

2026-11-29 | #252 / #251 / #295

Repository facts: PostgreSQL connection max age 60 seconds; shared Redis
configured when supplied (required for non-debug classroom lobby); default
local memory otherwise. Original files use local or optional private S3.
Sanitized route-template API timing exists and is opt-in. Repository alone
does not identify deployed replica/worker/thread counts, CPU/RSS, Redis
capacity or eviction policy, object-provider bills, or backup retention.

## Owner baseline (no new DB)

    python backend\manage.py keop_infrastructure_report

Default mode reads allowlisted configuration only, no DB cursor or Redis
connection. After verifying the existing intended local PostgreSQL settings:

    python backend\manage.py keop_infrastructure_report --postgres

Two fixed SELECTs read current DB size, cluster connection ceiling, current
database connection count, cumulative transactions, buffer activity, temporary
files/bytes, deadlocks and stats-reset timestamp, plus physical relation size
(including indexes/TOAST) and estimated live/dead rows grouped by app prefix.
Other user tables in the current database are grouped as other; no table names,
database name, user, host, credentials, cache URLs, SQL text or row data are
printed. No cache scan, stats reset, ANALYZE, VACUUM, migrations or writes.
Relation size reads incur catalog/filesystem work; not a high-frequency poll.

The reported DB connections include the diagnostic connection and are not
cluster-wide utilization. Cluster max_connections is not a per-service
budget. Total relation bytes are not provider volume, WAL, backups, replica
or billing size. Stats counters are cumulative, approximate/asynchronously
updated and not attributed to Kakshya HTTP requests. Compare two reports
from the SAME verified instance and fixed workload interval; do not subtract
across a reset, restart with counter loss, or counter decrease. A reset
timestamp alone cannot establish instance identity. Report calls themselves
contribute slight database activity. No live Redis/provider measurements.

## Decisions before changing hosting

Use existing opt-in sanitized API timing on a controlled window, summarized
by backend/kakshya/api_timing_summary.py. Collect actual provider CPU/RSS,
replicas, worker/thread configuration, connection high-water, Redis memory
and eviction counters, storage/egress and backup size separately. Never
reduce Redis capacity or weaken distributed security throttles for a
speculative saving. Establish worker/connection budget from measured
concurrency; a synchronous worker thread can maintain its own DB connection.
Do not change max age or worker counts until observed connection pressure,
latency and error rate support it. Budget object operations and derived bytes
separately. Compare identical workloads, including classroom handoff,
PDF/PPTX and student replay.

All three server-side experiments remain disabled. Owner has confirmed
local checks, not isolated end-to-end acceptance or measured net benefit.
No deployment or provider changes. Four mock-only SimpleTestCase tests:

    python backend\manage.py test operations.test_keop_infrastructure_report.InfrastructureReportTests -v 2
    python scripts\no_db_verify.py
    npm run check

No new database, branch, worktree or migration.
