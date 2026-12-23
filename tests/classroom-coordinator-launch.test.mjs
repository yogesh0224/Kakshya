import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { selectBoardView } from '../src/lib/classroomBoardFlow.js'

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
const now = Date.parse('2026-11-10T09:59:00+05:45')
const roomShift = (extra = {}) => ({
  id: 'a', status: 'planned', label: 'Teaching day', class_name: 'SM87',
  opens_at: '2026-11-10T08:00:00+05:45',
  closes_at: '2026-11-10T17:00:00+05:45',
  board_launch_required: true, coordinator_launch_ready: false,
  ...extra,
})

test('planned room shift waits for coordinator then QR then teacher roster', () => {
  assert.equal(selectBoardView([roomShift()], now).mode, 'await-coordinator')
  assert.equal(selectBoardView([roomShift({ coordinator_launch_ready: true })], now).mode, 'opening')
  assert.equal(selectBoardView([roomShift({
    status: 'active', teaching_ready: true,
    current_teacher_id: null,
  })], now).mode, 'handoff')
  assert.equal(selectBoardView([roomShift({
    status: 'active', teaching_ready: true,
    current_teacher_id: 'teacher-a',
  })], now).mode, 'teaching')
})

test('only coordinator can launch a class on a specific already paired room', () => {
  const api = read('backend/classroom_access/room_views.py')
  const service = read('backend/classroom_access/room_launch.py')
  const routes = read('backend/classroom_access/urls.py')
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(api, /class CoordinatorRoomShiftLaunchView\(CoordinatorAccessView\)/)
  assert.match(api, /launch_room_shift\(/)
  assert.match(service, /require_coordinator\(coordinator, room\.institution\)/)
  assert.match(service, /room\.classrooms\.filter\(pk=shift\.classroom_id\)\.exists\(\)/)
  assert.match(service, /RoomDeviceSession\.objects\.filter\(/)
  assert.match(service, /valid_room_session\(session, now=now\)/)
  assert.match(service, /cache\.set\(_key\(shift\.pk, session\.pk\)/)
  assert.match(routes, /CoordinatorRoomShiftLaunchView\.as_view\(\)/)
  assert.match(ui, /Prepare class on/)
  assert.match(ui, /name: 'Assign a room'/)
  assert.match(ui, /name: 'Pair its board'/)
  assert.match(ui, /action: \(\) => openSetup\('board-section-title'\)/)
  assert.match(ui, /onClick=\{\(\) => launchClass\(item\)\}/)
})

test('paired board auto-shows QR but never before the coordinator launch', () => {
  const board = read('src/pages/ClassBoardPage.jsx')
  const stage = read('src/components/ClassBoardDayView.jsx')
  const views = read('backend/classroom_access/room_views.py')
  const lobby = read('backend/classroom_access/room_services.py')
  assert.match(board, /next\.shift\.coordinator_launch_ready !== true/)
  assert.match(board, /void getChallenge\(next\.shift\)/)
  assert.match(stage, /Waiting for today's launch/)
  assert.match(stage, /Ask the coordinator to prepare this opening from Classrooms → Today/)
  assert.match(stage, /board updates automatically/)
  assert.match(stage, /Class opening QR and manual code/)
  assert.match(stage, /<QRCodeSVG value=\{openingQrLink\}/)
  assert.match(stage, /openingChallenge\.manual_code/)
  assert.match(views, /paired_room_launch_ready\(/)
  assert.match(lobby, /record\["coordinator_launch_ready"\]/)
})

test('PIN cannot open a scheduled room before personally approved one-time QR', () => {
  const teaching = read('backend/classroom_access/teaching_services.py')
  const material = read('backend/classroom_access/board_materials.py')
  assert.match(teaching, /if shift\.status != ClassShift\.Status\.ACTIVE:/)
  assert.doesNotMatch(teaching, /direct_open\s*=/)
  assert.match(teaching, /check_teacher_daily_pin\(/)
  assert.match(material, /Resource\.Visibility\.CLASS_VISIBLE/)
  assert.match(material, /Resource\.Visibility\.PRESENT_ONLY/)
  assert.match(material, /resource\.visibility not in/)
  const owner = read('backend/classroom_access/models.py')
  const migration = read('backend/classroom_access/migrations/0005_pin_use_per_board_shift.py')
  assert.match(owner, /unique_room_shift_teacher_pin_use/)
  assert.match(migration, /unique_room_shift_teacher_pin_use/)
  assert.match(migration, /unique_legacy_shift_teacher_pin_use/)
})

test("teacher's personal Home makes QR approval and daily PIN visible", () => {
  const page = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  const home = page.indexOf("activeTab === 'home'")
  const classes = page.indexOf('id="teacher-home-classes"', home)
  const pin = page.indexOf("Daily board PIN", home)
  const opening = page.indexOf('Approve a classroom', home)
  assert.ok(home >= 0 && pin > home && opening > pin && classes > opening,
    'Daily PIN and board approval lead; assigned classes remain visible')
  assert.match(page, /Scan board QR/)
  assert.match(page, /Review opening/)
  assert.match(page, /Only class-shared materials are available on the board/)
  assert.match(page, /Your personal Library and teacher-private files stay locked/)
})
