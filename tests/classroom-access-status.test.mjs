import test from 'node:test'
import assert from 'node:assert/strict'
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
