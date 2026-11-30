# KEOP Phase 2.1 — current-database measurement (#249)

Starting app candidate 8a99e1bcf8441787d33231780fc1c56134b2a124 (596 frontend/25 standalone Python PASS), documentation reconciliation f35d8cc5470503c32461d8f3b1a47a67ef704d4f. Release HOLD. No new database, migration, fixtures, test runner against persistent DB, cache reset, storage operation, deployment or hosted CI.

Existing infrastructure and API timing reports remain the first baseline, not duplicated. Prior synthetic 26-lesson figures in #249 are historical, not local or production measurements. New management command keop_database_baseline estimates query shapes on actual stored Class Memory distributions. It requires DEBUG PostgreSQL, loopback/empty configured host, explicit local confirmation and top-level transaction. These checks cannot detect a tunnel or prove instance identity: owner must verify target independently. PostgreSQL enforces REPEATABLE READ READ ONLY; 5s per statement and 1s lock timeout. No EXPLAIN ANALYZE, ANALYZE, VACUUM, stats reset, ORM mutation or HTTP requests. Error returns no partial output. The aggregate counts may scan the history table; use once during quiet local activity, not as a polling endpoint.

From the current Windows CMD checkout and intended local Python/Django environment:

    python backend\manage.py migrate --check
    echo %ERRORLEVEL%
    python backend\manage.py keop_infrastructure_report --postgres
    python backend\manage.py keop_database_baseline --confirm-local

Stop before the reports if the migration check is nonzero or the DB target is uncertain. No migrate. No database/user/host, row IDs, lesson title, raw query/plan conditions or file names are printed. Share only the aggregate JSON and migration exit code.

The largest class is chosen by recorded memory count (tie resolved by internal class ID). Largest teacher history is within that class, not across the entire database. Count includes recorded history regardless of active membership and is not an authorization decision. Sample newest at most 100 snapshots by created_at/id, pg_column_size reports stored datum sizes (possibly compressed/toasted), not JSON wire bytes, file bytes, billing size or full relation size. Empty history returns zero counts, null sizes and no plans. EXPLAIN only returns root node, estimated rows/width/cost for full teacher history SELECT, first 20 teacher summaries and student snapshot scan approximating current query shapes. No execution timing, buffer statistics or HTTP SQL count is implied; planner cost is not milliseconds. Small data/old stats can mislead; do not add indexes on this alone.

Five standalone mock tests are in the Docker allowlist. Expected 30 standalone Python and unchanged 596 frontend tests. Actual PostgreSQL command requires owner runtime verification; no DB access from reviewer. Compare current aggregate distribution and existing infrastructure report, then use fixed-window sanitized API timing logs if enabled. The existing summary CLI reports p50/p95/p99 for >=20 samples (p99 at n=20 is effectively maximum); collect larger comparable samples and distinguish server elapsed from transfer/render. Do not turn telemetry on in production without owner approval. Later measured query-count/visibility regressions need isolated database acceptance; no invented p95, cost savings, indexes or new caching. Keep #249 open.
