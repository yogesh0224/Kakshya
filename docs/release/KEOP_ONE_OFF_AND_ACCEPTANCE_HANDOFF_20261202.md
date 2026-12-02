# One-time shift concurrency and acceptance handoff

Owner reports 7f3b01980a8dc3c303fa982771779f90ecd962f4 source/frontend Docker verification succeeded; raw pass log not supplied.

One-time shift create/edit/cancel and legacy period creation reauthorize under institution lock after class/shift. Period creation refreshes teacher state. Creation detects overlapping absolute windows across local midnight, matching edit behavior. Challenge issuance uses class -> shift -> room or legacy lobby -> institution, then fresh clock, class availability and board authority before creating a challenge. Manual launch re-reads shift and room under class -> shift -> room -> institution locks, reauthorizes, rejects stale revision, validates current pairing. Cache publication follows audit insertion; cache and PostgreSQL remain different transactional systems (an outer rollback/commit failure cannot be claimed atomic with cache). Revision/session/date checks still govern use; no change to synchronous launch receipt semantics. Bulk day preview/launch is not an atomic exact-target transaction.

Two new frontend source tests plus strengthened existing guard; 11 isolated assertions passed. Three Django definitions added; Django and actual PostgreSQL execution pending. Expected standalone Python 222, frontend 704, Vite. Source audit is not proof of global deadlock freedom.

## Consolidated acceptance — exact candidate only

1. Existing checkout: git rev-parse HEAD, python -B scripts\docker_verify.py, python -B -m scripts.docker_backend_verify. Record exact candidate and full pass output separately. Backend verifier is offline package/startup smoke, not live DB.
2. Existing LOCAL PostgreSQL, privately confirm no production/tunnel and existing local cache. Run python backend\manage.py check and python backend\manage.py keop_local_acceptance --confirmed-local-postgres. No migrations or test runner against persistent DB. If coverage absent or findings occur, mark review/blocked. Do not disclose credentials.
3. Existing practice users and board only: repeat C01-C10 in KEOP_CONSOLIDATED_LOCAL_ACCEPTANCE_20261201.md and D01-D15 in INTEGRATED_RELEASE_ACCEPTANCE_20261128.md. Include wrong-room rejection, one-off cancellation vs stale QR, midnight/date rollover, exact attempt receipt after browser restart, suspension/archival recovery, physical QR/pen and sustained 45-60 minute class. Use authorized practice records; if unavailable mark BLOCKED. No real-account suspension or destructive checks.
4. Isolated Django and two-connection PostgreSQL concurrency test execution still blocked under no-new-DB constraint. Do not point TEST NAME at persistent data or use --keepdb as a workaround. Shared Redis, restore drill, rollback, main protection, runtime security and provider capacity/cost require evidence.
5. Record each gate PASS/FAIL/BLOCKED/NOT RUN with exact commit, date and evidence; no source pass substitutes for runtime pass. No main merge or production deployment without separate explicit approval.

No new DB/worktree/migration/branch/dependencies or hosted CI. Release HOLD.
