import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('smartboard displays its own first-party QR instead of typing a secret', () => {
  const board = read('src/pages/ClassBoardPage.jsx')
  assert.match(board, /import \{ QRCodeSVG \} from 'qrcode\.react'/)
  assert.match(board, /startBoardQrPairing/)
  assert.match(board, /pollBoardQrPairing/)
  assert.match(board, /claimBoardQrPairing/)
  assert.match(board, /Show pairing QR/)
  assert.match(board, /\/classroom\/pair\?challenge=/)
  assert.match(board, /qrPairing\.approval_token/)
  assert.match(board, /qrPairing\.verification_code/)
  assert.match(board, /statusResult\.data\?\.status !== 'approved'/)
  assert.match(board, /Manual setup code \(backup\)/)
  assert.doesNotMatch(board, /api\.qrserver\.com|chart\.googleapis\.com/)
})

test('coordinator phone uses a personal login, room selection, six-digit match and separate approval', () => {
  const routes = read('src/App.jsx')
  const page = read('src/pages/RoomBoardPairApprovalPage.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(routes, /path="\/classroom\/pair" element=\{<RequireAuth><RoomBoardPairApprovalPage/)
  assert.match(page, /getAuthSession\(\)/)
  assert.match(page, /listInstitutions\(\)/)
  assert.match(page, /loadRoomDevices\(organizationId\)/)
  assert.match(page, /roles\.has\(org\.role\)/)
  assert.match(page, /\^\\d\{6\}\$/)
  assert.match(page, /approveBoardQrPairing\(/)
  assert.match(page, /window\.history\.replaceState/)
  assert.match(api, /approval_token: approvalToken/)
  assert.match(api, /verification_code: code/)
  assert.match(api, /confirm: true/)
  assert.match(api, /if \(result\.ok\) clearAuthenticatedSession\(\)/)
})

test('server requires coordinator confirmation and never grants PIN or teacher account auth via QR', () => {
  const django = read('backend/classroom_access/room_qr_pairing_views.py')
  const service = read('backend/classroom_access/room_qr_pairing.py')
  assert.match(django, /class BoardPairRequestView\(ClassOnlyAPIView\)/)
  assert.match(django, /class BoardPairClaimView\(ClassOnlyAPIView\)/)
  assert.match(django, /class CoordinatorRoomPairApproveView\(CoordinatorAccessView\)/)
  assert.match(django, /_set_room_cookie\(response, cookie_token\)/)
  assert.match(service, /secrets\.token_urlsafe\(32\)/)
  assert.match(service, /hmac\.compare_digest/)
  assert.match(service, /cache\.add\(_key\("accepted", board_digest\)/)
  assert.match(service, /cache\.add\(_key\("claimed", digest\)/)
  assert.match(service, /room\.generation \+= 1/)
  assert.match(service, /_require_room_turn_finished\(room\)/)
  assert.doesNotMatch(service, /TeachingEntitlement\.objects\.create|TeacherDailyPin\.objects\.create/)
})

test('coordinator creates a room without forcing the old long setup modal', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /Create room/)
  assert.match(ui, /Pair board via QR/)
  assert.match(ui, /Manual setup code/)
  assert.match(ui, /Show pairing QR/)
  assert.doesNotMatch(ui, /setSecret\(\{ type: 'room', name: issued\.room_name, value: issued\.pairing_code \}\)\n    setRoomName/)
})
