import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8')

test('board handoff explains spent PIN turn versus other assigned but ineligible teachers', () => {
  const ui = read('src/components/ClassBoardDayView.jsx')
  assert.match(ui, /unavailable_teacher_count/)
  assert.match(ui, /No teachers remaining for this shift/)
  assert.match(ui, /All scheduled lessons for the available teachers have finished/)
  assert.match(ui, /Coordinator: Institutions → Classrooms → Teacher access/)
  assert.match(ui, /teacher\{unavailable === 1 \? ' needs' : 's need'\} access/)
  assert.match(ui, /A teacher can return later only when another lesson is scheduled for them/)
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
  assert.match(coordinator, /View people/)
  assert.match(coordinator, /eligiblePinTeachers\.length \+ ' of ' \+ teachers\.length \+ ' can teach'/)
})

test('inactive teachers are identified in staff People without allowing classroom-side activation', () => {
  const institution = read('src/pages/InstitutionPage.jsx')
  const classroom = read('src/components/InstitutionClassroomAccess.jsx')
  const backend = read('backend/classrooms/institution_views.py')
  assert.match(backend, /"is_active": member\.user\.is_active/)
  assert.match(institution, /person\.is_active === false/)
  assert.match(institution, /Inactive/)
  assert.match(institution, /onOpenPeople=\{\(\) => showTab\('people'\)\}/)
  assert.match(classroom, /onOpenPeople/)
  assert.match(classroom, /Inactive accounts require an account administrator to reactivate them/)
  assert.match(classroom, /View people/)
  assert.doesNotMatch(classroom, /reactivateInstitutionMember|activateInstitutionAccount/)
})

test('paired smartboards remain neutral and assignment changes require a saved edit', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /Paired · connection not verified/)
  assert.match(ui, /Needs pairing/)
  assert.match(ui, /Pair board/)
  assert.match(ui, /aria-label=\{'Edit room: '/)
  assert.match(ui, /More<\/summary>/)
  assert.doesNotMatch(ui, /Assign \{selected\.name\}/)
  assert.match(ui, /Classes allowed in this room/)
  assert.match(ui, /saveRoomClasses\(event, room\)/)
})
