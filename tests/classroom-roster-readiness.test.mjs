import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8')

test('board handoff explains spent PIN turn versus other assigned but ineligible teachers', () => {
  const ui = read('src/components/ClassBoardDayView.jsx')
  assert.match(ui, /unavailable_teacher_count/)
  assert.match(ui, /No teachers remaining for this shift/)
  assert.match(ui, /All scheduled lessons for the available teachers have finished/)
  assert.match(ui, /other assigned teacher/)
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
  assert.match(coordinator, /teacherDirectory\.eligible/)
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
  assert.match(ui, /Paired · connection unknown/)
  assert.match(ui, /Needs pairing/)
  assert.match(ui, /Connect board/)
  assert.match(ui, /aria-label=\{'Edit room: '/)
  assert.match(ui, /Advanced room settings/)
  assert.doesNotMatch(ui, /Assign \{selected\.name\}/)
  assert.match(ui, /Classes allowed in this room/)
  assert.match(ui, /saveRoomClasses\(event, editingRoom\)/)
})

import { verifyTeacherReadiness, teacherReadinessDirectory } from '../src/lib/teacherReadiness.js'
const localDate = '2026-11-28'
const payload = { local_date: localDate, assigned_count: 3,
  teachers: [{teacher_id:'a', issued:true, pin:'should-not-pass'}, {teacher_id:'b', issued:false}],
  ineligible: [{teacher_id:'c', name:'Casey', reason:'Account is inactive.'}] }
test('readiness verifies Nepal day, complete counts, distinct identities and boolean status', () => {
  assert.equal(verifyTeacherReadiness(payload, '2026-11-27'), null)
  assert.equal(verifyTeacherReadiness({...payload, assigned_count: 4}, localDate), null)
  assert.equal(verifyTeacherReadiness({...payload, teachers: [{teacher_id:'c', issued:true}, payload.teachers[1]]}, localDate), null)
  assert.equal(verifyTeacherReadiness({...payload, teachers: [{teacher_id:'a', issued:'yes'}, payload.teachers[1]]}, localDate), null)
  const verified = verifyTeacherReadiness(payload, localDate)
  assert.deepEqual(verified.rows[0], {teacher_id:'a', issued:true})
  assert.equal(verified.assignedCount, 3)
  assert.equal(verifyTeacherReadiness({local_date:localDate, assigned_count:0, teachers:[], ineligible:[]}, localDate).assignedCount, 0)
})
test('teacher directory distinguishes missing PIN from access review and detects stale names', () => {
  const status = verifyTeacherReadiness(payload, localDate)
  const directory = teacherReadinessDirectory(status, [{id:'a',name:'Alex'}, {id:'b',name:'Blair'}, {id:'c',name:'Casey'}])
  assert.deepEqual(directory.rows.map(row => row.status), ['review','not-issued','issued'])
  assert.equal(directory.eligible, 2)
  assert.equal(directory.issued, 1)
  assert.equal(directory.review, 1)
  assert.equal(directory.rosterMismatch, false)
  assert.equal(teacherReadinessDirectory(status, [{id:'a',name:'Alex'}]).rosterMismatch, true)
})
test('coordinator readiness has independent scoped loading and no PIN disclosure actions', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /\[requestedKey, pinDate, rosterKey, teacherWorkspace\]/)
  assert.match(ui, /version !== teacherReadVersion\.current/)
  assert.match(ui, /\(teacherWorkspace && selected\)/)
  assert.match(ui, /verifyTeacherReadiness\(result\.data, expectedDate\)/)
  assert.match(ui, /A generated PIN does not mean the teacher is present or teaching/)
  assert.match(ui, /No teachers assigned/)
  assert.match(ui, /if \(!selected \|\| busy \|\| !teacherLaunchAllowed\) return/)
  assert.doesNotMatch(ui, /revealMyInstitutionPin|issueDailyTeacherPin/)
})
