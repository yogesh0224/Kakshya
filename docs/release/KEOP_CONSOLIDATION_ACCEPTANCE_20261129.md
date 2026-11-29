# KEOP consolidation and acceptance ledger

2026-11-29 | #252 / #356 | Status: HOLD for merge/deployment

**Historical ledger:** The evidence cutoff below predates experimental
runtime retirement and disposable Docker acceptance. For current evidence,
retained scope and remaining gates see
[final release review](KEOP_FINAL_RELEASE_REVIEW_20261129.md) and
[automated acceptance](KEOP_FINAL_AUTOMATED_ACCEPTANCE_20261129.md).

Evidence cutoff: dcb9221421ae28c4817b9efa884c2f34b64fcc36.
Owner reports the latest frontend bundle checks verified; exact output and
bundle measurements were not supplied. This ledger does not claim all
intermediate changes are independently runtime-tested.

## Candidate disposition

| Work | Disposition | Evidence still needed |
| --- | --- | --- |
| Dormant search/assignment retirement, grant lookup, checkpoint comparison encoding | Retain | Exact candidate browser smoke |
| Weekly materialization filter, checkpoint board/moment/annotation batching, viewport resend suppression | Retain for review | Isolated DB regression, concurrency and exact replay |
| Student count-only index, PPTX validation once, bounded board material poll | Retain for review | Full permissions, parser and slow-network acceptance |
| Storage/infrastructure/inventory/bundle diagnostics and lazy classes route | Retain | Comparable measurements and class-directory refresh |
| Incremental checkpoint protocol | DEFER, both gates off | Actual signed-token benchmark, DB/lock/CPU cost, safe ambiguous-save recovery, full replay |
| Student SQL projection | DEFER, gate off | Actual SQL/Python parity output, query/CPU measurement, isolated permissions tests |
| Original preview memo | DEFER, gate off | Hit rate, parser latency, worker memory and isolated permission tests |
| Automated orphan deletion, content dedup, destructive retention | DEFER, not implemented | Historical references, retention/restore policy, real cost justification |

No experiment is accepted for activation. Before a production candidate,
decide separately to remove it or retain it with explicit maintenance
ownership and documented acceptance. Do not silently ship it as a proven
optimization. A small local dataset cannot justify physical data deletion.
No new optimization experiments until the outstanding evidence is reviewed.

## Consolidated no-DB source/frontend gate

From existing Windows checkout, preserve uncommitted/untracked files:

    git status --short
    python -B scripts\keop_acceptance.py

If the ONLY tracked edit is the previously reported local
scripts/release_acceptance.cmd, the owner may explicitly run:

    python -B scripts\keop_acceptance.py --allow-local-wrapper

This never invokes or edits that wrapper. Reports PASS_WITH_LOCAL_WRAPPER_EDIT
instead of clean-candidate PASS. It checks both staged/unstaged changed-path
sets, exact HEAD before and after, hard-coded experimental gate source,
existing static verifier, allowlisted standard-library KEOP test patterns,
and npm run check. It prints subprocess logs and a final JSON summary;
save both. No Django management commands, no test DB, no CI, no deployment.
Untracked files are not removed and are not covered by the tracked-clean
claim. This is not a hermetic build; concurrent same-path changes and local
dependencies can affect results. Test output, including skips/zero counts,
must be reviewed. Local wrapper exception is not a clean release approval.

## Runtime gate (still HOLD)

Use the existing integrated release acceptance document for D01-D15 and
security/recovery requirements, but its historical parent/PR details are
not current branch evidence. Recheck exact candidate schema with read-only
diagnostics on the verified existing local configuration. Full Django,
PostgreSQL races, Redis and automated browser suites require isolated
infrastructure and remain blocked under the current no-new-DB instruction.
Never use TEST.NAME pointing at persistent data. Do not open a main-target
PR or push main: current workflows provision databases. Do not alter those
workflows to evade release tests.

Owner's local storage results are recorded in #252. Numerical checkpoint
benchmark, student projection audit, infrastructure and bundle outputs
are still missing from the conversation. Obtain these before cost or
activation decisions. Do not print credentials, PINs, file contents or
real lesson payloads. Production deployment refs, provider costs, rollback
and backup/restore evidence remain unresolved. Explicit owner approval
and reviewed integration plan required before any merge/deployment.
