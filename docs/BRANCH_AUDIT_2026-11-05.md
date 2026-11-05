# Kakshya branch and code integration audit — 2026-11-05

Repository: `yogesh0224/Kakshya`. Source: authenticated GitHub branch list, commit comparisons, PR metadata, main source files and GitHub Actions state. Baseline `main` HEAD: `130c2c3ee6e57e1c331f40228ea3d90cff0264d1`. Scope: all 36 branches present at review (35 non-main). Commit comparisons are snapshots, not proof of production behavior.

## Summary

- **23 existing branches** have `ahead_by=0` against `main`: their exact tips are ancestors of main. These are logically eligible for branch retirement after checking active dependency/PR use.
- **12 branches** have commits not ancestors of main (one of them, `manage`, is 18 commits ahead after this audit's two workflow fixes). Divergence **does not** imply the feature is missing: squash merges and reimplementations can cause this.
- **Two open PRs:** [#275](https://github.com/yogesh0224/Kakshya/pull/275) and [#298](https://github.com/yogesh0224/Kakshya/pull/298). Neither is safe to delete or merge unattended.
- **Zero remote branch deletions accomplished in this audit.** The existing retirement workflow was retried on 2026-11-05 (run [41812041819](https://github.com/yogesh0224/Kakshya/actions/runs/41812041819), attempt 3); it failed before a runner or any job steps were assigned. Its destructive job was skipped. Do not confuse an accepted rerun request with completed deletion.

## Ancestor branches: exact tip is in main

| Branch | Associated PR or provenance | Status |
|---|---|---|
| `chore/github-verified-branch-retirement-20261104` | #306 | 0 ahead; eligible for audited archive + deletion |
| `feat/learner-pending-class-requests-20261102` | #274 | 0 ahead; eligible for audited archive + deletion |
| `feat/library-safe-delete-and-ux-20261103` | #296 (integration) | 0 ahead; eligible for audited archive + deletion |
| `feat/pptx-rich-text-manifest-20261102` | #272 | 0 ahead; eligible for audited archive + deletion |
| `feat/presentation-slide-first-memory-20261102` | #267 | 0 ahead; eligible for audited archive + deletion |
| `feat/teacher-single-bar-projector-focus-20261102` | #269 | 0 ahead; eligible for audited archive + deletion |
| `fix/managed-teacher-directory-after-password-20261103` | #276 | 0 ahead; eligible for audited archive + deletion |
| `fix/snapshot-only-class-memory-retention-20261103` | #302 (integration) | 0 ahead; eligible for audited archive + deletion |
| `fix/student-memory-enrollment-route-20261101` | #263 | 0 ahead; eligible for audited archive + deletion |
| `integration/api-timing-gate-20261103` | #301 (integration) | 0 ahead; eligible for audited archive + deletion |
| `integration/release-consolidation-20261101` | #265 | 0 ahead; eligible for audited archive + deletion |
| `integration/student-memory-browser-repairs-20261101` | #264 | 0 ahead; eligible for audited archive + deletion |
| `integration/verified-20261103` | #279 (closed), descendant on main | 0 ahead; eligible for audited archive + deletion |
| `integration/verified-plus-teacher-memory-20261103` | #282 | 0 ahead; eligible for audited archive + deletion |
| `perf/batched-memory-on-summary-integration-20261103` | #288/#290 | 0 ahead; eligible for audited archive + deletion |
| `perf/class-memory-pg-summary-comparison-20261103` | #289 (integration) | 0 ahead; eligible for audited archive + deletion |
| `perf/class-memory-summary-pages-20261103` | #277/#281 | 0 ahead; eligible for audited archive + deletion |
| `perf/class-memory-upload-budgets-gzip-20261103` | #293 (integration) | 0 ahead; eligible for audited archive + deletion |
| `perf/exact-memory-detail-replay-20261103` | #284 (integration) | 0 ahead; eligible for audited archive + deletion |
| `perf/institution-class-list-batched-teachers-20261102` | #273 | 0 ahead; eligible for audited archive + deletion |
| `perf/teacher-overview-lightweight-memory-20261103` | #291 (integration) | 0 ahead; eligible for audited archive + deletion |
| `test/browser-layout-preflight-diagnostics-20261103` | #292 (integration) | 0 ahead; eligible for audited archive + deletion |
| `test/library-memory-privacy-replay-20261103` | #303 (integration) | 0 ahead; eligible for audited archive + deletion |

The workflow `.github/workflows/audited-branch-retirement.yml` and `scripts/retire_integrated_branches.py` currently allowlist 22 exact historical tips. Of those, **21 still have branch names** and one (`feat/isolated-pptx-pdf-preview-worker-20261102`) was already removed and has a verified archive tag. The two additional ancestor branches **not in its allowlist** are `chore/github-verified-branch-retirement-20261104` and `integration/verified-plus-teacher-memory-20261103`; preserve their histories if they are later retired. Do not expand the list without rerunning ancestry/SHA/PR checks.

## Divergent/ahead branches: preserve until individually reconciled

| Branch | Ahead / behind main | PR | Code review / next action |
|---|---:|---|---|
| `feat/api-request-observability-20261103` | 1 / 127 | #300 closed/unmerged | Timing middleware/tests/docs exist on main; exact branch commit does not |
| `fix/browser-smoke-reliability-20261101` | 26 / 168 | #262 closed/unmerged | Old stacked browser repairs; later integration exists; do not merge stale branch |
| `fix/dev-registration-csrf-origins-20261101` | 23 / 168 | #259 closed/unmerged | Current main includes DEBUG loopback origin helper/tests; history diverged |
| `fix/institution-memory-pdf-replay-20261101` | 23 / 168 | #260 closed/unmerged | Main contains protected PDF URL support; do not overwrite newer reader |
| `fix/legacy-memory-resource-delete-20261103` | 1 / 11 | #304 closed/unmerged | Main independently includes JSON-only saved-memory delete protection |
| `fix/library-asset-lifecycle-and-actions-20261103` | 15 / 32 | #298 OPEN | Retain; deletion guards regress current main until rebased/reconciled |
| `manage` | 18 / 0 | No PR | Active deployment changes; CI conflict markers fixed in 2 commits; do not merge without deployment/security review |
| `perf/batch-class-memory-authorizations-20261103` | 7 / 71 | #285 closed/unmerged | Replaced by validated batched/integration changes; avoid stale direct merge |
| `perf/class-memory-paged-summaries-20261103` | 23 / 127 | #275 OPEN | Retain; competing teacher-summary contract and unverified learner pagination |
| `perf/class-memory-pg-measurements-20261103` | 3 / 71 | #280 closed/unmerged | Measurement work carried into later PRs; inspect any residual experiments |
| `perf/direct-class-memory-replay-20261103` | 4 / 71 | #283 closed/unmerged | Direct replay incorporated through later integration; no direct old-branch merge |
| `security/phase1-pilot-hardening-20261031` | 38 / 168 | #253 closed/unmerged | Earlier hardening stack superseded by consolidated release; verify acceptance before retirement |

An older closed/unmerged PR is not evidence that its work belongs on main. Do not bulk merge these original branch tips.

## Concrete code-review findings

1. **Open Library PR #298 must preserve current main's safety checks.** The PR head's `ResourceDetailView.delete` relies on `ProtectedError`, but main also calls `resource_in_committed_snapshot` to keep JSON-only legacy Class Memory references replayable. Its asset deletion path also lacks main's guard against deleting storage bytes shared by a different Library asset. Rebase and test both before merge; findings posted to PR #298.
2. **Open Class Memory PR #275 changes an established API contract.** Current main supports teacher-only `view=summary&page=...&limit=...`; this older branch adds `page_size`/`cursor` including learner pagination. Reconcile contracts and re-run slow-network and permission/revocation E2E before merge; findings posted to PR #275.
3. **The `manage` branch had unresolved merge markers** in both `.github/workflows/backend-ci.yml` and `.github/workflows/browser-ci.yml`. Five conflict blocks were replaced with the correct current-main CI sections in commits `e78fbef2a94f82d72059e9f78657e68b33567ef5` and `338a23803a554e3c7094537e450d92dc01806486` on `manage` only. The branch additionally changes cross-site cookies, CORS/CSRF defaults, admin URL routes, and API request forwarding, and removes API telemetry hooks; none of these deployment/authentication changes have been approved for main.
4. **Main GitHub Actions execution is blocked.** On 2026-11-04, backend, frontend, browser smoke and retirement runs failed with empty step lists and no runner assigned. This is not evidence of a test assertion failure. The earlier 2026-11-03 main backend and browser runs succeeded, but the current main commit has not passed the required checks.
5. GitHub's branches listing reported `protected=false` for `main`; review branch rules and required CI checks in GitHub settings (the connected app cannot read administrative protection configuration).

## Cleanup procedure when Actions can run

1. Check GitHub Actions availability, account billing/usage restrictions, runner assignment, and repository workflow policies. Diagnose the empty-runner failures before interpreting CI status.
2. Recheck `main` head, exact candidate SHAs, Git ancestry, active PR heads and archive tags. The checked-in retirement script performs this read-only validation and refuses moved/divergent branches.
3. In GitHub **Actions → Archive and retire audited integrated branches → Run workflow**, choose branch `main` and `execute=true` only after its read-only audit succeeds. The guarded workflow archives exact source commits before SHA-leased deletion. A successful run should retire only its allowlisted surviving heads.
4. Decide separately whether the two additional ancestor branches should be archived and removed. **Do not delete** `main`, `manage`, PR #275/#298 heads, or any divergent branch merely because its older PR is closed.
5. Re-fetch branch list and archive tags; record actual successful deletions. Do not claim cleanup from a workflow trigger alone.

## Local verification recommended

Under the owner's strict existing-database-preservation requirement, do **not** run database-backed Django tests, migrations, seeding, resets, or anything that creates a temporary test database. Use `python scripts/no_db_verify.py`, `python -m unittest discover -s tests -p test_no_db_verify.py -v`, `npm ci`, `npm run check`, and `python backend/manage.py check` as documented in the project README. These checks inspect source, build the frontend, and run Django's non-mutating system checks only; they do not connect to or modify the existing PostgreSQL data. Full database-backed API/browser acceptance remains unverified (including Class Memory replay, resource deletion, authorization, PDF projector and device stylus flows) because the GitHub Actions runners did not start and database writes were not authorized. The `manage` branch also received follow-up code-only fixes for local DEBUG origins, API telemetry and quota validation.

**Follow-up:** [branch-retirement workflow run](https://github.com/yogesh0224/Kakshya/actions/runs/41812041819) · [open PR #275](https://github.com/yogesh0224/Kakshya/pull/275) · [open PR #298](https://github.com/yogesh0224/Kakshya/pull/298)
