# Emergency teacher suspension, acknowledged board recovery & storage reconciliation

**Development status — 26 November 2026:** Changes are on draft PR #349 / `feat/institution-school-pilot-flow-20261124` only. No production deployment, database migration, live data update, or media deletion. Django execution is still pending local verification.

## Threat and recovery boundaries

A stolen or compromised school-teacher account must be disabled immediately; an unfinished smartboard lesson must not override security revocation. A PIN-only shared board cannot become a Django personal login and must not regain classroom authority when account access is revoked.

### New suspension behavior

- Existing platform administrator account action `PATCH /api/admin/users/<user-id>/` supports `{"is_active": false}` (full emergency suspension) and `{"teaching_enabled": false}` (removes teaching entitlement without disabling the user's login).
- When either field is explicitly set to false, outstanding institution daily teacher PINs are revoked and rotated under each affected institution lock; repeating suspension is idempotent. All institutions with current/past membership or outstanding PINs are locked, including ones without a PIN yet, so re-enabling a user cannot silently reuse an old classroom PIN.
- Account suspension does **not** automatically end or overwrite an unfinished board lesson. The board's normal read/checkpoint/finish APIs continue enforcing current teacher account + classroom assignment + valid daily PIN and reject the revoked user.
- School coordinator planned membership-removal guards remain separate: they still ask a teacher to finish an ongoing lesson first. Immediate **platform security suspension must never be blocked** by an unfinished lesson.

### Staff-only recoverable checkpoint API

A platform administrator can inspect a specific suspended teacher's recent outstanding turns:

`GET /api/admin/users/<teacher-uuid>/emergency-board-lessons/`

Metadata-only response: at most 50 active board sessions, class/institution/shift identifiers, started time, and whether the native server acknowledged at least one checkpoint. No handwriting, materials, PINs or filenames. For recovery:

`POST /api/admin/emergency-board-lessons/<session-uuid>/recover/`

```json
{
  "acknowledge_last_checkpoint": true,
  "reason": "account_compromised"
}
```

Allowed `reason` codes: `account_compromised`, `security_incident`, `teacher_unavailable`, `other`. The server rejects freeform text and unacknowledged confirmation. Only an authenticated **platform staff** account may call these endpoints; an ordinary school coordinator cannot.

The server rechecks, inside a transaction:
- Original session belongs to a genuine institution room/lobby board turn with the correct teacher, shift, persisted device binding and class.
- Original teacher is **currently deactivated** (`is_active=false`); disabling only the teaching entitlement does not authorize this exceptional route.
- Session remains active, with `revision >= 1` representing a previously acknowledged checkpoint. It cannot recover a draft that was only in the smartboard browser RAM.
- If the board state still names a teacher and start time, those identities must match the original turn; no cross-teacher handoff state can be cleared.
- Any scheduled `TeachingPeriod` must belong to the same teacher.

On success: the existing native `end_teaching_session` service commits the server's acknowledged `ClassMemory`, marks the period complete and clears the **matching** active teacher turn. The teacher stays disabled and their PIN revoked. Staff action is recorded in `AdminAuditEvent` (actor, reason code, session/class/institution IDs, last acknowledged revision, resulting memory ID). No raw ink, student names, private files or freeform justification is stored in audit metadata. A second commit is rejected.

**Operational limit:** A network-disconnected appliance may contain ink never acknowledged by Django. Neither this rescue endpoint nor any database query can reconstruct those unsent pixels. Preserve the device securely for a separate owner-approved recovery procedure.

**PostgreSQL-specific release gate:** Stress simultaneous PIN issue/rotation, admin suspension, board checkpoint, and staff recovery with separate DB connections. SQLite tests cannot prove row-lock ordering under true concurrency.

## Storage cleanup: safe reconciliation before deletion

The existing original Library upload quota and resource-reference guards remain. Two improvements on this branch:

1. The existing after-commit file cleanup performs a *second* database check of both `ResourceAsset.file` and `ResourceAsset.rendered_pdf` before `storage.delete`, so a reattached legacy storage key is not erased blindly.
2. New read-only `classroom_orphan_storage_audit` examines only these approved **local FileSystemStorage** prefixes:
   - `resource-assets/`
   - `private/pptx-rendered/`

Example, on a machine where you have verified `MEDIA_ROOT` and DB environment:

```bat
python backend/manage.py classroom_orphan_storage_audit --max-files 1000 --min-age-hours 72
```

It caps traversal (1–10,000 files), ignores files newer than 48 hours by default, does not follow symlinks, batch-checks actual ResourceAsset references, and prints only aggregate file counts and potential byte totals. It discloses no names or storage object paths, and **has no delete mode**. For S3-compatible production storage it fails with an explanatory error instead of enumerating a remote bucket. A truncated scan is clearly labelled.

**A candidate is not a deletion authorization.** Uncommitted uploads, older import paths, explicit archived Class Memory and backup policies may reference objects that have no current ResourceAsset row. Do not remove them merely because the audit calls them candidates. Destructive cleanup requires a separate reviewed policy, retention window, audit log, and production backup/recovery test.

## Regression tests and local verification

New isolated Django test modules:

- `operations.test_emergency_board_recovery`: eleven tests for full suspension and PIN revocation, entitlement-only denial, metadata privacy, explicit confirmation, once-only native Class Memory commit, scheduled-period completion, stale handoffs, changed board binding, unacknowledged checkpoint and nonstaff denial.
- `classrooms.test_orphan_storage_audit`: five tests for scoped bounded local dry-run, privacy, sample limits, non-filesystem denial, and no physical file deletion when another asset references the same storage key.

Use only the **ephemeral in-memory** settings for tests; your real PostgreSQL credentials/records remain untouched:

```bat
git pull --ff-only
python backend/manage.py check
python backend/manage.py test operations.test_emergency_board_recovery classrooms.test_orphan_storage_audit --settings=kakshya.test_inmemory_settings
python backend/manage.py test operations.tests classrooms.tests classrooms.test_board_turn_revocation teaching.tests teaching.test_institution_personal_session_boundary teaching.test_payload_limits teaching.test_memory_pagination classroom_access.test_room_presence --settings=kakshya.test_inmemory_settings
npm run check
```

Never use `--keepdb` or a manually configured test database name that points to an existing application DB. For a read-only local storage inspection use the audit command, but confirm the current database and media directory first.

The new staff-only endpoints are backend contracts for controlled operator tooling. No self-service teacher or school-coordinator UI is created by this change. No schema migration is required.
