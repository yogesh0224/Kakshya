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
  assert.match(ui, /setEditingRoomName\(opening \? room\.name : ''\)/)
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
  assert.match(ui, /window\.confirm\(/)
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
  assert.doesNotMatch(ui, /Set up a classroom in three steps/)
  assert.match(ui, /Assigned classes/)
  assert.match(ui, /Paired · connection not verified/)
  assert.match(ui, /Needs pairing/)
  assert.match(ui, /Pair board/)
  assert.match(ui, /Replace setup code/)
  assert.match(ui, /Unpair board/)
  assert.match(ui, /Remove room/)
  assert.match(ui, /The current board will be unpaired/)
  assert.match(ui, /This is not a permanent deletion/)
  assert.match(ui, /qrGuideRoomId === room\.id/)
  assert.doesNotMatch(ui, /No daily teacher PIN or personal Library access is used during board setup/)
})


test('room actions stay compact and More is a non-stretching overlay', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /absolute right-0 top-full z-30/)
  assert.match(ui, /relative shrink-0/)
  assert.match(ui, /aria-label=\{'More actions for '/)
  assert.match(ui, /className="space-y-3"/)
  assert.match(ui, /Dismiss pairing help/)
  assert.doesNotMatch(ui, /overflow-hidden rounded-\[24px\]/)
  assert.doesNotMatch(ui, /Set up a classroom in three steps<\/h4>/)
})
