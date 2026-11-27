import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canLaunchFromDay, requiresManualRoomChoice } from '../src/lib/classroomLaunchActions.js'

const manual = { shift_id: 'a', room_id: 'r', auto_prepare: false, already_launched: false }

test('only ready, unlaunched one-off/manual slots expose a launch button', () => {
  assert.equal(canLaunchFromDay(manual), true)
  assert.equal(canLaunchFromDay({ ...manual, auto_prepare: true }), false)
  assert.equal(canLaunchFromDay({ ...manual, already_launched: true }), false)
  assert.equal(canLaunchFromDay({ ...manual, room_id: null }), false)
  assert.equal(canLaunchFromDay({ ...manual, auto_prepare: undefined }), false)
})

test('multiple-room recovery needs a matching planned shift, not a guessed destination', () => {
  const day = { skipped: [{
    shift_id: 'a', reason: 'Class belongs to multiple rooms. Select its room individually.',
  }] }
  assert.equal(requiresManualRoomChoice({ id: 'a', status: 'planned' }, day), true)
  assert.equal(requiresManualRoomChoice({ id: 'b', status: 'planned' }, day), false)
  assert.equal(requiresManualRoomChoice({ id: 'a', status: 'active' }, day), false)
  assert.equal(requiresManualRoomChoice({ id: 'a', status: 'planned' }, { skipped: [] }), false)
})

test('coordinator Today uses preview-backed manual launch rather than duplicated controls', () => {
  const ui = readFileSync(new URL('../src/components/InstitutionClassroomAccess.jsx', import.meta.url), 'utf8')
  assert.match(ui, /canLaunchFromDay\(item\)/)
  assert.match(ui, /requiresManualRoomChoice\(item, dayPlan\)/)
  assert.match(ui, /launchReadyShift\(item\)/)
})
