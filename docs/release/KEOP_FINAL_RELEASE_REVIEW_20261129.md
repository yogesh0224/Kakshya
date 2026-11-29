# KEOP final release review — 2026-11-29

## Decision

Automated functional acceptance completed on the supplied local evidence.
HOLD for main merge and production deployment. No new optimization project,
schema change or provider provisioning. Application/browser candidate:
c310fd4ea5b021e8eb96f3503a805ce1d0531bb2. Metrics test-only change:
ce0177cdff814d6b4e4f5800f8a19791f5815169. Main at review:
e43f073ed12d2cab73fd467161275422dc114c34. Review before consolidation:
40 commits ahead, zero behind, 113 changed paths, 63 added, 47 modified,
3 removed, no migration files or dependency lockfile/requirements changes.
This consolidation retires the one-off pinned workflow, updates evidence
and does not alter application or normal CI behavior.

## Retained production changes

| Area | Retained behavior |
| --- | --- |
| Frontend startup | Lazy Classes route, shared directory post-subscription reconciliation |
| Dormant UI | Remove unreferenced global search dialog and demo assignment modules; keep retired-route recovery |
| Institution grants | Indexed per-institution grant selection, stable tie handling |
| Shared board | Reuse checkpoint encoding, batch existing board/visit/annotation reads; preserve locks, PIN and exact save guards |
| Personal teaching | Avoid identical acknowledged viewport resend; skip empty backend update lookup |
| Weekly timetable | Filter existing/skipped occurrences before locks; recheck under lock; explicit PostgreSQL lock targets |
| Student memory | Count-only metadata index, bounded batching and existing visibility rules |
| Document preview | One validated bounded PPTX archive read; safe streaming response closure |
| Board materials | Bounded read poll; authorization and cancellation retained |
| Accounting | PostgreSQL scalar column-size measurement; read-only schema, teaching, infrastructure diagnostics |

Three retired runtime experiments (incremental signed checkpoint delta,
student SQL projection, original preview memo) must remain absent from
runtime integration; offline checkpoint/projection diagnostics are retained
for research only. No automatic orphan deletion, deduplication, retention
policy change or infrastructure rewrite. See experiment-retirement report.

## Evidence and limits

- Source/frontend: final application archive and Git HEAD matched c310fd4;
  1106 static files, 25 standalone Python tests, 575 frontend tests, build
  passed with one explicit unchanged local wrapper exception.
- Backend: 582 passed and one metrics skip in full disposable PostgreSQL run;
  the skipped case independently passed later. No single 583-pass run.
  123 focused backend passes; 12 PostgreSQL PIN race cases passed.
- Browser: 43/43 in 376.343s, exit 0. Directory race red before/green after,
  3 managed teacher repetitions. Earlier ink reload flake cause unconfirmed.
  Browser-specific connection age zero verified; one diagnostic connection
  after suite, not evidence of peak or production capacity.
- Redis: independent corrected-backend workers 400/400/429/400, PASS.
  Shared-cache provider failure/load behavior is not universally certified.
- Restore: owner confirmed fresh disposable synthetic PostgreSQL restore.
  Not production object/media or disaster recovery proof.
- Existing local database: earlier read-only schema report 51 tables, no
  missing columns or pending migrations, eight teaching findings zero,
  institution integrity zero findings. Checks are point-in-time, local
  only; not complete schema equivalence, active-board or production proof.
- Performance: see automated acceptance metrics, no network SLA. Final
  entry JS 440.56 kB / gzip 128.65 kB. Prior main entry 453.92 kB / gzip
  131.48 kB (approximately 2.9% smaller raw, 2.2% smaller gzip; local build
  comparison, not measured page transfer). Offline delta experiment results
  did not justify runtime maintenance. Do not claim its gains in production.
- GitHub isolated acceptance did not execute jobs due to billing; no retry.
  Remove stale branch-only workflow pinned to pre-fix d6a5786. Preserve normal
  backend/frontend/browser workflows, required checks and historical evidence.

## Operations / cost review

No production provider measurements supplied. Earlier local PostgreSQL
database size 18,511,551 bytes; cluster max_connections 100; cumulative
counters are not per-request or production sizing. Local storage audit:
11 assets 6,026,106 bytes; 2 old potential orphan candidates 768,295 bytes,
not safe to delete. No actual provider savings established.

Collect sanitized actual deployment SHAs, frontend/backend build mapping,
service replicas, process workers/threads, PostgreSQL connection ceiling and
peak usage, Redis memory/evictions, CPU/RSS and storage/egress/backup usage
with monthly itemized invoices. No secrets, full env dumps or private data.
Connection budget across replicas and threads must leave headroom for
maintenance/administration; browser test settings are not deployment settings.
Keep Redis and storage authorization; do not resize or remove services
without measured workload and rollback plan. Compare identical workloads
before/after deployment, not synthetic API payload percentages as bill savings.

## Owner/manual acceptance — OPEN

Use D01–D15 from INTEGRATED_RELEASE_ACCEPTANCE_20261128.md as the scenario
checklist only; its old PR/candidate details are historical. Record candidate,
date, practice actor/device and PASS/FAIL/BLOCKED for each. Use synthetic
practice records in an explicitly authorized isolated environment; no real
account suspensions or production data writes. Native Windows board pen/palm,
actual phone QR and manual code, lesson handoff, exact ink replay, revocation,
recovery, offline and viewport checks cannot be replaced by headless tests.
Do not expose existing isolated test services to public networks.

## Release decision — OPEN

Confirm target deployment configuration, current schema/migration plan
(read-only), production database and media backup with restore strategy,
previous frontend/backend versions and rollback compatibility, operational
capacity/cost, owner manual evidence and explicit merge/deploy approval.
No candidate migration files added does not establish target database
readiness. Normal CI required checks remain; independent local evidence
does not grant branch-protection bypass. Any product change invalidates
affected evidence and requires scoped retest, not endless reruns of unchanged
code. Keep owner local wrapper edit and test evidence. Retain disposable
containers until evidence is secured and owner authorizes exact-name cleanup.
