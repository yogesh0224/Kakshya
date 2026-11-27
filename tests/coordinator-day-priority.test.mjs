import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { classifyCoordinatorDayPlan } from '../src/lib/coordinatorDayPlan.js'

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
  assert.match(component, /setClassId\(String\(item\.class_id\)\)/)
  assert.match(component, /selectWorkspaceSection\('schedule'\)/)
  assert.match(component, /onClick=\{launchAllToday\}/)
  assert.match(component, /launchClass\(item\)/)
  assert.match(component, /onClick=\{\(\) => openSetup\('shift-section-title', \{ newShift: true \}\)\}/)
})

test('teacher, room and board readiness is not misreported due to a day without lessons', () => {
  const component = ui()
  assert.match(component, /\{setupReadyCount\} of 3 access checks/)
  assert.match(component, /Teacher and board linked/)
  assert.match(component, /No lesson for this class today/)
  assert.match(component, /Add one-off class/)
  assert.match(component, /Set weekly timetable/)
  assert.doesNotMatch(component, /complete: false/)
  assert.doesNotMatch(component, /\{setupReadyCount\} of 4 ready/)
  assert.match(component, /Teacher[s]? manage their PIN from their own account/)
  assert.match(component, /Legacy class login/)
  assert.match(component, /Pairing stays active after setup/)
})
