import test from 'node:test'
import { boardPairApprovalUrl, validBoardPairRequestId } from '../src/lib/boardPairApproval.js'
import assert from 'node:assert/strict'
import { roomSetupCodeError } from '../src/lib/classroomPairingCode.js'

test('daily four-digit PIN is not accepted as a room setup code', () => {
  assert.match(roomSetupCodeError('5664'), /teaching PIN/)
  assert.match(roomSetupCodeError('0000'), /teaching PIN/)
  assert.match(roomSetupCodeError('  1234  '), /teaching PIN/)
})

test('room setup codes must be complete but do not expose their content', () => {
  assert.match(roomSetupCodeError(''), /Enter the room setup code/)
  assert.match(roomSetupCodeError('short-code'), /full room setup code/)
  assert.equal(roomSetupCodeError('A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6'), '')
  assert.equal(roomSetupCodeError('a'.repeat(128)), '')
  assert.match(roomSetupCodeError('a'.repeat(129)), /full room setup code/)
})

import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('short code identifies a request, not the device credential', () => {
  const board = read('src/components/BoardConnection.jsx')
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  const service = read('backend/classroom_access/board_connection.py')
  const views = read('backend/classroom_access/board_connection_views.py')
  assert.match(board, /claimBoardConnection\(request\.device_token, approval\.room_id\)/)
  assert.match(board, /Wrong room\? Start again/)
  assert.match(board, /cancelBoardConnection\(token\)/)
  assert.doesNotMatch(board, /localStorage|sessionStorage/)
  assert.match(coordinator, /approveBoardConnection\(orgId, connectRoom\.id, connectCode\)/)
  assert.match(coordinator, /Approval is not pairing yet/)
  assert.match(service, /secrets\.token_urlsafe\(32\)/)
  assert.match(service, /require_coordinator\(row\.approved_by, institution\)/)
  assert.match(service, /row\.room_generation != room\.generation/)
  assert.match(views, /class BoardConnectionApproveView\(CoordinatorAccessView\)/)
  assert.match(views, /class BoardConnectionClaimView\(ClassOnlyAPIView\)/)
  assert.match(views, /_set_room_cookie\(response, token\)/)
})

test('QR includes only a public request selector, with no device token or six-digit code', () => {
  const id = 'ab012345-6789-4abc-8def-123456789abc'
  assert.equal(validBoardPairRequestId(id), true)
  assert.equal(boardPairApprovalUrl(id, 'https://example.test'), 'https://example.test/classroom/pair?request=' + id)
  assert.equal(boardPairApprovalUrl('123456', 'https://example.test'), '')
  assert.equal(boardPairApprovalUrl(id, 'javascript:alert(1)'), '')
})

test('QR approval shares the manual request and requires board confirmation', () => {
  const page = read('src/pages/BoardPairApprovalPage.jsx')
  const board = read('src/components/BoardConnection.jsx')
  const backend = read('backend/classroom_access/board_connection.py')
  assert.match(read('src/App.jsx'), /path="\/classroom\/pair" element=\{<RequireAuth>/)
  assert.match(page, /approveBoardConnection\(orgId, roomId, code, requestId\)/)
  assert.match(page, /room\.enabled && !room\.paired/)
  assert.match(board, /<QRCodeSVG value=\{qrUrl\}/)
  assert.match(board, /boardPairApprovalUrl\(request\?\.request_id,/)
  assert.match(backend, /requests\.filter\(pk=identifier\)/)
  assert.match(backend, /require_finished_room_turn\(room\)/)
  assert.match(read('backend/classroom_access/room_services.py'), /room_session__room=room, current_teacher__isnull=False/)
})
