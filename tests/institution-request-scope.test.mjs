import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createInstitutionRequestScope, institutionAccessRequiresRecheck } from '../src/lib/institutionRequestScope.js'

test('only the newest overview response in a scope can update records', () => {
  const scope = createInstitutionRequestScope('account-a', 'school-a')
  const first = scope.beginRead()
  const latest = scope.beginRead()
  assert.equal(scope.isLatestRead(first), false)
  assert.equal(scope.isLatestRead(latest), true)
})

test('institution switch or account switch invalidates old response and write', () => {
  const a = createInstitutionRequestScope('account-a', 'school-a')
  const ticket = a.beginRead()
  assert.equal(a.beginWrite(), true)
  assert.equal(a.beginWrite(), false)
  assert.equal(a.isActive('account-b', 'school-a'), false)
  assert.equal(a.isActive('account-a', 'school-b'), false)
  a.invalidate()
  const b = createInstitutionRequestScope('account-a', 'school-b')
  assert.equal(a.isLatestRead(ticket), false)
  assert.equal(a.isActive('account-a', 'school-a'), false)
  assert.equal(a.beginWrite(), false)
  assert.equal(b.beginWrite(), true)
  b.endWrite()
  assert.equal(b.beginWrite(), true)
})

test('institution page binds responses, modal errors, and successful writes to scope', () => {
  const source = readFileSync(new URL('../src/pages/InstitutionPage.jsx', import.meta.url), 'utf8')
  assert.match(source, /<InstitutionWorkspace key=\{accountId\}/)
  assert.match(source, /overviewRecord\?\.id === selectedId/)
  assert.match(source, /scope\.invalidate\(\)/)
  assert.match(source, /!isCurrent\(scope\) \|\| !scope\.isLatestRead\(ticket\)/)
  assert.match(source, /if \(!isCurrent\(scope\)\) return false/)
  assert.match(source, /onSuccess\?\.\(result\.data\)[\s\S]*?await refresh\(scope\.orgId\)/)
  assert.match(source, /if \(modal\) setDialogError\(message\)/)
  assert.match(source, /\{dialogError \? <p role="alert"/)
  assert.match(source, /Retry institution records/)
  assert.match(source, /scope\.endWrite\(\)/)
})

test('permission denials require access verification but transient errors do not prove revocation', () => {
  for (const status of [401, 403, 404]) assert.equal(institutionAccessRequiresRecheck(status), true)
  for (const status of [undefined, 400, 409, 422, 429, 500, 503]) assert.equal(institutionAccessRequiresRecheck(status), false)
})

test('missing preview material is distinct from denied replay permission', () => {
  const options = { includeMissing: false }
  assert.equal(institutionAccessRequiresRecheck(404, options), false)
  assert.equal(institutionAccessRequiresRecheck(401, options), true)
  assert.equal(institutionAccessRequiresRecheck(403, options), true)
})

test('same URL after an identity revision or permission denial cannot apply stale reader work', () => {
  const old = createInstitutionRequestScope(7, 'school:lesson')
  const ticket = old.beginRead()
  assert.equal(old.isActive(8, 'school:lesson'), false)
  old.invalidate()
  assert.equal(old.isLatestRead(ticket), false)
  assert.equal(old.isActive(7, 'school:lesson'), false)
  const fresh = createInstitutionRequestScope(8, 'school:lesson')
  assert.equal(fresh.isActive(8, 'school:lesson'), true)
})

test('management rejection and institution reader bind private records to access checks', () => {
  const page = readFileSync(new URL('../src/pages/InstitutionPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /if \(institutionAccessRequiresRecheck\(result.status\)\) \{[\s\S]*?setOverview\(null\); setIssued\(null\); setModal\(null\)[\s\S]*?await refresh\(scope.orgId\)/)
  const reader = readFileSync(new URL('../src/pages/InstitutionLessonReaderPage.jsx', import.meta.url), 'utf8')
  assert.match(reader, /useSyncExternalStore\(subscribeToAuthChanges, getAuthRevision, getAuthRevision\)/)
  assert.match(reader, /key=\{orgId \+ ':' \+ memoryId \+ ':' \+ authRevision\}/)
  assert.match(reader, /scope.isActive\(getAuthRevision\(\), lessonKey\)/)
  assert.match(reader, /institutionAccessRequiresRecheck\(result.status, \{ includeMissing: false \}\)/)
  assert.match(reader, /scope.invalidate\(\)[\s\S]*?setState\(\{ loading: false, data: null/)
  assert.match(reader, /addEventListener\('visibilitychange', recheck\)/)
})


test('institution material endpoints recheck exact lesson authorization after preparation', () => {
  const source = readFileSync(new URL('../backend/classrooms/institution_views.py', import.meta.url), 'utf8')
  const helper = source.slice(source.indexOf('def institution_material_recheck('), source.indexOf('def institution_storage_failure('))
  assert.match(helper, /expected = _institution_material_registration\(resource\)/)
  assert.match(helper, /institution_lesson_resource_or_403\(\s*request, org_id, memory_id, resource_id/)
  assert.match(helper, /raise PermissionDenied/)
  assert.match(helper, /_institution_material_registration\(current\) != expected/)
  const preview = source.slice(source.indexOf('class InstitutionMemoryResourcePreviewView'), source.indexOf('class InstitutionMemoryResourceFileView'))
  assert.ok(preview.lastIndexOf('verify()') > preview.indexOf('resource_preview_manifest(resource)'))
  for (const [start, end] of [['InstitutionMemoryResourceFileView', 'InstitutionMemoryRenderedPdfView'], ['InstitutionMemoryRenderedPdfView', 'InstitutionMemoryPptxMediaView']]) {
    const view = source.slice(source.indexOf('class ' + start), source.indexOf('class ' + end))
    assert.match(view, /open_file_response\([\s\S]*?verify=verify/)
    assert.match(view, /except STORAGE_READ_ERRORS as exc:/)
    assert.doesNotMatch(view, /\.open\("rb"\)/)
  }
  const media = source.slice(source.indexOf('class InstitutionMemoryPptxMediaView'))
  assert.ok(media.indexOf('pptx_media_bytes(') < media.indexOf('verify()'))
  assert.ok(media.indexOf('verify()') < media.indexOf('HttpResponse(data'))
  assert.match(source, /status_code, payload = storage_read_failure\(exc\)/)
})


test('member material responses recheck current ACL and registration after preparation', () => {
  const source = readFileSync(new URL('../backend/classrooms/views.py', import.meta.url), 'utf8')
  const file = source.slice(source.indexOf('class ResourceFileView'), source.indexOf('def resource_for_member_or_403'))
  assert.match(file, /resource_for_member_or_403\(request, resource_id\)/)
  assert.match(file, /open_file_response\([\s\S]*?verify=verify/)
  const helper = source.slice(source.indexOf('def resource_for_member_or_403'), source.indexOf('class ResourcePreviewView'))
  assert.match(helper, /not membership.user.is_active/)
  assert.match(helper, /allow_live_present_only=True/)
  assert.match(helper, /material_registration\(current\) != expected/)
  assert.match(helper, /current.classroom.organization_id != expected_org/)
  const preview = source.slice(source.indexOf('class ResourcePreviewView'), source.indexOf('class ResourceRenderedPdfView'))
  assert.ok(preview.lastIndexOf('verify()') > preview.indexOf('resource_preview_manifest(resource)'))
  const rendered = source.slice(source.indexOf('class ResourceRenderedPdfView'), source.indexOf('class ResourcePptxMediaView'))
  assert.match(rendered, /open_file_response\([\s\S]*?verify=verify/)
  const media = source.slice(source.indexOf('class ResourcePptxMediaView'))
  assert.ok(media.indexOf('pptx_media_bytes(') < media.indexOf('verify()'))
  assert.ok(media.indexOf('verify()') < media.indexOf('HttpResponse(payload'))
})
