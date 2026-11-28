# Release hardening — storage diagnostics

Reconciles the read-only reporting commands from #349 with extra Windows traversal safeguards, bounded directory entries and batched reference checks, including legacy Resource.storage_key. No deletion command, no migration, no automatic file cleanup.

Run on verified local development configuration, from repository root:
```bat
python backend\manage.py classroom_storage_report --max-memories 500
python backend\manage.py classroom_orphan_storage_audit --max-files 1000 --max-entries 50000 --min-age-hours 48
```

Storage report uses DB metadata for original uploads, counts derivative references and native records, and estimates JSON bytes for a bounded recent sample. It is not actual disk use, PostgreSQL JSONB/index/TOAST size, bandwidth, billing, or total live-stage/annotation/viewport bytes. Shared asset keys can inflate metadata totals.

Orphan report scans only fixed original and rendered Library subtrees of configured local storage, never arbitrary paths; skips symlinks/reparse points (including ancestors), recent files, and nonregular entries. File and entry caps, read failures and skipped links are reported. Metadata references are checked in batches of 200; direct legacy Resource.storage_key is also checked. S3 is refused; use separately reviewed provider inventory. A candidate is NOT proof of safe deletion. Audits are not an atomic filesystem/database snapshot; run on quiescent local storage for meaningful evidence. No file names, content or keys emitted by report. Missing root/subtrees mean no inspected files, not proof that all objects are referenced.

Existing explicitly requested Library removal callback now rechecks asset original/rendered and direct legacy resource keys immediately before its existing storage deletion; errors defer deletion. This narrows the reference race, does not eliminate the gap between query and delete, and is not a new bulk cleanup mechanism. Retention of Class Memory and legacy imports remains mandatory.

Local source/frontend: scripts\release_acceptance.cmd. Read-only diagnostics: python backend\manage.py check. Isolated test DB AND cache only: python backend\manage.py test classrooms.test_storage_report classrooms.test_orphan_storage_audit classrooms.test_library_memory_lifecycle --noinput. Full runtime tests and production storage inventory remain pending. No production change or main merge.
