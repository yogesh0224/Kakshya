# KEOP Step 1 — repository reconciliation and local verification

2026-11-29 | #252 #305 #350 #356 #255 | HOLD for merge and deployment.
Owner direction: branches only, existing database only, Docker instead of billed
GitHub-hosted CI. No new database, Git worktree, schema/data change, branch
deletion or deployment in this increment. No workflow gate removed.

## Exact baseline

- Main: e43f073ed12d2cab73fd467161275422dc114c34.
- KEOP donor: 241b1b2f0d1b847f6a079e6eae0ee9c5548a5b7f, 41 ahead / 0 behind,
  113 changed paths, application candidate c310fd4ea5b021e8eb96f3503a805ce1d0531bb2.
- New branch engineering/keop-step1-reconciliation-20261129 descends from
  the KEOP donor. Only verification and documentation changes in this slice.
- Main API reports protected=false. #255 remains OPEN. Do not bypass review
  or required checks; local Docker cannot create hosted required-check statuses.
- Latest prior GitHub KEOP run 46228793391 did not execute jobs due to billing
  per final release review. Main run failures are not independently diagnosed.

## Open draft reconciliation

Comparisons use GitHub three-dot change paths and exact head blob equality
against the main and KEOP tips above (including absent paths). Different
bytes do not establish missing behavior. Identical bytes are not runtime
acceptance. All six drafts remain open until owner review of disposition.

| PR | Changed paths | Exact main / KEOP | Disposition and remaining work |
|---|---:|---:|---|
| #349 school pilot | 71 | 13 / 12 | Reconciled in main by 852289d and earlier work. 17 donor paths absent in KEOP; many superseded by database-backed pairing, generation-scoped presence and existing summary/index contracts. Optional repair copy and Today launch controls remain for targeted UX review only. Test wrong-room, revoked-board, shared PIN and private media paths. Do not restore donor SQLite test settings or alternate memory API. |
| #348 public navigation | 19 | 2 / 2 | 592ae13 + navigation regression commits. Preserve dual-role teaching link, account-fenced request forms, dirty editor and login return intent. Richer declined-request copy not ported. Verify roles and cross-account navigation. |
| #347 Windows verification | 4 | 0 / 0 | 954991c and 9aa8c94 reconcile native isolated verification. Owner now prefers Docker; retain Windows diagnostics as fallback. Do not run Focused/Full modes under no-new-DB constraint. |
| #335 integrity audit | 5 | 0 / 0 | 7f116d9 reconciles the read-only command. Preserve aggregate-only output and current permissions. Verify command on explicitly verified existing local DB. |
| #322 library visibility | 6 | 0 / 0 | 67bcb12 reconciles labels with owner-scoped association filtering. Verify exact private/present/shared labels and missing/unknown fallback. |
| #275 Class Memory | 11 | 0 / 0 | a5a5b94 and earlier compact index/exact replay work supersede older API. Three donor paths absent. Offset paging instability under concurrent history changes and legacy full-history callers remain known; defer keyset migration until measured. Do not import weaker visibility projection. |

See the November 28 navigation, school pilot, library visibility and Class
Memory reconciliation documents, and November 29 final release review.
These are source-level dispositions, not permission to close or delete drafts.
#379 is closed/unmerged; its compact student index work was reconciled by
later main commits. No wholesale donor merges or blind cherry-picks.

## Other branch inventory (ahead / behind main)

All are divergent; none qualifies as ancestry-integrated based on this
comparison. Preserve until per-path/behavior review and explicit retirement
approval under #305. Prior integration docs do not prove ancestry.

| Branch | Ahead / behind | Tip |
|---|---:|---|
| feat/api-request-observability-20261103 | 1 / 1366 | 7ac3e1d |
| feat/classboard-class-memory-20261109 | 29 / 842 | c059766 |
| fix/browser-smoke-reliability-20261101 | 26 / 1407 | 2aac7ba |
| fix/dev-registration-csrf-origins-20261101 | 23 / 1407 | 4d465fe |
| fix/institution-memory-pdf-replay-20261101 | 23 / 1407 | 4ac9d31 |
| fix/legacy-memory-resource-delete-20261103 | 1 / 1250 | ea80326 |
| manage | 2 / 1134 | ecee481 |
| perf/batch-class-memory-authorizations-20261103 | 7 / 1310 | 950cbfc |
| perf/class-memory-pg-measurements-20261103 | 3 / 1310 | 865569c |
| perf/direct-class-memory-replay-20261103 | 4 / 1310 | 97ea6dc |
| security/phase1-pilot-hardening-20261031 | 38 / 1407 | ff6a0b0 |

19 pre-existing branches = main, KEOP, six draft heads, eleven other tips.
No retirement decision based only on ahead/behind counts. Recheck tips,
open PR/deployment dependencies and unique changes before any deletion.

## Local Docker source/frontend gate

From existing Windows CMD checkout, inspect git status; preserve local
changes, especially the earlier release_acceptance.cmd edit. If switching
branches is refused, stop rather than reset/stash/force. Once on the
reconciliation branch, execute:

    git rev-parse HEAD
    python -B scripts\docker_verify.py

Requires Docker Desktop running Linux containers, BuildKit, Python and Git
on host. No compose up: the existing compose.yml starts a PostgreSQL service,
which is explicitly outside this scope. The wrapper streams git archive of
the full commit SHA into Docker build, not the working directory; local .env,
.git, media or untracked files are excluded unless already tracked. Archive
is a build context, not a new Git worktree. No host bind mounts, secrets,
ports, database service, cache or deployment. Dependencies are installed from
the lockfile in the build container; source and frontend checks run with
network disabled. Docker base images use the existing CI major versions
(Node 20, Python 3.12), not immutable image digests; record image IDs for
repeatability. Dependency install needs network and runs locked npm install
scripts inside the build container. No GitHub-hosted runner used.

Expected: source verifier PASS, nonzero tests per allowlisted pattern with
no skips, npm test counts, Vite build, final SOURCE_FRONTEND_PASS and host
PASS for exact SHA. Nonzero exits or missing logs are HOLD. Image is tagged
kakshya-local-verify:<first 12 SHA characters>. It is not a deploy image.
Do not publish the image or delete unrelated containers/volumes. Local
edits are never part of the archive acceptance. Docker can consume disk and
network; no destructive cleanup is automatic.

## Existing database: read-only/manual lane

Use the existing local Python environment and verified local PostgreSQL
configuration (not a production tunnel). Do not paste credentials.
After Docker source/frontend pass:

    python backend\manage.py check
    python scripts\classroom_local_doctor.py --check-schema
    python backend\manage.py audit_institution_integrity --json
    python backend\manage.py migrate --plan

These are existing diagnostics, not runtime suite results. Confirm settings
and local target before invocation; stop for pending migrations or findings.
No migrate, flush, Django test, test fixtures, cache.clear, new DB, volume
deletion, or data repair. Existing local DB is not an automated test target.
Manual classroom acceptance on existing practice records requires owner
approval and may write those practice records; do not mutate real users or
historical lessons for testing. Prefer existing data for read-only replay.
No PostgreSQL concurrency, Redis throttling, browser smoke, backup/restore
or production load certification from this new Docker gate. Prior disposable
acceptance is historical evidence at its specific candidate only.

## Next decisions and gates

1. Owner verifies exact SHA Docker output and current local read-only checks.
2. Inspect remaining unique behavior of each open donor; record accept/defer
   rationale and owner approval before closing issues/PRs or deleting refs.
3. Preserve #252 freeze, #350/#356 physical acceptance, #255 branch protection
   and independent review. GitHub Actions billing is owner-admin work.
4. Manual D01-D15 scenarios and deployment mapping, actual capacity/cost,
   backup/restore and rollback remain HOLD. Full database-backed regression
   rerun is blocked by the no-new-DB constraint. Do not claim local
   source/frontend verification is an equivalent substitute for it.
5. No new optimization experiments or LLM benchmarking without a defined
   existing product surface, baseline and test data policy.

Evidence: November 29 final review and automated acceptance documents;
GitHub compare and tree API snapshots at the pinned tips. No code runtime
or local Docker test executed by the repository reviewer. 
