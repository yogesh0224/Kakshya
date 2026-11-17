# Resource provenance and cross-role access — security audit

Date: 17 November 2026. Staged branch: `security/resource-provenance-20261117`, based on `security/login-shared-device-privacy-20261117` (PR #316).

## Threat model and source-level finding

Kakshya already checks active classroom memberships and the resource's visibility before sharing files, and normal upload creation prevents a teacher from sharing another user's Library asset. However, **existing or imported** `classrooms.Resource` rows can remain inconsistent:

- `Resource.uploaded_by` is Teacher A.
- `Resource.asset.uploaded_by` is someone else.
- `Resource.visibility` is `class-visible`, or the resource is in a recorded lesson.

The read-time student permission boundary in `backend/classrooms/views.py` previously accepted `class-visible` without revalidating the attached asset owner. `backend/teaching/access.py` similarly used visibility alone in student live/saved Class Memory projections. Staff replay based on an old committed lesson could also return the mismatched linked asset.

This review identified a **source-level authorization weakness involving malformed legacy data**, not verified evidence that an attacker can create such a row through today's public APIs or that production has affected rows.

## Safeguard added

The shared `classrooms.access.valid_resource_asset_provenance` check permits a Resource only when:

- it has no attached asset (legacy metadata remains readable; file endpoints still have no bytes to send), **or**
- its non-link asset was uploaded by the same user as the classroom Resource.

The equivalent query predicate (`valid_resource_asset_provenance_q`) protects bulk lists and Class Memory without N+1 asset lookups.

Applied to:

- Personal resource detail, file, preview, rendered PDF and PPTX media authorization via the common `resource_read_allowed` helper.
- Student class resource lists (untrusted mismatched rows are not enumerated).
- Live student stage/moment/annotation projections and saved student Class Memory list and detail filtering.
- Institution Class Memory replay and its file/preview/rendered/media endpoints.

Teacher authorization, class membership checks, and teacher ownership controls remain unchanged. Valid owner-matched classroom resources remain accessible. No data is migrated or deleted.

## Verification

Source-level consistency checks were performed on the staged commits. **Django tests, real HTTP/browser tests and CI have not been executed by the assistant.** These tests were added:

- `classrooms.tests.ClassroomApiTests.test_students_cannot_read_legacy_class_visible_foreign_library_asset`: a mismatched PDF and an asset-attached link are not listed or retrievable; a valid teacher-owned PDF still downloads.
- `teaching.tests.TeachingSessionApiTests.test_student_live_stage_and_saved_memory_redact_foreign_linked_asset`: after a deliberately corrupted asset link, the student's live stage and saved resource trace are hidden.
- `classrooms.test_institutions.InstitutionWorkspaceTests.test_principal_cannot_replay_file_belonging_to_unrelated_library_owner`: an institution admin cannot use replay to access a mismatched Library file.

### Local Windows CMD

```bat
git fetch origin
git switch --track origin/security/resource-provenance-20261117
npm run check
```

With a **verified disposable** Django test database (never the deployed PostgreSQL instance):

```bat
python backend/manage.py test classrooms.tests.ClassroomApiTests.test_students_cannot_read_legacy_class_visible_foreign_library_asset teaching.tests.TeachingSessionApiTests.test_student_live_stage_and_saved_memory_redact_foreign_linked_asset classrooms.test_institutions.InstitutionWorkspaceTests.test_principal_cannot_replay_file_belonging_to_unrelated_library_owner --noinput
```

Test valid class PDFs, private teacher assets, student memories, institution replay, owner/membership removal, and direct file URLs from a second browser before promoting this patch.

## Remaining security risks and release conditions

- **Current DB data quality:** a historical mismatched Resource/Asset reference may become hidden after this patch; this is a safety restriction, not deletion. Investigate any newly hidden file instead of weakening authorization. Any audit should be read-only and run by the owner against a backup/isolated database.
- **Storage bypass:** protect underlying S3/object-store blobs and local media at the infrastructure level. A Django permission check cannot stop access through an accidentally public bucket or public static-media route.
- **Browser caching:** the regular file streams have `Cache-Control: private, no-store`. A separate audit should cover sensitive preview JSON and institution metadata response caching.
- **Source checks vs production:** run isolated Django tests and inspect the deployed reverse proxy/Redis/storage settings. No migrations, merge to `main`, or production deployment were performed.

This is a stacked **draft** change, not a claim of comprehensive security certification.
