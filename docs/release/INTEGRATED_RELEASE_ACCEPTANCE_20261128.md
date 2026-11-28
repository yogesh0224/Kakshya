# Integrated release acceptance — Kakshya

**Status: HOLD, not approved for merge or deployment.** Candidate parent: PR #379, c491339c2017c0c07ea5c6d09ddc99edb6a4d4ef. At review the parent was 59 commits ahead of main and zero behind, with 148 changed files. This increment adds test/runbook changes only. Owner reports npm check passed at that parent; no complete log, Django runtime, PostgreSQL concurrency, or browser acceptance has been independently verified. A successful source test is not evidence of a working board. GitHub drafts remain stacked.

## Stack and outstanding scope

| PRs | Work |
| --- | --- |
| #357–#361 | Request isolation, rooms, six-digit pairing, timetable, teacher readiness |
| #362–#366 | Initial integrated test, owner, classes, personal teacher workspace, shared board |
| #367–#371 | Shared reader, geometry, actual pen-down view, settled checkpoints, As taught |
| #372–#374 | Managed teaching boundary, presence, unified QR/manual enrollment |
| #375–#376 | Device revocation, original-teacher and suspended-account recovery |
| #377–#379 | Material preparation, onboarding, compact student index and exact save check |

Parallel pilot #349, public role navigation #348, Windows wrapper #347 and earlier independent PRs are not automatically merged by this stack. Review their remaining diffs and open issues before declaring all product work done. The old #275 teacher history optimization is partially represented in main/this stack; no blind cherry-picks. Remaining foundation navigation/dirty-state and cache/concurrency work still need evidence. Never delete branches needed by open dependent drafts.

## Gate A — exact candidate, no database

Windows CMD from repo root, with existing dependencies installed:
```bat
git status --short
git rev-parse HEAD
scripts\release_acceptance.cmd
```
The wrapper checks tracked changes, runs the existing no-DB source verifier and npm run check, then checks tracked files again. It does not install packages, connect to Django, migrate, clean untracked files or start servers. It exits nonzero on failure; save the test counts, build summary and exact commit. Use npm ci separately only if dependencies need restoration. Do not remove local DB backups or unrelated untracked files.

## Gate B — read-only local backend diagnostics

Confirm the database **and cache** are local development resources, not a tunnel/shared/production service. Review backend/.env privately, never paste credentials or environment dumps. Use the existing activated Python environment:
```bat
python backend\manage.py check
python scripts\classroom_local_doctor.py --check-schema
python backend\manage.py showmigrations classroom_access teaching
python backend\manage.py makemigrations --check --dry-run
python backend\manage.py migrate --plan
```
The candidate inherits classroom_access.0009_board_connection_request and teaching.0008_teaching_moment_viewport_snapshots relative to main. Existing earlier migrations may also be pending locally. A missing migration is a HOLD for that environment. Do not apply any production migration; verify local DB identity, backup and reviewed plan before any local migration. A successful system check alone does not prove schema or runtime readiness.

## Gate C — automated Django (disposable DB and cache only)

Prior PostgreSQL test database creation was blocked by permissions. Obtain DBA-provisioned disposable PostgreSQL test infrastructure or a separate local role allowed to create test DBs. Do not change the live user's permissions, use TEST.NAME pointing to normal data, or run against shared Redis; fixtures may call cache.clear(). Existing isolated concurrency tests skip non-PostgreSQL engines. SQLite can supplement functional tests but cannot certify PostgreSQL row locks.

```bat
python backend\manage.py test classroom_access.test_integrated_classroom_lifecycle classroom_access.test_board_connection classroom_access.test_room_pairing classroom_access.test_room_presence classroom_access.test_board_memory classroom_access.test_pin_revocation_lock_order classroom_access.test_pin_postgres_concurrency operations.test_emergency_board_recovery operations.test_institution_onboarding teaching.test_institution_personal_session_boundary teaching.test_memory_summary_performance teaching.test_viewport_history --noinput
python backend\manage.py test --noinput
```
Extended lifecycle test uses isolated local-memory cache and real API endpoints for QR selector + explicit confirmation, heartbeat, two consecutive teacher turns, own-teacher summary, student index and exact replay, then revocation. Run concurrent short-code confirmation/room revocation and PIN issuance/suspension against real PostgreSQL with separate connections; existing PIN concurrency suite alone is not coverage of all new races. Shared Redis presence, throttles and cache-failure paths must also be tested on an isolated Redis instance.

## Gate D — practice institution, native Windows browsers

Use dedicated practice records and separate browser profiles: platform staff, owner/coordinator, Teacher A, Teacher B, student, restricted board. Do not create accounts or suspend real people for QA. Verify each outcome and retain sanitized evidence. A physical phone scanning QR must reach the local server origin and backend; localhost on the phone is not the PC. Test both manual code and QR, and never expose secrets or use insecure public tunnels.

| ID | Scenario | Pass condition |
| --- | --- | --- |
| D01 | School applicant -> staff approval -> owner | Verified approval, no duplicate school, setup guidance truthful |
| D02 | Owner invites coordinator | Acceptance required; coordinator cannot appoint another or change subscription |
| D03 | Create class, accounts, assignments | Inactive/ineligible teachers excluded; correct class selected; no unauthorized membership |
| D04 | Room pairing | Wrong code, expiry, cancel, wrong QR selector rejected; board confirm required; room identity correct |
| D05 | Presence | Valid board heartbeat online, stale offline, failed cache unknown; revocation cannot spoof presence |
| D06 | Timetable | Weekly/date edit, cancelled slot, dirty Back guard, actual Nepal opening window, manual and auto prepare |
| D07 | Materials | Existing upload/link, private/present-only/shared visibility; failed attach retains original, other teacher denied |
| D08 | First turn | Teacher personally approves; private PIN; no personal teaching route bypass for managed class |
| D09 | Save and handoff | Server acknowledgment; second teacher sees empty working ink and own materials; both distinct memories |
| D10 | Replay | Teacher/student/oversight, As taught and Full material, zoom/pan/ink, old lesson fallback, PDF/PPTX alignment |
| D11 | Student history | Latest + resume, full date index, no snapshots in list, exact authorized detail; hidden material not exposed |
| D12 | Board loss | Unpair while teaching, stale board fails, replacement blocked until original teacher recovers saved checkpoint |
| D13 | Suspended account | PIN revoked, staff reason and acknowledgment, audit and original attribution; zero checkpoint refuses; no reactivation |
| D14 | Error/navigation | Slow/failed API, account/institution switching, keyboard, 320/390/768/1366px, Back and protected dialogs |
| D15 | Independent classes | Personal teaching still works; old board and memory links safe; no stale cross-account state |

Compare response transfer sizes for history with actual devtools network readings, not estimates. Record pass/fail/blocked with date, actor and exact candidate. No PINs, pairing tokens, private lesson data or school contact details in logs.

## Gate E — release decision

HOLD until A–D and shared-cache/concurrency gates pass, the full stack and remaining pilot scope are reviewed, production frontend/backend branch mapping and migration/rollback plan are confirmed, and the owner explicitly approves the reviewed merge/deploy sequence. CI runner failure is not a pass; obtain real logs or independent test evidence. Do not merge main, apply production migrations, deploy or delete dependent branches during acceptance. Re-run affected tests after every code correction and the full suite at final candidate.

Evidence: commit / source verifier / frontend test counts and build / Django check / migration status / isolated Django suite / PostgreSQL races / isolated Redis / D01–D15 / approval. Leave all unobserved fields pending.
