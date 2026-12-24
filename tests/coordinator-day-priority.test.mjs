import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { classifyCoordinatorDayPlan, verifiedCoordinatorDayPlan, manualOpeningTarget, verifiedManualOpeningReceipt } from '../src/lib/coordinatorDayPlan.js'

import { firstClassRoomStep } from '../src/lib/institutionFirstClass.js'

const ui = () => readFileSync(new URL('../src/components/InstitutionClassroomAccess.jsx', import.meta.url), 'utf8')

test('coordinator shows blockers and unlaunched manual shifts ahead of routine work', () => {
  const auto = { shift_id: 'a', auto_prepare: true, already_launched: false }
  const manual = { shift_id: 'm', auto_prepare: false, already_launched: false }
  const prepared = { shift_id: 'p', auto_prepare: false, already_launched: true }
  const automaticPrepared = { shift_id: 'ap', auto_prepare: true, already_launched: true }
  const blocker = { routine_id: 'x', reason: 'No paired room' }
  const plan = { ready: [auto, manual, prepared, automaticPrepared], skipped: [blocker] }
  const result = classifyCoordinatorDayPlan(plan)
  assert.deepEqual(result.needsSetup, [blocker])
  assert.deepEqual(result.needsLaunch, [manual])
  assert.deepEqual(result.scheduledOrPrepared, [auto, prepared, automaticPrepared])
  assert.deepEqual(plan.ready, [auto, manual, prepared, automaticPrepared], 'do not mutate backend data')
})

test('empty, missing and malformed plans produce stable sections', () => {
  for (const value of [null, undefined, {}, { ready: null, skipped: 'bad' }, { ready: [], skipped: [] }]) {
    assert.deepEqual(classifyCoordinatorDayPlan(value), {
      needsSetup: [],
      needsLaunch: [],
      scheduledOrPrepared: [],
    })
  }
})

test('coordinator Today surfaces actions and keeps routine status available on demand', () => {
  const component = ui()
  assert.match(component, /aria-label="Classrooms needing setup"/)
  assert.match(component, /aria-label="Classrooms ready for manual launch"/)
  assert.match(component, /needsSetup\.map\(\(item\) => renderDayStatusItem\(item, false\)\)/)
  assert.match(component, /needsLaunch\.map\(\(item\) => renderDayStatusItem\(item, true\)\)/)
  assert.match(component, /scheduledOrPrepared\.map\(\(item\) => renderDayStatusItem\(item, true\)\)/)
  assert.match(component, /Scheduled or prepared/)
  assert.match(component, /Fix setup/)
  assert.match(component, /selectWorkspaceSection\(section, item\.class_id\)/)
  assert.match(component, /selectWorkspaceSection\('schedule', firstRoomStep/)
  assert.match(component, /onClick=\{launchAllToday\}/)
  assert.match(component, /launchClass\(item\)/)
  assert.match(component, /onClick=\{\(\) => openSetup\('shift-section-title', \{ newShift: true \}\)\}/)
})

test('teacher, room and board readiness is not misreported due to a day without lessons', () => {
  const component = ui()
  assert.match(component, /\{setupReadyCount\} of 3 ready/)
  assert.match(component, /const teacherLaunchAllowed = teacherReadinessKnown && teacherPinReadiness\.rows\.length > 0/)
  assert.match(component, /\{teacherLaunchAllowed && pairedClassRooms\.length > 0 &&/)
  assert.match(component, /At least one teacher is eligible and a room board is paired/)
  assert.doesNotMatch(component, /Teacher and board setup complete/)
  assert.match(component, /No materialized class opening for this class today/)
  assert.match(component, /Add a lesson/)
  assert.doesNotMatch(component, /complete: false/)
  assert.doesNotMatch(component, /\{setupReadyCount\} of 4 ready/)
  assert.match(component, /Teacher[s]? manage their PIN from their own account/)
  assert.doesNotMatch(component, /Legacy class login/)
  assert.match(component, /Pairing remains valid after setup, but does not guarantee the board is currently online/)
})

test('day preview must verify the requested Nepal date and shape before claiming emptiness', () => {
  const date = '2026-11-27'
  assert.equal(verifiedCoordinatorDayPlan(null, date), null)
  assert.equal(verifiedCoordinatorDayPlan({ local_date: date, ready: [], skipped: null }, date), null)
  assert.equal(verifiedCoordinatorDayPlan({ local_date: '2026-11-26', ready: [], skipped: [] }, date), null)
  assert.equal(verifiedCoordinatorDayPlan({ local_date: date, ready: [null], skipped: [] }, date), null)
  assert.deepEqual(verifiedCoordinatorDayPlan({ local_date: date, ready: [], skipped: [] }, date), { ready: [], skipped: [], localDate: date, loading: false, error: '' })
  assert.match(ui(), /dayReadVersion\.current/)
  assert.match(ui(), /\[orgId, coordinatorMode, pinDate\]/)
  assert.match(ui(), /if \(expectedDate !== nepalDate\(\)\) \{ setPinDate\(nepalDate\(\)\); return \}/)
  assert.match(ui(), /const dayVerified = !dayPlan.loading && !dayPlan.error && dayPlan.localDate === nepalDate\(\)/)
  assert.match(ui(), /dayPlan.loading \|\| \(!dayPlan.error && !dayVerified\) \?/)
  assert.match(ui(), /dayLaunchLock\.current/)
  assert.match(ui(), /No boards need preparation right now/)
})

test('first room guide matches eligible class and room, not an unrelated paired device', () => {
  const setup = { hasAssignedTeacher: true, assignedClassIds: ['a'] }
  const room = { enabled: true, paired: true, classes: [{ id: 'b' }] }
  assert.equal(firstClassRoomStep(null, [], true), null)
  assert.deepEqual(firstClassRoomStep(setup, [], false), { next: 'unknown', classId: 'a' })
  assert.equal(firstClassRoomStep(setup, [room], true).next, 'room')
  assert.equal(firstClassRoomStep(setup, [{ ...room, paired: false, classes: [{ id: 'a' }] }], true).next, 'pair')
  assert.deepEqual(firstClassRoomStep(setup, [{ ...room, classes: [{ id: 'a' }] }], true), { next: 'schedule', classId: 'a' })
  assert.equal(firstClassRoomStep(setup, [{ ...room, enabled: false, classes: [{ id: 'a' }] }], true).next, 'room')
  assert.equal(firstClassRoomStep(setup, [{ ...room, paired: undefined }], true).next, 'unknown')
  assert.match(ui(), /aria-label="First classroom operations guide"/)
  assert.match(ui(), /dayVerified && !dayPlan\.ready\.length && !dayPlan\.skipped\.length/)
})

test('manual opening targets require exact verified day, unique row, revision and room generation', () => {
  const date = '2026-12-04'
  const row = { shift_id: '11111111-1111-1111-1111-111111111111',
    room_id: '22222222-2222-2222-2222-222222222222',
    class_id: '33333333-3333-3333-3333-333333333333',
    revision: 0, room_generation: 2, auto_prepare: false, already_launched: false }
  const plan = { localDate: date, ready: [row], skipped: [] }
  const expected = { expected_date: date, expected_revision: 0, expected_generation: 2 }
  assert.deepEqual(manualOpeningTarget(plan, row, date), expected)
  for (const bad of [{ ...plan, loading: true }, { ...plan, error: 'offline' },
    { ...plan, ready: [row, row] }, { ...plan, skipped: [row] }, { ...plan, localDate: '2026-12-03' }]) {
    assert.equal(manualOpeningTarget(bad, row, date), null)
  }
  for (const bad of [{ auto_prepare: true }, { already_launched: true }, { revision: null },
    { revision: -1 }, { room_generation: 0 }, { room_id: '' }]) {
    const changed = { ...row, ...bad }
    assert.equal(manualOpeningTarget({ ...plan, ready: [changed] }, changed, date), null)
  }
  assert.equal(manualOpeningTarget(plan, { ...row }, date), null)
  const receipt = { launch_ready: true, shift_id: row.shift_id, room_id: row.room_id,
    local_date: date, revision: 0, room_generation: 2 }
  assert.equal(verifiedManualOpeningReceipt(receipt, row, expected), true)
  for (const bad of [{ launch_ready: false }, { room_id: 'other' }, { revision: 1 },
    { local_date: '2026-12-03' }, { room_generation: 3 }, { shift_id: 'other' }]) {
    assert.equal(verifiedManualOpeningReceipt({ ...receipt, ...bad }, row, expected), false)
  }
  assert.match(ui(), /onClick=\{\(\) => void prepareTodayOpening\(item\)\}/)
})
