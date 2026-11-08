import test from 'node:test'
import assert from 'node:assert/strict'
import { shiftQrAvailability } from '../src/lib/classroomShiftWindow.js'

const shift = { status: 'planned', opens_at: '2026-11-08T06:30:00+05:45', closes_at: '2026-11-08T11:10:00+05:45' }
const open = Date.parse(shift.opens_at)
const close = Date.parse(shift.closes_at)

test('QR is not offered before the fifteen-minute opening window', () => {
  assert.equal(shiftQrAvailability(shift, open - 15 * 60 * 1000 - 1), 'early')
  assert.equal(shiftQrAvailability(shift, open - 15 * 60 * 1000), 'ready')
  assert.equal(shiftQrAvailability(shift, open), 'ready')
})

test('QR is unavailable at close and on non-planned shifts', () => {
  assert.equal(shiftQrAvailability(shift, close), 'ended')
  assert.equal(shiftQrAvailability(shift, close + 1), 'ended')
  assert.equal(shiftQrAvailability({ ...shift, status: 'active' }, open), 'unavailable')
})

test('invalid times cannot expose a QR action', () => {
  assert.equal(shiftQrAvailability({ ...shift, opens_at: 'no-date' }, open), 'unavailable')
})
