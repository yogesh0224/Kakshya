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
