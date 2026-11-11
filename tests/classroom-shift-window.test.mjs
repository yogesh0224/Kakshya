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


test('grouped shift waits until five minutes before its first scheduled period', () => {
  const grouped = {
    ...shift, auto_prepare: true,
    auto_ready_at: '2026-11-08T07:05:00+05:45',
  }
  const ready = Date.parse(grouped.auto_ready_at)
  assert.equal(shiftQrAvailability(grouped, open), 'early')
  assert.equal(shiftQrAvailability(grouped, ready - 1), 'early')
  assert.equal(shiftQrAvailability(grouped, ready), 'ready')
  assert.equal(shiftQrAvailability({ ...grouped, auto_ready_at: 'bad' }, ready), 'unavailable')
})
