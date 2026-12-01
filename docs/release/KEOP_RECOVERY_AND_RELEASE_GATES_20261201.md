# Recovery and release gates — 2026-12-01

Base 8b003494f0569d4c0317b322b23c7c065656b1b6. Owner confirms latest media-structure increment worked; raw exact-head Docker output not supplied. Previous actual local reconciliation: 70/70 historical snapshots parsed, 10/10 class/resource pairs, zero observed integrity findings, two unmatched original files (768295 bytes) retained. Shared Redis not configured locally. No actual backup generation or production service verification provided.

## Offline checks

Existing backup verifier gains --pg-restore (absolute path to operator-trusted installed client, matching or compatible dump version). Uses only pg_restore --list --format=custom from already rehashed open dump on stdin; no database arguments, shell, SQL generation, network calls by verifier, or raw TOC output; 60-second subprocess timeout. Official PostgreSQL reference https://www.postgresql.org/docs/18/app-pgrestore.html. TOC success is NOT a data-block, SQL safety, schema compatibility or restoration test. Client trust and sandboxing remain operator responsibility; do not inspect untrusted dumps with privileged client.

Optional --inventory-sha256 reads fixed media-inventory.json (8 MiB max) only after both artifacts match. The SHA-256 must come from independently protected capture evidence, NOT calculated now from suspect data. Inventory must describe ALL regular files expected in this generation (including extra retained media), independently established at capture time, with exact relative keys, lengths and SHA-256. Bind to exact dump and archive digests and backup commit. The verifier compares all members by exact case-sensitive key and content hash, no extraction; missing, extra and mismatched counts only. No raw keys, manifests, backup files or TOC output in Git/chat. A capture-time file inventory match does NOT establish correspondence to actual dump rows or historical recoverability unless independent capture evidence demonstrates it; it does not inspect DB row contents.

Inventory schema (illustrative, not a manifest to generate retroactively):
```json
{"format_version":1,"backup_commit":"ACTUAL_SOURCE_SHA","database_sha256":"ACTUAL_DUMP_DIGEST","private_media_sha256":"ACTUAL_MEDIA_DIGEST","files":[{"key":"resource-assets/actual-relative-key.pdf","bytes":123,"sha256":"ACTUAL_FILE_DIGEST"}]}
```

Only if a real independently recorded generation exists:
```cmd
python -B -m scripts.keop_backup_verify --bundle "D:\\private-backups\\reviewed-generation" --expected-commit ACTUAL_BACKUP_COMMIT --inspect-media --pg-restore "C:\\Program Files\\PostgreSQL\\18\\bin\\pg_restore.exe" --inventory-sha256 TRUSTED_CAPTURE_INVENTORY_DIGEST
```
Replace paths and placeholders; omit optional inventory/TOC options when independent inventory or compatible client unavailable and keep those gates pending. Do not create a fake inventory, install anything automatically or change any DB. Exit 0 only for requested matching checks; restore_readiness always UNVERIFIED. Six new standalone tests expected 207 Python / 649 frontend; tests simulate client, not actual pg_restore. Existing source/backend Docker scripts remain exact committed archive builds.

## Owner decision and actual evidence required

| Gate | Evidence / proposed target (not approved) | Current disposition |
|---|---|---|
| RPO/RTO | Proposed 24h maximum data loss and 4h recovery for initial pilot; assess school timetable impact and approve or revise | Not approved |
| Retention | Proposed daily paired generations, 7 daily and 4 weekly, encrypted off-host copy, separate access and manifest trust; verify cost/contract | Not approved |
| Backup capture | Write-fenced or proven coordinated DB/media generation, manifest, inventory, job success, secret/config recovery channel | Missing |
| Offline backup inspection | Real trusted bundle reports, actual pg_restore TOC and independently captured inventory match | Pending actual inputs |
| Restore | Separately authorized isolated target, compare schema/counts, all references, ACL, historical replay, data cutoff and elapsed time | NOT AUTHORIZED |
| Production service | Actual Django deployment mapping, Redis shared primary/noeviction capacity/timeouts, private durable storage, database connection headroom and secure runtime settings | Unverified |
| Production image | Exact candidate source/backend, application and OS CVE audit, SBOM; no release from unscanned image | Pending current evidence |
| Classroom acceptance | Existing practice C01–C10 and D01–D15, physical board/QR/stylus and 45–60 minute lesson, real failure/handoff/replay tests | Pending |
| Governance | Issue #252, #251, #356, branch protection #255, accountable owner release signoff; no merge/deploy without permission | HOLD |

A current local report cannot replace actual production backup or restore evidence. Do not create new databases, run migrations, flush caches, provision services, access production DB through tunnel, delete unmatched files, change provider settings, merge or deploy. No release approval. This document consolidates known gaps, not an exhaustive independent re-audit of all issues or a declaration of completion.
