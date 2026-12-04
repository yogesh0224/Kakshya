# Local Docker release gate — 2026-12-04

Baseline: main 5c34cc9aeba6428342571209746e5e9f77354e97; PR #385 merged December 3. Frontend CI, Backend CI and Real Browser Smoke passed at that exact SHA (runs 47075031244, 47075031338, 47075031281). Those runs include disposable PostgreSQL tests, Redis throttling, a CI-only restore rehearsal and Chromium/Firefox. They do not establish physical-board or production readiness.

Owner direction: work in the existing checkout, use local Docker instead of paid hosted Actions for iteration, use existing local PostgreSQL for read-only diagnostics, do not create databases or worktrees. Keep main stable until owner acceptance. Topic branch pushes do not match the current main-only push triggers; opening a PR to main or pushing main can trigger billed hosted CI. No PR/dispatch or workflow changes in this slice.

## Windows CMD (existing checkout)
Inspect git status and preserve local edits; do not reset or stash automatically. After switching to the candidate branch and verifying the exact SHA:

    git rev-parse HEAD
    python -B -m scripts.keop_docker_gate

If the only tracked modification is the existing local scripts/release_acceptance.cmd, the explicit --allow-local-wrapper flag permits it without executing it. Other tracked changes hold the gate. Untracked and ignored files are not part of the Docker build archive; do not run from an untrusted checkout. Both builds use the existing committed archive wrappers and their pinned dependency images; network is needed for dependency downloads. No mounted DB, ports, schema changes, or deployment. The new wrapper runs source/frontend and backend package checks sequentially and prints one JSON result with candidate SHA. Exit 0 means both build gates passed, 1 means failed build, 2 means blocked/unavailable or candidate changed. Release status is always HOLD.

## Existing database diagnostics (separate, opt-in)
Privately verify that your existing backend configuration points to LOCAL PostgreSQL, not a tunnel, shared or production database. Use your existing Python environment, without printing configuration/secrets:

    python backend\manage.py check
    python backend\manage.py keop_local_acceptance --confirmed-local-postgres

No tests, migrate, flush, seeding or repair on persistent data. Run existing practice-room C01–C10 and D01–D15 separately, with physical board and authorized practice accounts; see KEOP_ONE_OFF_AND_ACCEPTANCE_HANDOFF_20261202.md. Do not use real users for destructive scenarios. Record PASS/FAIL/HOLD/NOT_RUN with exact SHA.

## Remaining release gates
- Reconcile six old diverged PRs and remaining branch tips against current main; do not bulk merge/delete.
- Local candidate build verification and local read-only diagnostics; no raw pass evidence for this new slice yet.
- Physical classroom/teacher handoff, outage and restart recovery; no claim of unsynced ink recovery.
- Current-head isolated runtime tests require a disposable database; blocked by the no-new-database constraint. Do not point the Django test runner at persistent records.
- Provider capacity/cost, actual backup/restore, deployment/rollback, independent review and branch protection remain separate. No release approval.

Related: #252, #255, #305, #356.
