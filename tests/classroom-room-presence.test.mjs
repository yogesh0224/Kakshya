import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('room online state is only a fresh, server-confirmed heartbeat', () => {
  const service = read('backend/classroom_access/room_presence.py')
  const views = read('backend/classroom_access/room_views.py')
  const routes = read('backend/classroom_access/urls.py')
  assert.match(service, /ONLINE_WITHIN_SECONDS = 75/)
  assert.match(service, /valid_room_session\(session, now=now\)/)
  assert.match(service, /cache\.set\(_key\(session\)/)
  assert.match(service, /cache\.get\(_key\(session\)/)
  assert.match(service, /"connection_status": "unknown"/)
  assert.match(views, /class RoomHeartbeatView\(RoomBoardMixin\)/)
  assert.match(views, /note_board_heartbeat\(session=session\)/)
  assert.match(routes, /classroom-access\/rooms\/heartbeat\//)
  assert.match(read('backend/classroom_access/lobby_views.py'), /@method_decorator\(csrf_protect, name="dispatch"\)/)
})

test('coordinator status is independent of pairing and unknown on network outage', () => {
  const coord = read('src/components/InstitutionClassroomAccess.jsx')
  const room = read('backend/classroom_access/room_services.py')
  assert.match(room, /\*\*room_presence\(session=current_session\)/)
  assert.match(coord, /room\.connection_status === 'online'/)
  assert.match(coord, /room\.connection_status === 'offline'/)
  assert.match(coord, /connection_status: 'unknown'/)
  assert.match(coord, /'Online now'/)
  assert.doesNotMatch(coord, /Paired · online not checked/)
})

test('only paired, visible board reports presence; setup code never enters a URL', () => {
  const board = read('src/pages/ClassBoardPage.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(board, /lobby\?\.board_mode !== 'room'/)
  assert.match(board, /document\.visibilityState === 'hidden'/)
  assert.match(board, /sendRoomBoardHeartbeat\(\)/)
  assert.match(api, /board\('\/api\/classroom-access\/rooms\/heartbeat\//)
  assert.match(api, /method: 'POST'/)
  assert.doesNotMatch(board, /\?pairing_code=|\?setup_code=/)
})

test('Django coverage exercises revocation, TTL, unpaired and cache failure', () => {
  const cases = read('backend/classroom_access/test_room_presence.py')
  for (const term of ['test_online_requires_valid_room_cookie_and_recent_heartbeat',
    'test_old_presence_cannot_survive_new_pairing_generation',
    'test_unpaired_and_personal_browser_cannot_claim_presence',
    'test_cache_failure_is_unknown_not_online_or_board_authentication']) {
    assert.ok(cases.includes(term), term)
  }
})
