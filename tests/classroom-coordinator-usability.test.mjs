import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('coordinator Today shows classroom readiness and launches without entering setup screens', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /coordinatorMode, setCoordinatorMode\] = useState\('today'\)/)
  assert.match(ui, /aria-label="Coordinator daily classroom dashboard"/)
  assert.match(ui, /Launch ready classrooms/)
  assert.match(ui, /Set up or open one class/)
  assert.match(ui, /Daily classroom date/)
  assert.match(ui, /Teacher.*PINs|Teachers use their own daily PINs/)
  assert.match(ui, /Manage teachers/)
  assert.match(ui, /Rooms & boards/)
  assert.match(ui, /Class schedule/)
  assert.match(ui, /aria-label="Classroom workspace navigation"/)
  assert.match(ui, /aria-label="Classroom setup checklist"/)
  assert.match(ui, /Launch all today/)
  assert.match(ui, /coordinatorMode === 'today' && <section/)
  assert.match(ui, /launchClass\(item\)/)
  assert.doesNotMatch(ui, /Setup & manage/)
  assert.match(ui, /classToolsOpen && <section/)
  assert.match(ui, /No classes scheduled today/)
  assert.match(ui, /coordinatorMode === 'manage' && <>/)
})

test('coordinator shortcuts navigate to the actual edit forms', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /function openSetup\(section/)
  assert.match(ui, /document\.getElementById\(setupFocus\)\?\.scrollIntoView/)
  assert.match(ui, /openSetup\('board-section-title'\)/)
  assert.match(ui, /openSetup\('shift-section-title', \{ newShift: true \}\)/)
  assert.ok(ui.indexOf('id="board-section-title"') <
    ui.indexOf('id="shift-section-title"'))
  assert.ok(ui.indexOf('id="shift-section-title"') <
    ui.indexOf('id="teacher-pins-section"'))
})

test('future-shift cancellation is audited, revision-controlled and never a hard delete', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  const service = read('backend/classroom_access/services.py')
  const view = read('backend/classroom_access/views.py')
  assert.match(ui, /Cancel shift/)
  assert.match(ui, /cancelScheduledShift\(item\)/)
  assert.match(ui, /cancelClassShift\(orgId, selected\.id, item\.id, item\.revision\)/)
  assert.match(api, /export const cancelClassShift/)
  assert.match(api, /method: 'DELETE', csrf: true, body: \{ revision \}/)
  assert.match(view, /cancel_shift\(/)
  assert.match(service, /shift\.status = ClassShift\.Status\.CANCELLED/)
  assert.match(service, /class_shift_cancelled/)
  assert.match(service, /ShiftActivationChallenge\.objects\.filter\(/)
  assert.doesNotMatch(service.slice(service.indexOf('def cancel_shift('), service.indexOf('def create_period(')), /shift\.delete\(/)
})

test('coordinator cannot confuse a paired room with an actually online board', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /Board paired · online status unknown/)
  assert.match(ui, /Board needs pairing/)
  assert.match(ui, /Pairing remains valid after setup, but does not guarantee the board is currently online/)
})

test('daily PIN can be viewed unchanged without a forced rotation', () => {
  const page = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  const api = read('src/lib/institutionApi.js')
  const service = read('backend/classroom_access/services.py')
  const view = read('backend/classroom_access/teaching_views.py')
  const routes = read('backend/classroom_access/urls.py')
  assert.match(page, /View today’s PIN/)
  assert.match(page, /My PIN for today/)
  assert.match(page, /viewPrivatePin\(\)/)
  assert.match(page, /revealMyInstitutionPin\(orgId\)/)
  assert.match(page, /requestPrivatePin\(\{ replace: true \}\)/)
  assert.ok(page.indexOf('My PIN for today') <
    page.indexOf('When a class is launched · Approve opening'))
  assert.match(api, /export const revealMyInstitutionPin/)
  assert.match(api, /my-classroom-pin\/reveal\//)
  assert.match(routes, /PersonalDailyTeacherPinRevealView\.as_view/)
  assert.match(view, /class PersonalDailyTeacherPinRevealView/)
  assert.match(view, /teacher-pin-reveal:/)
  assert.match(view, /_assigned\(request, org_id\)/)
  assert.match(service, /def recover_teacher_daily_pin/)
  assert.match(service, /hmac\.compare_digest/)
  assert.match(service, /teacher_daily_pin_self_viewed/)
  assert.doesNotMatch(page, /Replace it if you no longer have the code/)
})

test('PIN disclosure stays explicit and temporary on teacher account only', () => {
  const page = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  const view = read('backend/classroom_access/teaching_views.py')
  assert.match(page, /window\.setTimeout\(\(\) => setPrivatePin\(''\), 30000\)/)
  assert.match(page, /PIN lost or seen by someone else/)
  assert.match(page, /Your old code will stop working immediately/)
  assert.match(view, /no_store_response\(result\)/)
  assert.match(view, /_count_attempt\(/)
  assert.match(view, /request\.user/)
})
