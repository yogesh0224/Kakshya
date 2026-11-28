# Activation and credential authorization review

Owner reported local gate pass at 852289d. This patch aligns approval with claim/checkpoint lock ordering: classroom, shift, state, room or legacy lobby, institution. Room session revocation serializes through the room rather than taking its session row first. Teacher account activity and challenge/board/roster/entitlement are checked again after locks. Credential issuance rechecks coordinator authorization under the institution lock while holding the classroom lock. All changes are source-reviewed, not runtime-certified.

Added stale-user rejection and a real PostgreSQL two-connection test using the existing pg_blocking_pids harness to observe a teacher approval waiting on an institution lock during roster removal. These tests must run in a disposable isolated database, never the user's existing database. User declined other DBs, so they remain unexecuted. Broader lock graph (including implicit FK locks, room transfer, legacy login, schedule and staff changes), Redis, and real hardware/browser acceptance remain outstanding. No claim of deadlock freedom or full concurrency certification. No schema migration or DB mutation performed here.

Run scripts\release_acceptance.cmd and python backend/manage.py check. No merge or branch deletion.
