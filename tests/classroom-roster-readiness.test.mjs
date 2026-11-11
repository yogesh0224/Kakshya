import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8')

test('board handoff explains spent PIN turn versus other assigned but ineligible teachers', () => {
  const ui = read('src/components/ClassBoardDayView.jsx')
  assert.match(ui, /unavailable_teacher_count/)
  assert.match(ui, /No teachers remaining for this shift/)
  assert.match(ui, /All currently eligible teachers have already used their turn/)
  assert.match(ui, /other assigned teacher/)
  assert.match(ui, /A teacher who has finished cannot reuse this same board and shift/)
})

test('only the coordinator can inspect account-level reasons', () => {
  const service = read('backend/classroom_access/teaching_views.py')
  const roster = read('backend/classroom_access/teaching_services.py')
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(service, /class CoordinatorTeacherPinReadinessView\(CoordinatorAccessView\)/)
  assert.match(service, /Teaching access is not enabled for this account/)
  assert.match(service, /Institution teaching membership is missing or inactive/)
  assert.match(service, /"ineligible": unavailable/)
  assert.match(roster, /"unavailable_teacher_count":/)
  assert.doesNotMatch(roster, /"ineligible": unavailable/)
  assert.match(coordinator, /teacherPinReadiness\.ineligible/)
  assert.match(coordinator, /Review teacher assignments and access/)
  assert.match(coordinator, /\{eligiblePinTeachers\.length\} of \{teachers\.length\} assigned teachers eligible/)
})
