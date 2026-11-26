# Backend security, privacy and storage pass — 26 November 2026

**Scope:** `feat/institution-school-pilot-flow-20261124`, draft PR #349. Review and code changes only; no production deployment, data migration, deletion, or retention purge.

## Shipped on the feature branch (not verified in Django yet)

### 1. Bounded personal teaching writes

- New `backend/teaching/payload_limits.py`: 1,500,000-byte teaching stage, 500,000-byte individual annotation document, at most 1,600 strokes with 5,000 points per stroke. JSON must be serializable without nonfinite numbers.
- The personal `PATCH /api/teaching-sessions/<id>/state/` and `PUT /api/teaching-sessions/<id>/annotations/` APIs validate before saving; reject invalid/large data with 400, leaving existing revision/ink unchanged.
- Under the native `TeachingSession` row lock, services cap a lesson at 100 whiteboard sheets, 1,000 teaching visits, and 400 annotated targets. Idempotent retry keys and updates to existing annotation targets remain permitted at the ceiling; Finish/hand-over remains possible.
- Board checkpoints keep their independent stricter whole-snapshot schema (20 boards, 400 visits, 160 pages, 1,500,000 bytes). Shared-board code reuses the generic count-limited write services but does not use the personal per-annotation byte validator. The shared-board limits are below the shared count ceilings.
- **Policy tradeoff:** These are safety budgets for *new writes*, not retroactive modifications to existing Class Memory. A teacher approaching a ceiling can finish a lesson and start another, but the UI should eventually display usage before a limit is reached. Per-lesson total DB footprint is still not precisely metered.

### 2. Anti-cache protection for sensitive authenticated APIs

- Reused `PrivateClassroomResponseMixin` across personal teaching state, whiteboards, teaching moments, annotation documents, teaching Finish, memory reuse/bookmarks; plus class directory/detail, roster, join requests, public class lookup, storage usage, institution invites, class assignment and member operations.
- These responses set `Cache-Control: private, no-store`, `Pragma: no-cache`, and `X-Content-Type-Options: nosniff`, including forbidden responses.
- The existing compressed Class Memory JSON response adds Pragma/nosniff too while retaining gzip handling. Protected file bytes remain on their separate, permission-checked routes.
- **Boundary:** HTTP headers are defense in depth. Browser/edge caching rules, object-store ACLs, upload/media routing, CDN behavior, and server logs still require a deployment audit.

### 3. Memory history pagination without legacy response changes

- Teacher-only `GET /api/classes/<class-id>/memories/?view=page&page=1&limit=20` returns a result object with `results`, `page`, `has_more`, `next_page`. Limit is 1–50; page <=10,000. Filters history to the authenticated teacher and applies the existing per-resource ownership projector in one bounded batch.
- The existing teacher `view=summary` remains snapshot-free, and the historic default full-history array remains unchanged. This is an *opt-in* backend improvement; it will not reduce regular frontend traffic until callers adopt it.
- Student access to teacher full-history pagination is denied. Student-safe history continues through the existing projected legacy response; any future student pagination must avoid leaking existence/count of invisible lessons.

### 4. Reliable Class Memory titles

- The personal Finish API rejects non-string titles and user-entered titles longer than 255 characters with HTTP 400 **without ending the session**.
- The shared `end_teaching_session` service bounds final generated titles to `ClassMemory.title.max_length` (255) so a long institutional class name plus subject cannot cause a database error and roll back the saved lesson. This changes only the label, not the immutable teaching snapshot.
- Regression tests cover an oversized personal title followed by successful finish, and a generated title too long for the database field.

### 5. Read-only storage accounting

- `python backend/manage.py classroom_storage_report --max-memories 5000` reads aggregate classroom count, active session count, original Library asset count and metadata bytes, number of rendered-PDF references, Class Memory count, and an approximate UTF-8 serialized size of a bounded most-recent snapshot sample.
- The diagnostic prints **no** user names, asset paths, student data, or snapshot contents. It has no destructive operations, no S3 HEAD request per object, no migrations and no writes.
- **Not full disk usage:** excludes actual PostgreSQL JSONB/index/TOAST overhead, derived PDF sizes, remote orphan objects, backups, replication, bandwidth, etc. A sampled total must not be mistaken for full database size or a billing amount.

## Test files added

- `backend/teaching/test_payload_limits.py`: oversized stage/ink, invalid stroke shape, session-count ceilings with retry semantics, private response headers and safe Class Memory title commits.
- `backend/teaching/test_memory_pagination.py`: bounded teacher pages, other teacher exclusion, student denial, legacy array and summary compatibility, invalid pagination.
- `backend/classrooms/test_private_response_headers.py`: authenticated personal/institution API no-store headers and denied-response caching.
- `backend/classrooms/test_storage_report.py`: sample ceiling, aggregate-only output and invalid limit handling.

## Windows in-memory test log follow-up (26 November 2026)

- Uploaded console run on `bc6cb0bc`: the 17-case new backend suite reached execution but ended with **5 errors**; the 54-case mixed backend suite ended with **10 errors and 2 failures**. This is **not** a PostgreSQL permission error, because the opt-in temporary SQLite database was created and destroyed successfully.
- The 15 errors were fixture setup mistakes: multiple Django `User` fixtures omitted email values despite a unique `authenticate_user.email` constraint. Added distinct `@example.test` emails to each affected test account, without changing any real account data.
- The two failures occurred in established personal teaching tests that use metadata-only ink strokes such as `{"id": "original"}`. The new personal-write validator incorrectly required `points` on *every* stroke, which would break valid old draft payloads. Restored compatibility with missing `points`, while still rejecting malformed *present* point arrays and preserving the 1,600-stroke / 500 KB / 5,000-points-per-stroke limits.
- Added a dedicated test proving legacy ID-only strokes can be saved and that rejected oversized updates do not overwrite them. These fixes have source-contract review, **not a completed local Django retest yet**.
- After updating the branch, rerun both SQLite suites shown below and report any new first failure. **Do not point Django `test` at your current application database.**

## Outstanding security and privacy work

1. **Emergency revocation and unfinished board lessons:** School/planned teacher removal is guarded on the current draft branch, but security-critical global account/entitlement suspension must remain possible. Design an audited, tightly scoped recovery process for unsaved checkpoints without restoring revoked teacher authority.
2. **Storage lifecycle policy:** Decide school ownership, retention periods, archival/export, subject-access/deletion, consent and student privacy before creating any irreversible Class Memory/resource cleanup. Keep immutable historical trace and referenced resources protected until policy review.
3. **Derived-object space and orphan reconciliation:** Original Library uploads already have per-user quotas, but rendered PDFs, database ink, orphaned objects and backups need separate metering/budgets and safe retryable cleanup queues.
4. **Full-history legacy reads:** The old unpaginated API can still load a whole class's snapshots. Transition the frontend to `view=summary` and `view=page`, then consider retiring the unbounded route with a planned compatibility gate.
5. **Request-body limits:** Django write validators bound stored objects *after JSON parsing*. Set/request-test reverse-proxy and application upload/body limits so large unwanted JSON is rejected before expensive parsing.
6. **File hosting and secrets:** Independently verify private S3/volume mounts, public-access blocks, PDF-render conversion/storage access, HTTPS cookie policies, Redis presence/rate-limit configuration, and backup encryption.
7. **Legacy role mismatch and roster count consistency:** See `CLASS_BACKEND_BOUNDARY_AUDIT_20261126.md`; no policy decision or migration made here.

## Local test commands (disposable Django test database)

```powershell
git status --short
git fetch origin
git switch feat/institution-school-pilot-flow-20261124
git pull --ff-only
python backend/manage.py check
python backend/manage.py migrate --check
python backend/manage.py test teaching.test_payload_limits teaching.test_memory_pagination classrooms.test_private_response_headers classrooms.test_storage_report --settings=kakshya.test_inmemory_settings
python backend/manage.py test teaching.tests teaching.test_institution_personal_session_boundary classrooms.test_board_turn_revocation classroom_access.test_room_presence --settings=kakshya.test_inmemory_settings
npm run check
```

Optional **read-only** diagnostics on a local or approved environment with expected database configuration:

```powershell
python scripts/classroom_local_doctor.py --check-schema
python backend/manage.py classroom_storage_report --max-memories 1000
```

Django's `test` command creates and resets a **test database**, and must never run against your existing Kakshya application database. If your PostgreSQL user lacks `CREATEDB` permission, use `--settings=kakshya.test_inmemory_settings` on the `test` command as shown above. This mode requires no separate PostgreSQL database or persistent SQLite file: it forces an isolated SQLite `:memory:` database, local test cache, temporary media storage and local email backend, and refuses runserver/migrate/shell or other non-test commands. Your normal Django settings, actual database and files remain untouched. You may still see Django print “Creating test database for alias 'default'”; that refers to the temporary in-memory database, not your PostgreSQL database. **Caveat:** SQLite tests do not verify PostgreSQL `SELECT FOR UPDATE` locking, JSONB behavior or production race conditions. Those still require a separate authorized PostgreSQL test environment when release readiness is evaluated.

The storage report can inspect sensitive DB aggregates but only prints totals. Check your connection before running commands.

**Release gate:** These commits were made through the GitHub connector. We can inspect source contracts, but cannot execute Django/npm/physical hardware tests in that connector. Do not merge/deploy or change production feature flags until a green local and CI run and owner device acceptance. GitHub PR checks may still be failing; their logs must be reviewed before release.
