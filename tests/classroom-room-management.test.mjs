import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('coordinator can navigate directly to rooms, schedules, teacher PINs', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /aria-label="Classroom workspace navigation"/)
  assert.match(ui, /onClick=\{\(\) => selectWorkspaceSection\(id\)\}/)
  assert.match(ui, /function openSetup\(section/)
  assert.match(ui, /section === 'board-section-title' \? 'rooms'/)
  assert.match(ui, /section === 'shift-section-title' \? 'schedule'/)
  assert.match(ui, /setupSection === 'rooms' && <section/)
  assert.match(ui, /setupSection === 'schedule' && <TimetableWorkspace/)
  assert.match(ui, /setupSection === 'teachers' && <section/)
  assert.match(ui, /id="teacher-pins-section"/)
  assert.match(ui, /Find room or class/)
})

test('room number/name and class assignments can be edited together', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  const django = read('backend/classroom_access/room_views.py')
  assert.match(ui, /Edit room/)
  assert.match(ui, /Room number or name/)
  assert.match(ui, /setEditingRoomName\(room\.name\)/)
  assert.match(ui, /editRoomDevice\(/)
  assert.match(ui, /Save room changes/)
  assert.match(api, /export const editRoomDevice/)
  assert.match(api, /method: 'PATCH', csrf: true, body: \{ name, class_ids: classIds \}/)
  assert.match(django, /class RoomDeviceDetailView\(CoordinatorAccessView\)/)
  assert.match(django, /class_ids=request\.data\.get\("class_ids"\)/)
})

test('room removal is reversible and requires fresh device pairing', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  const service = read('backend/classroom_access/room_services.py')
  assert.match(ui, /Remove room/)
  assert.match(ui, /await confirmAction\(/)
  assert.match(ui, /Removed rooms \(/)
  assert.match(ui, /Restore room/)
  assert.match(api, /export const removeRoomDevice/)
  assert.match(api, /method: 'DELETE', csrf: true/)
  assert.match(api, /export const restoreRoomDevice/)
  assert.match(service, /room\.enabled = False/)
  assert.match(service, /RoomDeviceSession\.objects\.filter\(/)
  assert.match(service, /room\.generation \+= 1/)
  assert.match(service, /A class shift is still open on this room board/)
  assert.match(service, /def restore_room\(/)
})

test('protected PDF sources stay valid JS and preserve URL isolation', async () => {
  const { isAllowedProtectedPdfUrl } = await import('../src/lib/protectedPdfUrls.js')
  const ui = read('src/lib/protectedPdfUrls.js')
  assert.doesNotMatch(ui, /\)\n,\n  'i',/)
  const id = 'd715787b-4a25-422e-a190-0edcf829817a'
  const resource = 'b93b837a-962c-4181-a7d5-c63240481d63'
  const allowed = '/api/classroom-access/shifts/' + id + '/teaching/materials/' + resource + '/file/'
  assert.equal(isAllowedProtectedPdfUrl(allowed), true)
  assert.equal(isAllowedProtectedPdfUrl(allowed + '?download=1'), false)
  assert.equal(isAllowedProtectedPdfUrl('https://evil.example' + allowed), false)
})


test('room setup prioritizes paired status, guidance, and hides dangerous maintenance actions', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /Rooms & boards/)
  assert.match(ui, /Room setup overview/)
  assert.match(ui, /Teaching rooms/)
  assert.match(ui, /Assigned classes/)
  assert.match(ui, /Paired · connection unknown/)
  assert.match(ui, /Needs pairing/)
  assert.match(ui, /Connect board/)
  assert.match(ui, /Replace setup code/)
  assert.match(ui, /Unpair board/)
  assert.match(ui, /Remove room/)
  assert.match(ui, /The current board will be unpaired/)
  assert.match(ui, /This is not a permanent deletion/)
  assert.match(ui, /Paired does not mean currently online/)
})


test('room directory stays visible and advanced actions are inside the focused room dialog', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /function RoomDialog/)
  assert.match(ui, /dialog\.showModal\(\)/)
  assert.match(ui, /roomFormOpen && <RoomDialog/)
  assert.match(ui, /editingRoom && <RoomDialog/)
  assert.match(ui, /Advanced room settings/)
  assert.match(ui, /setRoomClassIds\(\[\]\)/)
  assert.doesNotMatch(ui, /setRoomClassIds\(selected \?/)
  assert.match(ui, /Discard unsaved room changes/)
  assert.match(ui, /roomsReadVersion\.current/)
  assert.match(ui, /roomsWorkspace \|\| coordinatorMode === 'today'\) && <>/)
  assert.match(ui, /Retry rooms/)
})


test('room and roster association locks precede authority locks', () => {
  const source = read('backend/classroom_access/room_services.py')
  const validate = source.slice(source.indexOf('def _check_class_ids('), source.indexOf('def create_room('))
  assert.match(validate, /Classroom.objects.select_for_update\(\).filter\([\s\S]*?\).order_by\("pk"\)/)
  for (const [start, end, lock] of [
    ['def create_room(', 'def lock_room_and_institution(', 'Institution.objects.select_for_update()'],
    ['def update_room_classes(', 'def rename_room(', 'lock_room_and_institution('],
    ['def rename_room(', 'def archive_room(', 'lock_room_and_institution('],
  ]) {
    const method = source.slice(source.indexOf(start), source.indexOf(end))
    const classes = method.indexOf('_check_class_ids(')
    const authority = method.indexOf(lock)
    assert.ok(classes >= 0 && classes < authority && authority < method.indexOf('require_coordinator(coordinator, institution)', authority))
  }
  const roster = read('backend/classrooms/institution_views.py')
  for (const [start,end] of [
    ['class InstitutionClassAssignmentView', 'class InstitutionClassUnassignmentView'],
    ['class InstitutionClassUnassignmentView', 'class InstitutionLessonDetailView'],
  ]) {
    const method = roster.slice(roster.indexOf(start), roster.indexOf(end))
    const auth = method.indexOf('require_staff(request, org)')
    const klass = method.indexOf('Classroom.objects.select_for_update()')
    const org = method.indexOf('Institution.objects.select_for_update()')
    assert.ok(auth >= 0 && auth < klass && klass < org && org < method.indexOf('require_staff(request, org)', org))
  }
})
