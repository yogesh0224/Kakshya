import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Library clears sensitive state on account changes and fences pending I/O', () => {
  const page = read('src/pages/LibraryPage.jsx')
  assert.match(page, /subscribeToAuthChanges\(\(\) => \{/)
  assert.match(page, /authVersion\.current \+= 1/)
  for (const reset of ["setResources([])", "setShareId('')", "setManageId('')", "setStorageUsage(null)"]) {
    assert.ok(page.includes(reset), reset)
  }
  assert.match(page, /startedVersion !== authVersion\.current/)
  assert.match(page, /const result = await uploadLibraryAsset\(file\)[\s\S]*?if \(startedVersion !== authVersion\.current\) return/)
  assert.match(page, /const result = await deleteLibraryAsset\(item\.assetId\)[\s\S]*?if \(startedVersion !== authVersion\.current\) return/)
  assert.match(page, /shareResourceWithClass\(classItem\.id, resource, visibility\)[\s\S]*?if \(startedVersion !== authVersion\.current\) return/)
})

test('teaching workspace invalidates PIN and stale QR responses on account changes', () => {
  const page = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  assert.match(page, /subscribeToAuthChanges\(\(\) => \{/)
  assert.match(page, /authEpoch\.current \+= 1/)
  assert.match(page, /pinRequestVersion\.current \+= 1/)
  for (const reset of ["setPrivatePin('')", "setPinIssued(false)", "setData(null)", "setScanner(false)"]) {
    assert.ok(page.includes(reset), reset)
  }
  assert.match(page, /getInstitutionTeacherWorkspace\(orgId\)\.then\(\(result\) => \{[\s\S]*?startedEpoch !== authEpoch\.current/)
  assert.match(page, /resolveManualShiftCode\(manualCode\)[\s\S]*?startedEpoch !== authEpoch\.current/)
  assert.match(page, /issueMyInstitutionPin\(orgId, replace\)/)
})

test('backend PIN revocation shares institution lock and is independently audited', () => {
  const services = read('backend/classroom_access/services.py')
  const institution = read('backend/classrooms/institution_views.py')
  const admin = read('backend/operations/billing_views.py')
  assert.match(services, /def revoke_teacher_pins_for_membership_change/)
  assert.match(services, /teacher_daily_pin_revoked_on_access_removal/)
  assert.match(services, /Institution\.objects\.select_for_update\(\)\.get\(pk=institution\.pk\)/)
  assert.match(institution, /ClassMembership\.objects\.filter\([\s\S]*?revoke_teacher_pins_for_membership_change/)
  assert.match(institution, /if removed_teacher and not ClassMembership\.objects\.filter/)
  assert.match(admin, /revoke_teacher_pins_for_membership_change/)
})

test('uploads are scoped and throttled before parsing, private views never cache', () => {
  const views = read('backend/classrooms/views.py')
  const settings = read('backend/kakshya/settings.py')
  const institution = read('backend/classrooms/institution_views.py')
  assert.match(views, /throttle_scope = "library_upload"/)
  assert.match(views, /if self\.request\.method == "POST":[\s\S]*?return \[ScopedRateThrottle\(\)\]/)
  assert.match(settings, /"library_upload": os\.environ\.get\("KAKSHYA_LIBRARY_UPLOAD_RATE", "30\/hour"\)/)
  assert.match(institution, /class InstitutionTeacherWorkspaceView\(PrivateClassroomResponseMixin, APIView\)/)
  assert.match(institution, /class InstitutionOverviewView\(PrivateClassroomResponseMixin, APIView\)/)
  assert.match(institution, /class InstitutionMemberCreateView\(PrivateClassroomResponseMixin, APIView\)/)
})

test('web links reject non-web schemes and credentialed destinations at UI and API', () => {
  const page = read('src/pages/LibraryPage.jsx')
  const api = read('backend/classrooms/serializers.py')
  assert.match(page, /function validLibraryLink\(value\)/)
  assert.match(page, /\['http:', 'https:'\]\.includes\(parsed\.protocol\)/)
  assert.match(page, /!parsed\.username && !parsed\.password/)
  assert.match(page, /!name \|\| !validLibraryLink\(url\)/)
  assert.match(api, /parsed_url\.scheme\.lower\(\) in \("http", "https"\)/)
  assert.match(api, /not parsed_url\.username/)
  assert.match(api, /not parsed_url\.password/)
})

test('asset listing redacts revoked class association metadata and keeps query count bounded', () => {
  const access = read('backend/classrooms/access.py')
  const view = read('backend/classrooms/views.py')
  const serializer = read('backend/classrooms/serializers.py')
  const regressions = read('backend/classrooms/test_storage_budgets.py')
  assert.match(access, /def accessible_teacher_classroom_ids\(user\):/)
  assert.match(access, /role=ClassMembership\.Role\.TEACHER/)
  assert.match(access, /status=ClassMembership\.Status\.ACTIVE/)
  assert.match(access, /institution_role_allows_class_role\(/)
  assert.match(view, /allowed_classes = accessible_teacher_classroom_ids\(request\.user\)/)
  assert.match(view, /classroom_id__in=allowed_classes/)
  assert.match(view, /to_attr="_authorized_class_links"/)
  assert.match(serializer, /getattr\(obj, "_authorized_class_links", \(\)\)/)
  assert.doesNotMatch(serializer, /for item in obj\.class_resources\.all\(\)/)
  assert.match(regressions, /def test_revoked_school_class_names_and_ids_are_not_exposed_by_owned_assets/)
  assert.match(regressions, /def test_pausing_class_assignment_hides_class_links_even_with_school_role/)
  assert.match(regressions, /test_library_class_links_are_owner_scoped_and_query_count_is_bounded/)
})

test('Library upload requires a teacher, but old owned files can still be cleaned up', () => {
  const view = read('backend/classrooms/views.py')
  const tests = read('backend/classrooms/test_storage_budgets.py')
  const post = view.slice(view.indexOf('class ResourceAssetListCreateView'), view.indexOf('class ResourceStorageUsageView'))
  assert.match(post, /if not has_teaching_entitlement\(request\.user\):/)
  assert.match(post, /status=status\.HTTP_403_FORBIDDEN/)
  assert.match(post, /serializer = ResourceAssetSerializer/)
  assert.match(tests, /def test_ordinary_student_cannot_turn_library_upload_into_file_storage/)
  assert.match(tests, /def test_removed_teaching_access_blocks_new_uploads_but_keeps_owned_files/)
  assert.match(tests, /self\.client\.delete\(f"\/api\/library\/assets\/\{asset_id\}\/"\)/)
})

test('request attack matrix covers UUID guessing, student secrecy and revocation', () => {
  const attacks = read('backend/classrooms/test_library_attack_matrix.py')
  assert.match(attacks, /class LibraryAttackMatrixTests\(APITestCase\):/)
  assert.match(attacks, /def test_cross_account_resource_uuids_do_not_bypass_teacher_ownership/)
  assert.match(attacks, /def test_student_cannot_view_private_or_present_only_even_knowing_resource_uuid/)
  assert.match(attacks, /def test_paused_student_loses_class_visible_file_and_preview_access/)
  assert.match(attacks, /def test_signed_out_and_unrelated_user_cannot_read_any_attached_file/)
  assert.match(attacks, /f"\/api\/resources\/\{resource_id\}\/\{suffix\}"/)
  assert.match(attacks, /b""\.join\(visible\.streaming_content\)/)
  const pin = read('backend/classroom_access/test_pin_reveal.py')
  assert.match(pin, /check_teacher_daily_pin\(/)
  assert.match(pin, /def test_school_removal_invalidates_pin_even_after_reassignment/)
})
