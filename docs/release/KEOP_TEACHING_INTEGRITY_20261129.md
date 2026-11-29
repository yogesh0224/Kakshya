# KEOP — teaching reference and recovery binding audit

2026-11-29 | #252 / #356 | Release HOLD

Owner reports schema checks verified at 48d4162; no numeric audit output
supplied. This diagnostic covers saved Class Memory/session class and status,
period/session teacher and classroom links, moment/document whiteboard
session and resource classroom links. Uses relational count queries,
not historical JSON snapshot scans. Findings are review signals (including
possible legacy imports), not automatic repairs.

The bounded active board-turn sample uses the existing verified_turn helper
and checks the original shift/class/room or lobby binding and current
teacher/start time. A released claim is valid structural state, not
corruption. Matching claim does not establish current PIN, entitlement,
device connectivity or recoverability. Zero revision is reported separately;
not a structural mismatch. The sample reads current_stage only for bounded
active board-marked lessons; no committed snapshot or ink is emitted.
No checks of historical JSON-only references, replay geometry, actual
permission decisions, concurrency or unsent browser edits.

Privately verify the intended existing local PostgreSQL settings first.
Run mock-only regressions and the explicit read-only audit:

    python backend\manage.py test operations.test_keop_teaching_integrity.TeachingIntegrityTests -v 2
    python scripts\no_db_verify.py
    python backend\manage.py keop_teaching_integrity --confirmed-local-postgres --max-active-turns 100

PostgreSQL read-only repeatable-read transaction; 5s statement and 1s lock
timeouts. Relational aggregate queries can scan tables. Active sample capped
1–500; truncation is incomplete evidence. No DB writes, test DB, cache contact,
API mutation, cleanup, migration, deployment or automated recovery.
NO_FINDINGS means only no findings in these checks. REVIEW/INCOMPLETE exit
nonzero. All experiments remain off. Runtime acceptance still needs actual
isolated PostgreSQL/Redis/browser testing; never use real records for
destructive recovery exercises.
