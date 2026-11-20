# Kakshya stacked UI changes — merge gate

Prepared: **20 November 2026**. **Status: NOT merge-ready until local suites and browser acceptance pass.** This document is a release runbook, not a statement that production was changed.

## What is stacked

| PR | Branch | Direct base | Goal |
|---|---|---|---|
| #323 | `feat/institution-onboarding-approval-20261118` | `main` | Institution review, operator approval and owner/coordinator delegation |
| #324 | `audit/product-wide-screen-declutter-20261120` | #323 branch | Safe removal of redundant panels across home/student/teacher/staff/library |
| #325 | `ux/coordinator-today-action-first-20261120` | #324 branch | Blocked/manual/scheduled coordinator Today layout |
| Current staff integration PR | `integration/staff-list-state-merge-gate-20261120` | #325 branch | Reusable staff list request-state and recovery UI, accessible controls |

This is an intentionally stacked dependency chain. **Do not cherry-pick or merge the top branch into `main` as a shortcut.** If an earlier PR changes, retest dependent branches. No direct deploy or production migration was executed for the current staff integration branch.

## Specific fixes in the current branch

- One verified request-state hook used by the teaching-request, support-case, account, and class-moderation lists. Every result is associated with its **query and refresh token**; stale filter results and failed fetches cannot be presented as current records.
- Shared `AdminListState` UI for **loading**, **server failure (Retry)**, **genuine empty results**, and **filtered empty results (Clear filters)**.
- Correct accessible names on search and filter controls, explicit operator error states and truthful result count when API requests fail.
- Keep staff approvals, deactivations, resolution notes, platform class impact confirmation, backend permissions and audit requirements intact.
- `AdminShell`: accessible skip link to content and Escape-to-close profile menu with focus returned to the trigger.
- New `tests/staff-directory-state.test.mjs` verifies verified payloads, request-token isolation, failure masking, and staff action safeguards. Registered under `npm test`.

## Prerequisite checks (mandatory)

1. **Dependencies:** Node compatible with project `package.json`; use `npm ci` for the committed lockfile. Python environment installed with backend `requirements.txt`. Use isolated local Django test DB.
2. **Frontend:** `npm run check` (runs the full Node suite and Vite production build). Any failure blocks merge, including newly added source-contract tests and older UI tests.
3. **Django:** `python backend/manage.py check`, `python backend/manage.py makemigrations --check --dry-run`, and **full** `python backend/manage.py test --noinput` against a non-production environment. Check installation of external rendering dependencies needed by the suite; do not change production DB variables as a shortcut.
4. **Browser:** run the configured browser smoke suite with local services, or at minimum manually verify each acceptance scenario listed below using real role-separated test accounts.
5. **CI:** latest known GitHub workflows for parent PR #323 on 20 Nov reported failure with zero executed job steps. This may be an account runner/billing problem (not confirmed by the job overview), or another pre-execution runner issue. **Do not mark CI green from these results.** Obtain an actual job log or independently run the suites; record the evidence in the PR.
6. **Privacy:** no sensitive passwords, API keys, production user details, QR/PIN or protected Class Memory content in logs or screenshots attached to PRs.

## Browser acceptance matrix

| Actor | Scenario | Expected |
|---|---|---|
| Platform operator | Teaching requests: pending, approved and declined filter, empty queue, failed API | No stale rows when switching filters; appropriate Clear/Retry; approval confirmation unchanged |
| Platform operator | Support search typed quickly, changed status; resolve with/without note; failed API | Only current verified matches; note required to resolve; failed list not shown as empty |
| Platform operator | Accounts: search, status + teaching filter; deactivate, disable teaching; failed API | Only current account results; actions require prior confirmation; staff/self safeguards intact |
| Platform operator | Classes: search, moderate with impact review, failed API | Verified matching rows, required reason, explicit impact confirmation, backend audit |
| Platform operator | Mobile keyboard navigation and profile menu | Skip link works; Escape closes account menu and restores focus |
| Institution owner | Invite/accept coordinator, see leadership and read-only plan | Owner-only delegation; no subscription mutation or accidental role escalation |
| Academic coordinator | Needs setup, manually launchable, automatic or already prepared classes | Blockers first, manual next, routine collapsed; truthful readiness; QR/PIN handoff unchanged |
| Teacher | Class overview, Class Memory, live boards, library | No missing protected files/lessons, recovery still works, no empty preview clutter |
| Student | Class materials/loading/error, private resource access, Class Memory | No stale unauthorized materials, loading/retry distinct from no resources |
| Legacy / deep links | Saved timetables, staff manual fallback, old board and lesson routes | Work as before or redirect safely without deleting stored data |

Test at desktop 1366px and mobile 375px, including 100% and 150% zoom, keyboard navigation and loading/offline errors.

## Suggested Windows CMD verification

```bat
cd C:\Users\PC\Desktop\Kakshya
git status --short
git fetch origin
git switch --track origin/integration/staff-list-state-merge-gate-20261120
npm ci
npm run check
python backend/manage.py check
python backend/manage.py makemigrations --check --dry-run
python backend/manage.py test --noinput
```

If the local branch already exists, use `git switch integration/staff-list-state-merge-gate-20261120` and `git pull --ff-only`. **Save or commit existing local changes before switching.** Backend tests must use an isolated database; ensure a virtual environment with required packages is activated first. Never run these tests against production.

## Merge sequence once gates pass

1. Confirm PR #323 has passing local/CI + role, migration, private-media, email/session, and institution-onboarding acceptance. Merge #323 into `main`.
2. Retarget #324 to current `main`, review its diff against main, rerun `npm run check` and browser checks, then merge.
3. Retarget #325 to current `main`; review/verify coordinator classroom flows and merge.
4. Retarget this staff integration PR to `main`; rerun full tests and staff role scenarios, resolve merge conflicts, merge.
5. Confirm Cloudflare Pages **production branch = main**, backend release commit is compatible, migrations deployed before backend-dependent UI, and post-release smoke passes. Keep rollback commit/deployment links.
6. Delete feature branches **only after** each merge/deploy has been verified and no open dependent PR uses them as its base.

**Red flags requiring HOLD:** Unverified backend auth, failed test/build, inability to prove private resource boundaries, unexpected Django migration, expired subscription state changing permission behavior, inconsistent production deployment branches, unreviewed operator privilege escalation, or blank/stale admin tables.
