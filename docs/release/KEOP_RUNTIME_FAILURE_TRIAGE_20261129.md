# KEOP disposable runtime first failure triage

Application d6a5786: owner local Docker PostgreSQL 16, Redis 7.
583 tests ran in 961.260s, 14 failures, 48 errors, one CI-only metrics skip.
Django checks and migrations succeeded; test DB destroyed. Independent
Redis workers 400, 400, 429, different IP 400 — PASS.
Release HOLD, do not merge.

First corrective slice:
- Weekly routine editing locks only the routine row when joining nullable
  relations (PostgreSQL rejects FOR UPDATE on nullable outer joins).
- Include session_id in the annotation batch's selected fields so Django's
  reverse FK manager does not lazy-load it for every row.
- Supply unique synthetic emails in three test classes, restore omitted
  idle-transfer launch helper, preserve fixed clocks in affected lobby
  and recovery requests, avoid double-closing a streamed test response.
- Align early coordinator launch test with existing same-day preparation
  contract; verify early QR denial and expired launch rejection.
- Use explicit fresh visit key for filtered restoration test (same identity
  rules as current client); do not allow rebinding a prior key.
- Warm authenticated session before existing 5-query steady-state budgets;
  do not raise budgets. Read-only audit permits Django PostgreSQL SELECT
  cursor declarations, still requires enforced read-only transaction.
- These are targeted fixes inferred from exact logs/source, not yet proven.
  Re-run affected classes first in same disposable Docker network; full
  suite, browser and backup restore remain required. The metrics skip is
  explicit; do not pretend GITHUB_ACTIONS=true on the local host.
