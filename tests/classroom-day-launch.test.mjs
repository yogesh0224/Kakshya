import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { selectBoardView } from '../src/lib/classroomBoardFlow.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const now = Date.parse('2026-11-10T09:00:00+05:45')
const shift = (id, extra = {}) => ({
  id, class_name: 'Class ' + id, label: 'Today',
  status: 'planned',
  opens_at: '2026-11-10T08:00:00+05:45',
  closes_at: '2026-11-10T18:00:00+05:45',
  board_launch_required: true, coordinator_launch_ready: true,
  ...extra,
})

test('one class QR first; the next planned class on approved room-day requires only a PIN', () => {
  const first = shift('one')
  assert.equal(selectBoardView([first], now).mode, 'opening')
  const next = shift('two', {
    pin_open_ready: true,
    teachers: [{ id: 'assigned', name: 'Assigned teacher', used_today: false, pin_issued: true }],
  })
  assert.equal(selectBoardView([next], now).mode, 'handoff')
  assert.notEqual(selectBoardView([next], now).mode, 'opening')
})

test('handoff after Class Memory save goes to eligible roster or explicit class choice', () => {
  const opened = shift('one', {
    status: 'active', teaching_ready: true,
    current_teacher_id: null,
    teachers: [
      { id: 'previous', used_today: true, pin_issued: true },
      { id: 'next', used_today: false, pin_issued: true },
    ],
  })
  assert.equal(selectBoardView([opened], now).mode, 'handoff')
  const second = shift('two', { pin_open_ready: true })
  assert.equal(selectBoardView([opened, second], now).mode, 'choose')
  assert.equal(selectBoardView([opened, second], now, 'two').mode, 'handoff')
  assert.equal(selectBoardView([opened, second], now, 'one').mode, 'handoff')
  const source = read('src/pages/ClassBoardPage.jsx')
  assert.match(source, /if \(!receipt\?\.saved \|\| !receipt\?\.memory_id \|\| !receipt\?\.ended\)/)
  assert.match(source, /setSelectedShiftId\(''\)/)
})

test('no cross-board or cross-shift PIN authorization from bulk launch alone', () => {
  const backend = read('backend/classroom_access/teaching_services.py')
  const launch = read('backend/classroom_access/room_launch.py')
  const lobby = read('backend/classroom_access/room_services.py')
  assert.match(launch, /def room_day_approved\(/)
  assert.match(launch, /room_session\.pk, day/)
  assert.match(launch, /def launch_institution_day\(/)
  assert.match(backend, /def planned_room_day_summary\(/)
  assert.match(backend, /room_day_approved\(/)
  assert.match(backend, /paired_room_launch_ready\(/)
  assert.match(backend, /check_teacher_daily_pin\(/)
  assert.match(backend, /eligible_teacher\(teacher, shift\.classroom\)/)
  assert.match(lobby, /record\.update\(planned_room_day_summary\(/)
  assert.match(read('backend/classroom_access/lobby_services.py'), /transaction\.on_commit\(lambda: approve_room_day\(/)
})

test('coordinator launch-all is institution-wide and explains skipped rooms', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  const routes = read('backend/classroom_access/urls.py')
  const service = read('backend/classroom_access/room_launch.py')
  assert.match(ui, /<h4 className="text-\[16px\] font-bold text-ink">Upcoming class openings<\/h4>/)
  assert.match(ui, /aria-label="Launch all institution classes today"/)
  assert.match(ui, /Prepare all manual openings/)
  assert.match(ui, /previewInstitutionDay\(orgId\)/)
  const launch = ui.slice(ui.indexOf('async function launchAllToday()'))
  assert.match(launch, /const expectedDate = pinDate/)
  assert.match(launch, /pinDate !== nepalDate\(\)/)
  assert.match(launch, /launchInstitutionDay\(orgId, expectedDate\)/)
  assert.match(launch, /data.local_date !== expectedDate/)
  assert.match(api, /body: \{ expected_date: expectedDate \}/)
  assert.match(ui, /dayPlan\.skipped/)
  assert.match(api, /export const previewInstitutionDay/)
  assert.match(api, /export const launchInstitutionDay/)
  assert.match(routes, /CoordinatorDayLaunchView\.as_view/)
  assert.match(service, /Only today's unfinished scheduled shifts can be launched/)
  assert.match(service, /Class belongs to multiple rooms/)
})

test("room\'s first QR and later roster have distinct instructions", () => {
  const ui = read('src/components/ClassBoardDayView.jsx')
  assert.match(ui, /Assigned teacher: approve this class opening/)
  assert.match(ui, /This room was verified earlier today/)
  assert.match(ui, /No new QR is needed|no new QR is needed/)
  assert.match(ui, /Choose your name/)
})

test('Today dashboard and bulk preparation bind to Nepal live date instead of browsed timetable', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  const views = read('backend/classroom_access/room_views.py')
  assert.match(ui, /\[orgId, coordinatorMode, pinDate\]/)
  assert.match(ui, /expectedDate !== nepalDate\(\)/)
  assert.match(ui, /launchInstitutionDay\(orgId, expectedDate\)/)
  assert.match(ui, /data.local_date !== expectedDate/)
  assert.match(api, /body: \{ expected_date: expectedDate \}/)
  assert.match(views, /expected != nepal_day\(now\).isoformat\(\)/)
})


test('manual launch and challenge issue use fresh locked authority and exact shift revision', () => {
  const launchSource = read('backend/classroom_access/room_launch.py')
  const launch = launchSource.slice(launchSource.indexOf('def launch_room_shift('), launchSource.indexOf('def finish_room_launch('))
  const lockOrder = ['Classroom.objects.select_for_update()', 'ClassShift.objects.select_for_update()', 'RoomDevice.objects.select_for_update()', 'Institution.objects.select_for_update()', 'require_coordinator(coordinator, institution)', 'now = now or timezone.now()', 'if shift.revision != requested_revision:', 'cache.set('].map(token => launch.indexOf(token))
  assert.ok(lockOrder.every((index, i) => index >= 0 && (!i || index > lockOrder[i-1])))
  const service = read('backend/classroom_access/lobby_services.py')
  const issue = service.slice(service.indexOf('def create_shift_activation_challenge('), service.indexOf('def _require_planned_room_launch('))
  const sequence = ['Classroom.objects.select_for_update()', 'ClassShift.objects.select_for_update()', 'RoomDevice.objects.select_for_update()', 'Institution.objects.select_for_update()', 'now = now or timezone.now()', 'not classroom_accepts_changes(classroom)', 'room_session.refresh_from_db()', 'ShiftActivationChallenge.objects.create('].map(token => issue.indexOf(token))
  assert.ok(sequence.every((index,i) => index >= 0 && (!i || index > sequence[i-1])))
  assert.match(issue, /ClassLobbySession.objects.select_for_update\(\).get\(pk=session.pk\)/)
})
