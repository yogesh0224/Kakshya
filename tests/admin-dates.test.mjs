import test from 'node:test'
import assert from 'node:assert/strict'
import { adminDate, adminDay, endOfAdminDay } from '../src/lib/adminDates.js'

test('subscription dates use the same Nepal day for display, editing and saving', () => {
  assert.equal(adminDay('2026-12-31T18:14:59Z'), '2026-12-31')
  assert.equal(adminDay('2026-12-31T18:15:00Z'), '2027-01-01')
  assert.equal(adminDate('2026-12-31T18:15:00Z'), '1 Jan 2027')
  assert.equal(endOfAdminDay('2027-01-01'), '2027-01-01T18:14:59.000Z')
  assert.equal(adminDay(endOfAdminDay('2028-02-29')), '2028-02-29')
  assert.equal(endOfAdminDay(''), null)
  assert.equal(adminDay(null), '')
})
