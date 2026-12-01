# KEOP Phase 5.8 — board teaching session mutation fence

Base 73b5c0d10c649f91907fc7d64ebe95f89028b1d3. Release HOLD. Checkpoint and finish now require the canonical UUID `expected_session_id` returned by GET teaching/memory/, in addition to `expected_revision`. Missing or invalid identity returns 400; an authorized board submitting a different session returns a no-store 409 `stale_board_memory_session` without current-session metadata. Authorization and locked turn binding remain unchanged. Session identity is compared before any teaching writes, then revision. Finish carries the same identity through the atomic checkpoint and finalization and defensively checks the final target again. Recovery endpoints already target explicit session IDs and are unchanged.

The shared board sends the session captured during hydration with each checkpoint and finish, never substitutes the identity from a conflict response, and retains existing receipt validation. An old frontend that omits identity fails closed, so coordinated frontend/backend rollout and a refreshed board before teaching are required. No schema or data migration. No production deployment.

Regression coverage authored: missing/malformed/foreign identity for both mutations, unchanged active session/ink/revision/teacher state, same-revision two-teacher handoff on one board cookie with delayed checkpoint and finish, existing revision conflict and revocation; direct test clients updated for new contract. Frontend source assertions check request wiring and lock order. These are authored tests, not executed evidence.

## Local verification (Windows CMD)

    git status --short
    git rev-parse HEAD
    python -B scripts\docker_verify.py

Run on the exact new commit; stop on local changes or failed gate. After verifying the existing local PostgreSQL target, read-only checks:

    python backend\manage.py check
    python backend\manage.py migrate --check
    python backend\manage.py audit_institution_integrity --json

No new DB, Django test runner, migrations, flush, fixtures or production writes. The existing database is not a disposable automated test database. Use existing non-production practice classes only to manually verify two teacher turns on the same paired board, normal checkpoint/finish, stale requests rejected without changing next turn, and exact memory replay. Preserve evidence and mark unrun cases NOT RUN. Automated DB/browser tests require separately authorized isolation and are not certified by the Docker source gate. No hosted CI dispatch, main merge or deployment.
