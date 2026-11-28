# Phase 3E — Integrated classroom acceptance

Stacked on Phase 3D draft #361 at 5ff81c0b66d189ed18b4883e7404a767dfc7b4e2. User reported the corrected build/flow working, but the complete corrected npm log has not been supplied. Earlier manual short-code pairing worked. The Django test runner was blocked at creating the PostgreSQL test database; do not treat those tests as passed.

## Scope
No app changes, migrations, deployment or main merge in this increment. Added one real Django lifecycle test spanning short-code pairing, weekly routine, five-minute opening window, personal teacher approval, private PINs, two teacher turns, committed Class Memory and ink isolation. Added one real two-profile Playwright pairing acceptance case. No mock pairing APIs in the new tests.

## Safe testing on the existing local development database
Manual testing may use the already configured local database and a dedicated practice institution/classes/room, not actual school records. Use normal and private profiles for owner and board; separate profiles for each teacher. The owner must already be able to manage that institution. Do not create another database just to manually inspect UI.

1. Confirm current Git SHA and run npm run check; save summary and build output.
2. Verify Django checks and migration status (read-only commands). Verify classroom flags using the local doctor.
3. Create a practice room with deliberate class selection. Confirm approval alone leaves it unpaired; confirm on board, refresh; verify board identity. Cancel and wrong-room paths; existing paired board unchanged.
4. Configure two consecutive lessons with different eligible teachers, verify weekly view, day changes and cancelled navigation. Wait until the actual valid opening window (Nepal time); do not alter production clocks.
5. Verify owner sees PIN issuance status only. Teacher generates own PIN; personally approves first opening; enters own PIN on board. Save handwriting to Class Memory and finish.
6. Second assigned teacher starts their scheduled period with their own PIN. Verify previous teacher ink and private resources are not visible to second teacher. Finish and confirm both saved memories are distinct. Owner's institutional oversight remains read-only and authorized.
7. Repeat with network failure, wrong code, expired request, denied roles, disabled room and unsaved edit cancellation; verify no false success or destructive recovery.
8. At 100% zoom check 390px, tablet and desktop; keyboard access; browser Back; no overflow, missing actions or obscured dialogs. Record observed results separately from automated source checks.

## Commands (Windows CMD, local only)

From repository root:
```bat
git rev-parse --short HEAD
npm run check
python scripts\classroom_local_doctor.py --check-schema
```
From backend with current virtual environment:
```bat
python manage.py check
python manage.py showmigrations classroom_access
```
These commands do not create a database or apply migrations.

## Automated lifecycle verification (disposable database only)
The Django suite is intentionally separate from current records. A PostgreSQL account with permission to create an isolated test database or a DBA-provisioned disposable test environment is required. Do not point TEST.NAME at the existing development or production database. Do not bypass Django test isolation. When available:
```bat
cd backend
python manage.py test classroom_access.test_integrated_classroom_lifecycle classroom_access.test_board_connection classroom_access.test_room_pairing
```
For PostgreSQL concurrency use the existing concurrency suite and add simultaneous short-code claims before release.

The new browser case requires an isolated seeded browser fixture environment (ci-teacher@example.test and existing fixture permissions), local frontend/backend running, Playwright Chromium and the pairing migration applied to that disposable environment. It creates records. Never enable it on normal school data or a local server pointing to a production DB. From repository root:
```bat
set KAKSHYA_DISPOSABLE_BROWSER_DB=1
python -m unittest discover -s tests -p browser_institutions.py -k short_code_room_pairing
set KAKSHYA_DISPOSABLE_BROWSER_DB=
```
No requirement to create a new DB now for manual acceptance; automated gates remain blocked until isolated infrastructure is available.

## Release gates
- [ ] Full npm test/build log at integrated head.
- [ ] Read-only Django checks and local schema status.
- [ ] Real browser pairing across profiles and complete classroom acceptance.
- [ ] Isolated Django lifecycle and security tests, concurrent claims and shared production-compatible cache.
- [ ] Review stacked PRs #357, #358, #359, #360, #361 and Phase 3E; resolve remaining earlier phases.
- [ ] Explicit owner approval before merging or deployment.

Author has not executed Django or browser suites in the repository environment. Do not claim integrated acceptance is complete merely because tests were authored.
