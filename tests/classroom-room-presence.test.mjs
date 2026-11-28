import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
test('presence is cookie-scoped, advisory, and generation-bound', () => {
  const service = read('backend/classroom_access/room_presence.py')
  const view = read('backend/classroom_access/room_views.py')
  assert.match(service, /ONLINE_WITHIN_SECONDS = 75/)
  assert.match(service, /session\.device_generation/)
  assert.match(service, /valid_room_session\(session, now=now\)/)
  assert.match(service, /"connection_status": "unknown"/)
  assert.match(view, /class RoomHeartbeatView\(RoomBoardMixin\)/)
  assert.match(view, /note_board_heartbeat\(session=session\)/)
  assert.match(read('backend/classroom_access/urls.py'), /classroom-access\/rooms\/heartbeat\//)
})
test('room directory distinguishes paired and reporting, and refreshes without stale-org updates', () => {
  const coord = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(coord, /room\.connection_status === 'online'/)
  assert.match(coord, /room\.connection_status === 'offline'/)
  assert.match(coord, /connection_status: 'unknown'/)
  assert.match(coord, /'Online now'/)
  assert.match(coord, /roomsOrgRef\.current !== orgId/)
  assert.match(coord, /refreshRooms\(\{ silent: true \}\)/)
  assert.match(coord, /window\.setInterval\(poll, 30000\)/)
})
test('only visible paired boards report presence, without changing teaching state', () => {
  const board = read('src/pages/ClassBoardPage.jsx')
  const effect = board.slice(board.indexOf('// Presence is advisory'), board.indexOf('let mounted = true', board.indexOf('// Presence is advisory')))
  assert.match(effect, /lobby\?\.board_mode !== 'room'/)
  assert.match(effect, /document\.visibilityState === 'hidden'/)
  assert.match(effect, /sendRoomBoardHeartbeat\(\)/)
  assert.match(effect, /setInterval\(\(\) => \{ void pulse\(\) \}, 20000\)/)
  assert.doesNotMatch(effect, /setLobby\(|setOffline\(|setError\(/)
})
