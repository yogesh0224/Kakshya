# KEOP — recurring timetable poll candidate filtering

2026-11-28 | #252 / #249

Repeated same-day lobby/Today calls previously loaded enabled weekly rules and
templates, checked skip status per applicable rule, acquired a classroom lock
and checked whether a dated shift already existed. Coordinator diagnostics
also checked skips and materialization individually.

The shared candidate query uses two correlated NOT EXISTS predicates on
routine/date keys, excluding any dated shift regardless of status, and explicit
skips. Already-recorded or skipped days need no template prefetch or classroom
lock in ensure_weekly_day. Remaining candidates retain weekday checks, the
original skip check, classroom lock, in-lock occurrence recheck, teacher/room/
class eligibility, overlap checks, creation and IntegrityError recovery. The
diagnostic path is read-only and uses the same candidate filter. Like any read
snapshot, concurrent changes may only become visible on the next poll; the
filter is not a concurrency guarantee. No database migrations or indexes are
added. Existing uniqueness constraints cover routine/date.

For a fully materialized scoped day, target: one candidate SQL statement in
each helper, rather than per-rule skip queries, transactions/locks and shift
existence queries. SQL engine still evaluates correlated predicates; this is
a round-trip/lock reduction, not a claim of constant database work. New
occurrence creation retains its existing cost. Actual PostgreSQL query plan,
latency, locks and savings are unmeasured.

Two Django tests specify the one-query target for materialized/cancelled and
skipped days; they require an isolated test database and must NOT be run under
the current owner instruction. Frontend source guard checks filter and locked
recheck. Owner: use no_db_verify.py and npm run check, and inspect ordinary
existing lobby/Today behavior only. Backend executable/query-count and
concurrency evidence remains pending; do not claim verified release readiness.
