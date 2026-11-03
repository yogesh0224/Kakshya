# Class Memory cost model and retention safeguards

**Scope:** engineering operating notes for private Kakshya assets and immutable lesson replay. The project currently uses Django/PostgreSQL; local files or optional private S3-compatible storage. The budget and transfer changes on this branch **do not create tables or change existing data**.

## Separate billable surfaces

| Surface | Stored where | Growth driver | Current control / limitation |
| --- | --- | --- | --- |
| Teacher original PDF/PPTX/images | Private filesystem or S3-compatible storage (ResourceAsset.file) | Each **new upload** once, not once per student or class association | Per-file 25 MiB default; per-account original upload cap 2 GiB default; current owner usage API |
| Optional rendered PPTX PDF | Same private object storage (ResourceAsset.rendered_pdf) | New PDF generated/imported for the presentation | Secure authorization and SHA-256 provenance; **size not counted in original-upload budget** |
| Live session JSON, annotation documents, teaching moments | PostgreSQL | Teacher pen/stylus samples, edits, revisits, whiteboards | Revision checks and safe save order; **no account-level aggregate ink budget yet** |
| Immutable committed Class Memory | PostgreSQL (ClassMemory.snapshot JSONB) | Full point-in-time stroke snapshots per visit plus final annotation state | Access-time visibility redaction; teacher summary and exact-detail reads; **same strokes may appear in multiple historical representations** |
| Class Notebook | Browser UI reading server history | Frequency and size of history/API calls | Teacher overview requests 3 metadata-only summaries; exact lesson opens one detail. Teacher notebook and student history still have legacy full-list paths |
| Offline student copy | Browser-managed local download/cache, if authorized | Device storage and re-downloads | Current auth/revalidation; not another server-side uploaded ResourceAsset |
| Backups/replicas/egress | Hosting provider | Retained original and derived bytes, DB snapshots and file downloads | **Not covered by per-account original-upload quota** |

Sharing one existing Library asset with five classes creates resource links, **not five physical copies**. Re-uploading the same binary is still a new ResourceAsset today: this change does **not** deduplicate by content hash.

## Budget guardrails

- `KAKSHYA_MAX_UPLOAD_BYTES` defaults to **26,214,400 bytes** (25 MiB) for each upload.
- `KAKSHYA_TEACHER_ASSET_QUOTA_BYTES` defaults to **2,147,483,648 bytes** (2 GiB) of **original uploads per account**. Set a positive integer before deploying; set a lower/higher value according to the trial capacity plan. Existing over-budget accounts keep their files but cannot upload more.
- A new upload passes the usual file safety validation. The server takes a database row lock on the uploader and runs one indexed account-scoped `COUNT/SUM(size_bytes)` aggregate. It refuses a would-be overflow **before storing a new asset**. Simultaneous API uploads by the same teacher share the same lock.
- Over-quota response: HTTP **409** with `code=original_upload_quota_exceeded`, current original-upload bytes and remaining quota. Nothing is automatically deleted.
- GET `/api/library/storage-usage/` returns only the authenticated owner's `asset_count`, `original_upload_bytes`, `original_upload_quota_bytes`, and `original_upload_remaining_bytes`. This is *not* a full cloud-billing meter; no other teacher's file names or paths are returned.

A 2 GiB account cap does **not** imply 2 GiB total cloud use. Derivative PDFs, Postgres ink, full database backups, S3 object versioning, network egress and replication must be budgeted separately.

## Teacher-controlled file removal and Class Memory preservation

The Library has two distinct actions:

1. **Remove from class** deletes one owned `Resource` link only. This is a deliberate user action. Django refuses it (HTTP 409) when a `TeachingMoment.resource` foreign key protects the original lesson or if the class is not writable. It does **not** delete the original file shared with any other class.
2. **Delete from Library** applies only once all class links have been removed, including private links. The teacher sees a second irreversible confirmation. The owner-only `DELETE /api/library/assets/<uuid>/` locks the account (same order as upload-budget admission), checks for any `Resource` references, then deletes the asset row guarded by FK PROTECT. Another teacher cannot delete that asset or inspect its class link IDs.

The API schedules physical deletion of the original file and any rendered-PDF derivative **only after** the database transaction commits. It skips an object key shared by another legacy asset record and logs any object-store deletion failure. Such failures can leave orphan storage bytes, so **a future reconciliation process and object inventory are still required**; do not claim immediate cloud-billing reduction if storage reports failure. No saved ink or historical teaching moment is deleted automatically.

Library class-link lists are preloaded in bulk and scoped to the uploader. Use the **Not in a class** filter to find safe-to-delete files. Keep links to historical teaching intact and choose visibility controls rather than forcing a cascading delete.

## Transfer optimization

Browsers that send `Accept-Encoding: gzip` receive compressed, private, non-cacheable JSON for **Class Memory list and individual detail only**. Django's standard GZipMiddleware supplies compression and randomized length padding. Non-gzip clients keep plain JSON. This does not compress/rewrite files in storage and does not touch streaming PDF/PPTX/media responses. Compression takes CPU roughly proportional to response bytes and reduces transmitted bytes; actual savings depend on each lesson's content. Avoid global caching of authenticated teacher/student replay.

Independent CI PostgreSQL 16.15 synthetic fixture of **26 lessons x 6 moments**:
- Legacy full list before batching: **57 SQL queries, 382,415 JSON response bytes**, in-process p95 around **139ms**.
- After safe bulk authorization: full list **6 SQL queries**, but the uncompressed response is still about **382KiB**.
- Teacher-only 26-record summary: **5 SQL queries, 5,870 bytes**, in-process p95 around **7.3ms**.
- Actual PostgreSQL query plans for the 26-row fixture executed in <1ms. This fixture does not represent production staging, concurrent teachers or network p95.

The gzip changes require fresh CI measurements for *wire bytes* with `Accept-Encoding`. Do not assume all 382KiB are always transferred when a reverse proxy already compresses responses.

## Capacity planning

Approximate monthly cost inputs (not a provider price quote):

1. Stored originals = total uploaded asset bytes **still retained**; class/student references do not multiply this.
2. Stored derivatives = original-to-PDF conversions and any other generated previews, independently of original size.
3. PostgreSQL growth = immutable memory JSON + retained teaching moment snapshots + annotation documents, indexes and WAL. Similar strokes can occur in all three.
4. Backup/replica usage = retention policies × DB and object bytes; depends on provider and snapshot method.
5. Download egress = sum of compressed (if supported) API bytes plus original file, preview and embedded media bytes *actually downloaded*; rises with reader and session volume.
6. Request/computation cost = API and object-storage request counts, JSON serialization/gzip and PDF/PPTX parsing/preview work.

Illustration: **100 teachers x 100 uploads x 10MiB = ~97.7GiB of original files**, before PDF derivatives, database ink, replicas, backups or network traffic. This example is not a forecast of your real bill. Most billable components scale with bytes and requests, not mathematically exponentially; a quickly growing number of users and repeated large downloads can still make the bill escalate.

## Next work, requiring separate review

1. Add permission-preserving student history metadata with *no hidden-lesson count or cursor side channel*. The earlier full student+teacher paging attempt failed slow-network tests and must not be reused without regression proof.
2. Make teacher Notebook use bounded summary pages and request exact lesson detail when using saved handwriting/reuse. Preserve older-lesson navigation and exact per-moment snapshots.
3. Budget **generated** PDF bytes and DB ink bytes, potentially with an indexed persistent usage summary and reconciliation job. This involves new schema and needs an owner-approved migration and storage cleanup plan.
4. For repeated identical uploads, consider content-hash dedup **scoped to uploader and access policy**, with safe concurrent object creation and reference counting. Avoid global dedup that could reveal another teacher's private file.
5. Track real storage-provider bytes/versions, backup retention, compressed egress, heavy-classroom p95/p99, and realistic 10/100/1,000 lesson workloads in disposable CI/staging.
6. Keep immutable lessons and protected assets until a documented legal/data-retention policy and a tested export/restore workflow permit archiving. Never silently delete Class Memory to cut cloud costs.

**Local safety:** Do not run Django tests, perform migrations, delete files, or apply quota maintenance SQL against the owner's persistent `kakshya` PostgreSQL database. Use CI's disposable database for tests. `python backend\\manage.py check --database default` and frontend `npm run check` are safe read-only checks.
