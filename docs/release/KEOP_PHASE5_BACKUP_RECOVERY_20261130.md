# Phase 5.6 — paired backup integrity and recovery readiness (#248, #251, #252, #295)

Base fb12e55fe952c7c093ac16644ed12c8cf7556f31; owner reports Phase 5.5 worked and verified, raw operational/Docker reports absent. No actual backup artifacts, provider configuration, restore result, approved RPO/RTO or production rollback evidence supplied. Do not create a second DB or change existing records under current owner constraints.

## Paired backup contract

PostgreSQL contains user/access metadata, classroom links, lesson/ink history and references, not the original or rendered file bytes. A recoverable generation must preserve DB and private media together, including legacy references, derivatives, object versions as required, roles/extensions/locale/version compatibility, deployed source and secure configuration references. A transaction-consistent DB dump alone is not a point-in-time media backup. Coordinate a quiet write-fenced capture or provider-consistent snapshot protocol that includes asynchronous file writers and post-commit cleanup; record actual capture window and consistency method separately. Do not claim cross-system consistency from two timestamps. Restore security secrets/configuration through a protected operator channel, not in a Git manifest. Preserve or invalidate stale authentication/board grants according to incident recovery plan; never restore cached Redis throttle/presence state as authoritative permissions.

New offline verifier scripts/keop_backup_verify.py checks an EXISTING trusted local directory outside the checkout with exactly named required files (other files ignored): manifest.json, database.dump (PostgreSQL custom dump, PGDMP header), private-media.tar.gz (gzip header). This contract is one local export format, not a requirement to decrypt provider backups or convert all provider snapshots. Do not pass encrypted ciphertext to this plaintext-format verifier; use approved encrypted storage and secure authorized verification environment. Fixed filenames, no manifest paths; strict fields, bounded 16 KiB manifest and 128 GiB per artifact, 1 MiB hash chunks, regular files, reject symlinks/reparse points in path components, best-effort before/after metadata comparison and nofollow/nonblock where supported. Trusted quiet local storage only; not race-proof against hostile filesystems, mapped drives or concurrent directory substitution. Header checks do NOT parse dump or archive, gzip validity or tar members. No extraction, subprocess, DB, network, file writes/deletion or restore. Output only aggregate artifact statuses, bytes and validated backup commit/capture time/mode, no paths or digests.

Manifest schema (placeholder values, DO NOT use as evidence):
```json
{
  "format_version": 1,
  "backup_commit": "<full 40 lowercase hex commit actually backed up>",
  "captured_at_utc": "<actual offset-aware capture time>",
  "capture_consistency": "unverified",
  "artifacts": {
    "database": {"bytes": 1, "sha256": "<64 lowercase hex>"},
    "private_media": {"bytes": 1, "sha256": "<64 lowercase hex>"}
  }
}
```

Allowed consistency declarations: quiesced, provider-coordinated, unverified; operator assertions only. Generate expected lengths/digests when capturing known-good backup (e.g. Windows PowerShell Get-Item -LiteralPath and Get-FileHash -Algorithm SHA256 -LiteralPath for each fixed file); keep manifest independently authenticated/protected from tampering and verify later copies against that original, not freshly regenerated checksums of suspect files. No auto manifest generation. Verify backup source SHA independently, not current HEAD unless same. Age is visible but no RPO claimed. A matching checksum against untrusted manifest proves neither authenticity nor completeness. Exit 0 PASS_ARTIFACT_INTEGRITY_ONLY, 2 FAIL_ARTIFACT_INTEGRITY, 1 unavailable/invalid (syntax errors argparse 2). Restore readiness always UNVERIFIED.

After exact archive Docker pass (expected 131 standalone Python / 640 frontend; nine new standalone tests use tiny temporary synthetic bytes, not valid archives or real backup data; not run here), optional only if existing paired bundle conforms:

    python -B -m scripts.keop_backup_verify --bundle "D:\\private-backups\\reviewed-generation" --expected-commit <actual-backup-commit>

Use actual directory and reviewed source SHA, not placeholders. Do not upload/commit backups, manifests or raw file contents to chat/Git; share aggregate verifier report only. No backup required for Docker tests; no permission to create/restore DB granted.

## Recovery/rollback decision gates (operator approval required)

1. Establish acceptable RPO (maximum data loss) and RTO (maximum recovery duration) with owner; record backup schedule, retention, encryption, access control, independently protected manifest, off-host copy and provider failure assumptions. Confirm actual backup job success and coverage; a local artifact match is not this evidence.
2. Review exact deployed and candidate SHA/image digest, migrations and compatibility of both application versions with the actual schema. Confirm no pending migrations using existing read-only migrate --check on intended local target; it does not apply anything. Pin known-good backend/frontend/config mapping; never use an old app version blindly with a changed schema.
3. A restore rehearsal needs a separately approved isolated destination and restricted storage/network/credentials, with no real outbound email or shared production Redis. Current instruction forbids new DB: rehearsal NOT AUTHORIZED, no restore commands executed. When separately authorized, inspect archive safely before restoring, measure elapsed time/data cutoff, verify counts and aggregate reconciliation, login/role/revocation, private file ACL, original and derivative rendering, exact historical ink and lesson replay, new writes, and backup completeness. Do not extract untrusted archives into current media. Do not overwrite the existing database or media.
4. Incident: stop affected writes/rollout through approved operator procedure, preserve evidence and current state, identify whether failure is code-only or data/schema/storage. For compatible code-only rollback, deploy reviewed prior artifact/config only after approval; verify frontend/backend mapping and health/auth/replay. For schema/data/storage recovery, coordinate DB and media generation and explicit loss window; rehearse isolated restore before any controlled cutover. No destructive restore, migration reversal, force-push or cache flush as default response. Reconcile writes since backup; never silently lose committed lessons. If uncertain, HOLD and escalate.
5. Record actual restoration test outcome, observed RPO/RTO, rollback timing, monitoring, operator approval and post-recovery checks. Backup integrity alone is not release approval.

No new DB/service, migration, dependency, worktree, CI, main merge, provider changes or deployment. Phase 5.7 integrated engineering acceptance next. Release HOLD.
