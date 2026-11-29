# KEOP — experimental runtime retirement and final acceptance boundary

2026-11-29 | #252 / #356 | Release HOLD

Owner reports a098109 verified; no new exact log or teaching audit output.
The owner asked to complete remaining work. No numerical benchmark, parity,
infrastructure or bundle report was provided, and no isolated runtime
acceptance exists. Retaining three dormant runtime integrations solely in
anticipation of future savings contradicts the feature-freeze charter.

## Decisions implemented

- Incremental checkpoints: remove experimental API, client controller,
  transport and activation settings. Restore the exact pre-integration
  full-save code and tests from b3eacd1, which already contains all earlier
  query batching, viewport history and material poll changes. Preserve
  pure Python/JS proof and delta research under scripts, fixture tests and
  real-token synthetic benchmark. Historical integration remains in
  326286b and b930862, not a recommended blind cherry-pick.
- Student history SQL projection: remove request-path integration and flag,
  restore existing count-only index and tests. Keep diagnostic-only SQL
  expression and reference projection in student_memory_projection_audit;
  remove its unused runtime query helpers. Historical integration a901fe8.
- Original preview memo: remove experimental cache, gate and tests.
  Restore original parser path (including prior once-per-archive PPTX
  validation optimization). Research available in 47fc56b history.

This is deliberate scope reduction, not a claim that the experiments
failed performance tests. No recorded numerical evidence to judge them.
Prior verified improvements, reporting and audit commands retained.
No data/schema/API change relative to the previously disabled behavior.
No runtime activation toggles remain for these experiments. Historical
phase documents describe their original commits, not current behavior;
this decision supersedes their activation instructions. Acceptance runner
now rejects known retired files and references instead of checking flags.
Infrastructure report no longer reports removed settings. Restore exact
earlier blobs only for paths whose experiment modifications have not
been changed since their introduction; other later changes remain intact.

## Verify the consolidated candidate

    git status --short
    python -B scripts\keop_acceptance.py

Use --allow-local-wrapper only for the previously documented tracked
wrapper exception. Expected frontend tests decrease by nine (six
experimental client tests plus three experiment-only source guards).
Nine protocol Python tests and two benchmark tests remain runnable.
Do not treat fewer tests as test failures or remove unrelated tests.
No new DB, migration, branch, worktree, CI dispatch or deployment.

## Final acceptance still blocked

Do not mark KEOP release-ready. The existing no-new-DB constraint
precludes running main-target CI (which provisions PostgreSQL), full
Django and browser suites that create/modify fixtures, PostgreSQL lock
races, Redis failure checks and backup/restore rehearsals on disposable
infrastructure. Do not substitute read-only diagnostics for these tests.
Production provider capacity, measured cost and deployment mapping are
unknown. If already-existing isolated infrastructure is available,
verify its separation from persistent data before any test writes;
otherwise obtain explicit owner approval for disposable infrastructure.
Do not merge or deploy without exact candidate acceptance and owner approval.
