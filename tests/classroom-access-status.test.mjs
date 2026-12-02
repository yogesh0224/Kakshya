import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classroomFailure } from '../src/lib/classroomAccessStatus.js'

test('disabled Django coordinator route is not presented as a missing class', () => {
  assert.deepEqual(
    classroomFailure(404, { detail: 'Institution classroom access is not enabled.' }),
    { kind: 'disabled', error: 'Classroom access is turned off on this server.' },
  )
})

test('unknown 404 does not claim feature flags are disabled', () => {
  const result = classroomFailure(404, { detail: 'Not found.' })
  assert.equal(result.kind, 'not_found')
  assert.match(result.error, /matching branch/)
})

test('permissions and session expiry are not disguised as setup errors', () => {
  assert.equal(classroomFailure(403, { detail: 'Not authorized.' }).kind, 'forbidden')
  assert.equal(classroomFailure(401, {}).kind, 'unauthorized')
})

test('server-side validation remains visible to the coordinator', () => {
  assert.deepEqual(classroomFailure(400, { detail: ['Time overlaps with another period.'] }), {
    kind: 'error', error: 'Time overlaps with another period.',
  })
})

test('disabled backend flag uses status preflight, not the class-shifts endpoint', () => {
  const api = readFileSync(new URL('../src/lib/classroomAccessApi.js', import.meta.url), 'utf8')
  const paths = readFileSync(new URL('../backend/classroom_access/urls.py', import.meta.url), 'utf8')
  const views = readFileSync(new URL('../backend/classroom_access/views.py', import.meta.url), 'utf8')
  const scoped = api.slice(api.indexOf('export async function loadClassShifts('), api.indexOf('const routineRoot'))
  assert.match(scoped, /const expectedAuthRevision = getAuthRevision\(\)/)
  assert.match(scoped, /const capability = await personal\('\/api\/classroom-access\/status\/', \{ expectedAuthRevision \}\)/)
  assert.match(scoped, /return personal\(classRoot\(orgId, classId\) \+ 'class-shifts\/', \{ expectedAuthRevision \}\)/)
  assert.match(scoped, /if \(!capability.ok && capability.status !== 404\) return capability/)
  assert.ok(scoped.indexOf('const expectedAuthRevision = getAuthRevision()') < scoped.indexOf('const capability = await personal('))
  assert.ok(scoped.indexOf('coordinator_setup_enabled === false') < scoped.indexOf("return personal(classRoot(orgId, classId) + 'class-shifts/'"))
  assert.match(api, /coordinator_setup_enabled === false/)
  assert.match(api, /capability\.status !== 404/)
  assert.match(paths, /path\("classroom-access\/status\/", ClassroomAccessStatusView\.as_view\(\)/)
  assert.match(views, /permission_classes = \[IsAuthenticated\]/)
  assert.match(views, /"Cache-Control"\] = "private, no-store"/)
})
