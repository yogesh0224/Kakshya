import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('institution has a user-facing Classrooms destination and contextual setup from Classes', () => {
  const institution = read('src/pages/InstitutionPage.jsx')
  assert.match(institution, /id: 'classroom', text: 'Classrooms'/)
  assert.match(institution, /Prepare classroom/)
  assert.match(institution, /showTab\('classroom'\); setOpenClassroomSetup\(true\)/)
  assert.match(institution, /initialOpenSetup=\{openClassroomSetup\}/)
  assert.match(read('src/components/InstitutionClassroomAccess.jsx'), /useState\(Boolean\(initialOpenSetup\)\)/)
  assert.match(institution, /initialClassId=\{selectedClassId\}/)
})

test('one coordinator navigation separates Today, Schedule, Rooms, and Teacher access', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /aria-label="Classroom workspace navigation"/)
  assert.match(ui, /title: 'Today'/)
  assert.match(ui, /title: 'Schedule'/)
  assert.match(ui, /title: 'Rooms & boards'/)
  assert.match(ui, /title: 'Teacher access'/)
  assert.match(ui, /coordinatorMode === 'today' && <section/)
  assert.match(ui, /setupSection === 'rooms' && <section/)
  assert.match(ui, /setupSection === 'schedule' && <section/)
  assert.match(ui, /setupSection === 'teachers' && <section/)
  assert.doesNotMatch(ui, /aria-label="Classroom setup sections"/)
  assert.doesNotMatch(ui, /Back to today/)
  assert.match(ui, /workspaceNavRef\.current\?\.scrollIntoView/)
  assert.match(ui, /scroll-mt-28/)
})

test('Today prioritizes institution-wide bulk launch and contextual readiness', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /Launch all today/)
  assert.match(ui, /onClick=\{launchAllToday\}/)
  assert.match(ui, /aria-label="Launch all institution classes today"/)
  assert.match(ui, /aria-label="Classroom setup checklist"/)
  assert.match(ui, /Prepare \{selected\.name\}/)
  assert.match(ui, /aria-expanded=\{classToolsOpen\}/)
  assert.match(ui, /nextSetupStep\.name/)
  assert.match(ui, /All setup steps/)
  assert.match(ui, /No classes scheduled today/)
  assert.match(ui, /Set up or open one class/)
  assert.match(ui, /classToolsOpen && <section/)
  assert.match(ui, /nextSetupStep\.action/)
  assert.match(ui, /setupSteps\.map/)
  assert.match(ui, /Set teaching hours/)
  assert.match(ui, /dayPlan\.ready\.length === 0 && dayPlan\.skipped\.length === 0/)
  assert.match(ui, /Set hours for \{selected\.name\}/)
  assert.match(ui, /setDate\(nepalDate\(\)\)/)
  assert.match(ui, /Retry status/)
  assert.match(ui, /of 4 ready/)
  assert.ok(ui.indexOf('Launch all institution classes today') <
    ui.indexOf('Classroom setup checklist'))
  assert.equal((ui.match(/onClick=\{launchAllToday\}/g) || []).length, 1)
})

test('schedule manages shift changes and cannot duplicate daily launch controls', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  const schedule = ui.slice(ui.indexOf("setupSection === 'schedule' && <section"),
    ui.indexOf("setupSection === 'teachers' && <section"))
  assert.match(schedule, /Teaching hours/)
  assert.match(schedule, /cancelScheduledShift\(item\)/)
  assert.match(schedule, /onSubmit=\{saveShift\}/)
  assert.match(schedule, /onSubmit=\{addShift\}/)
  assert.doesNotMatch(schedule, /onClick=\{\(\) => launchClass\(item\)\}/)
})

test('class-to-room changes require explicit edit and save', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /aria-label=\{'Edit room: ' \+ roomLabel\(room\.name\)\}/)
  assert.match(ui, /Classes allowed in this room/)
  assert.match(ui, /setEditingClassIds\(opening \? \(room\.classes \|\| \[\]\)\.map/)
  assert.doesNotMatch(ui, /Assign \{selected\.name\}/)
  assert.match(ui, /onSubmit=\{\(event\) => saveRoomClasses\(event, room\)\}/)
  assert.match(ui, /Save room changes/)
})

test('room pairing is not misrepresented as online connectivity', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /Paired · online unverified/)
  assert.match(ui, /Needs pairing/)
  assert.doesNotMatch(ui, /\? 'Board connected' : 'Board not connected'/)
  assert.match(ui, /Legacy class login/)
  assert.match(ui, /Edit room/)
  assert.match(ui, /Remove room/)
})

test('legacy hashes to schedule, room and teacher controls continue to work', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /window\.location\.hash\.slice\(1\)/)
  assert.match(ui, /'board-section-title', 'shift-section-title', 'teacher-pins-section'/)
  assert.match(ui, /function openSetup\(section/)
  assert.match(ui, /document\.getElementById\(setupFocus\)\?\.scrollIntoView/)
})
