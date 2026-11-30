# Phase 4.7 — bounded storage acceptance (#295, #294, #297, #299, #252)

Base d650daa11b500344fc02ec6e641176974e59fae3; owner reports Phase 4.6 worked, raw Docker output not supplied. Phase 4.2 local read-only observation: 11/11 originals, 6,026,106 bytes reconciled, no referenced derivatives. Phase 4.4 growth report missing; no physical storage savings claimed. Phase 4 implementation delivered; release HOLD.

New keop_phase4_acceptance --confirm-local combines existing referenced-file metadata reconciliation with independent grouped original quota arithmetic (up to 20 owner groups versus the actual original_upload_usage helper), invalid size/derivative registration counts, and latest 20 saved snapshots (1 MiB expanded text cap per snapshot) for known canonical UUID trace and annotation reference shapes. Up to 100 distinct (class, resource) pairs; over-budget cohort skipped, not truncated to pretend coverage. One batch resource query, one existing scoped JSONB retention guard check per matched pair; not a performance benchmark or HTTP request. Missing/cross-class/provenance/unguarded refs are findings; legacy metadata-only files, malformed rows, missing size coverage and truncated cohorts are inconclusive. Quota at/over capacity is not a parity failure. Duplicate exact file keys are reported, not inherently corruption or deletion approval. Derivative registration checks shape and file length only, not digest/content identity. Negative findings take precedence. PASS_BOUNDED_BASELINE requires positive and complete (within defined sample) original, quota and historical reference sections; absent derivative coverage stays INCONCLUSIVE separately and known derivative failure overrides baseline. Empty or partial base sample never passes. All counts aggregate, no IDs, filenames, content or raw exceptions. SQL read-only repeatable read, 5s statement/1s lock timeout, not whole-command runtime bound; SQL still expands selected JSON for length, transient private JSON and file metadata processed locally. Filesystem is not transactionally consistent with DB; trusted quiet local media root only, symlink/reparse checks best effort, no bytes opened. Local DEBUG/loopback PostgreSQL and explicit confirmation, not remote provider or hostile filesystem. No mutations.

## Commands after exact-archive Docker verification

    python backend\manage.py migrate --check
    echo %ERRORLEVEL%
    python backend\manage.py keop_phase4_acceptance --confirm-local
    echo %ERRORLEVEL%

Stop on migration check failure. Share aggregate JSON even on nonzero acceptance exit; INCONCLUSIVE is missing coverage, not a confirmed defect. Seven standalone tests added; expected 83 standalone Python / 640 frontend, unexecuted here. Phase 4.4 growth sample and optional Phase 4.6 telemetry windows still useful; do not treat owner report as raw evidence.

## Remaining independent release gates

| Gate | Status |
| --- | --- |
| 4.1 PDF ownership, logout/same-account login/board handoff/slow load | source tests + owner report; browser ACL/revocation pending |
| 4.2 measured original metadata | historical local report PASS; fresh baseline pending |
| 4.3 repeated/missing derivative import and source identity | no populated derivative sample; disposable integration pending |
| 4.4 exact ink replay vs storage amplification | growth JSON outstanding; no codec or migration approved |
| 4.5 active/concurrent replacement and historical visibility/replay | Django concurrency/permission acceptance pending |
| 4.6 quota concurrent uploads and media stream behavior | browser/DB/middleware and actual egress pending |
| 4.7 bounded baseline | pending local run |
| Archive/restore and retention | design/approval/isolated restore evidence pending; never delete to save cost |

No new DB, schema, runtime changes, dependencies, worktree, CI, merge or deployment. Phase 5 FinOps can proceed on branch; actual provider invoices, capacity/load/backup/rollback evidence and physical classroom gates remain release blockers.
