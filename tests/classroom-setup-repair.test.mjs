import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classroomSetupRepair } from '../src/lib/classroomSetupRepair.js'

test('coordinator blockers point to the task that actually resolves them', () => {
  const cases = [
    ['No eligible assigned teacher for this class.', 'teachers'],
    ['The scheduled teacher is no longer eligible for this class.', 'teachers'],
    ['Pair the assigned room board.', 'pair'],
    ['Assign the class to a room.', 'assign-room'],
    ['Assign the class to an active room.', 'assign-room'],
    ['Class belongs to multiple rooms. Select its room individually.', 'choose-room'],
    ['Timetable conflict. Review the room, class, and one-off shifts.', 'schedule'],
    ['One-date timetable conflict. Review the scheduled room and shift.', 'schedule'],
    ['Class is unavailable.', 'class'],
  ]
  for (const [reason, destination] of cases) {
    assert.equal(classroomSetupRepair({ reason }), destination, reason)
  }
  assert.equal(classroomSetupRepair({
    reason: 'Class belongs to multiple rooms. Select its room individually.',
    routine_id: 'weekly-a',
  }), 'schedule')
})

test('unknown diagnostics fail closed into class administration, not automatic room pairing', () => {
  assert.equal(classroomSetupRepair({ reason: 'Unknown error' }), 'class')
  assert.equal(classroomSetupRepair({}), 'class')
})

test('Fix setup dispatches to a specific repair and preserves the selected class', () => {
  const ui = readFileSync(new URL('../src/components/InstitutionClassroomAccess.jsx', import.meta.url), 'utf8')
  assert.match(ui, /function fixDaySetup\(item\)/)
  assert.match(ui, /classroomSetupRepair\(item\)/)
  assert.match(ui, /onOpenClasses\?\.\(item\.class_id\)/)
  assert.match(ui, /setClassId\(String\(item\.class_id\)\)/)
  assert.match(ui, /onClick=\{\(\) => fixDaySetup\(item\)\}/)
  assert.doesNotMatch(ui, /if \(item\.routine_id\) selectWorkspaceSection\('schedule'\)/)
})
