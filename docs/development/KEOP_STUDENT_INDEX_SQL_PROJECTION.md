# KEOP — PostgreSQL student index projection

2026-11-29 | #252 / #249

Student index still fetched full JSON snapshots to count visible moments.
A PostgreSQL-only ORM projection now returns a compact JSON shape: string
timestamps, ordered resource ID references (exact original strings) and
truthy whiteboard presence markers. No ink or resource names. Non-string
resource IDs cannot match canonical UUID strings; malformed string IDs
are retained for the existing authorization rules. Preserve repeated visits
and Python truthiness for malformed legacy whiteboard IDs. No JSONPath lax
array coercion or use of native mutable moment rows as historical authority.

The new query selects only id/classroom/title/date plus the compact shape;
the existing per-batch resource authorization and shared visibility predicate
still run. No change to hidden-only filtering, latest/resume, order, calendar
completeness, response shape, teacher summary, or exact detail playback.
PostgreSQL still detoasts/inspects snapshot JSON; it avoids transferring
full ink to Django but is NOT a snapshot-free database I/O design. More
DB CPU from JSON projection may offset transfer savings.

Default OFF: KAKSHYA_STUDENT_INDEX_SQL_PROJECTION_ENABLED = False. SQLite
always uses the existing query. Do not enable until parity and isolated
database integration/permission/replay tests pass. No new schema/index.

Read-only owner diagnostic (verified existing PostgreSQL configuration):
    python backend\manage.py student_memory_projection_audit --max-memories 100

This compares both shapes from the same selected row against a reference
Python projection, counts mismatches and compact JSON bytes without exposing
identifiers or content. Cap 1–500, chunks of 5. This diagnostic intentionally
loads original JSON for comparison; not a production request benchmark.
Empty sample is not evidence. Reported bytes are estimates, not wire traffic
or physical disk. Two new database-free SimpleTestCase tests and one
PostgreSQL API parity test (requires disposable DB, do not run now).
Run only the named SimpleTestCase class for local tests:

    python backend\manage.py test teaching.test_memory_summary_performance.StudentMemoryIndexProjectionTests -v 2
    python scripts\no_db_verify.py
    npm run check

No migration, new worktree/database, PR/main merge or deployment.
Checkpoint gates remain disabled; benchmark output was not supplied so no
activation/cost conclusion is made.
