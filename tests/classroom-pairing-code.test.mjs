import test from 'node:test'
import { boardPairApprovalUrl, validBoardPairRequestId, verifiedBoardConnectionReceipt, verifiedBoardApprovalReceipt, verifiedBoardEnrollmentRequest, verifiedBoardEnrollmentStatus } from '../src/lib/boardPairApproval.js'
import assert from 'node:assert/strict'
import { roomSetupCodeError } from '../src/lib/classroomPairingCode.js'
import { classroomApprovalQrPolicy, classroomOpeningQrUrl, classroomOpeningScanDestination } from '../src/lib/classroomApprovalQr.js'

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
  assert.match(coordinator, /approveBoardConnection\(orgId, connectRoom\.id, connectCode, undefined, scope.revision\)/)
  assert.match(coordinator, /Approval is not pairing yet/)
  assert.match(service, /secrets\.token_urlsafe\(32\)/)
  assert.match(service, /require_coordinator\(row\.approved_by, institution\)/)
  assert.match(service, /row\.room_generation != room\.generation/)
  assert.match(views, /class BoardConnectionApproveView\(CoordinatorAccessView\)/)
  assert.match(views, /class BoardConnectionClaimView\(ClassOnlyAPIView\)/)
  const claim = views.split('class BoardConnectionClaimView(')[1].split('\nclass ')[0]
  assert.match(claim, /session, token = claim_connection\(token=_fields\(request\)\.get\("device_token"\)/)
  assert.match(claim, /"expires_at": room_session_deadline\(session\)/)
  assert.match(claim, /_set_room_cookie\(response, token, session=session\)/)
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
  assert.match(page, /approveBoardConnection\(orgId, roomId, code, requestId, authRevision\)/)
  assert.match(page, /room\.enabled && !room\.paired/)
  assert.match(board, /<QRCodeSVG value=\{qrUrl\}/)
  assert.match(board, /boardPairApprovalUrl\(request\?\.request_id,/)
  assert.match(backend, /requests\.filter\(pk=identifier\)/)
  assert.match(backend, /require_finished_room_turn\(room\)/)
  assert.match(read('backend/classroom_access/room_services.py'), /room_session__room=room, current_teacher__isnull=False/)
})


test('claim receipt requires the exact room and a parseable expiry', () => {
  const valid = { room_id: 'room-a', expires_at: '2027-01-01T00:00:00Z' }
  assert.equal(verifiedBoardConnectionReceipt(valid, 'room-a'), true)
  assert.equal(verifiedBoardConnectionReceipt(valid, 'room-b'), false)
  assert.equal(verifiedBoardConnectionReceipt({ ...valid, expires_at: '' }, 'room-a'), false)
  assert.equal(verifiedBoardConnectionReceipt(null, 'room-a'), false)
})

test('uncertain short-code claim retains proof and verifies the expected room without legacy fallback', () => {
  const board = read('src/components/BoardConnection.jsx')
  const confirm = board.slice(board.indexOf('async function confirm()'), board.indexOf('async function reset()'))
  assert.match(confirm, /claimAttempted.current = true/)
  assert.match(confirm, /setUncertain\(true\)/)
  assert.ok(confirm.indexOf('const existing = await onPaired(approval.room_id)') < confirm.indexOf('await claimBoardConnection(request.device_token, approval.room_id)'))
  assert.match(confirm, /verifiedBoardConnectionReceipt\(result.data, approval.room_id\)/)
  assert.match(confirm, /await onPaired\(approval.room_id\)/)
  assert.doesNotMatch(confirm, /setRequest\(null\)|setApproval\(null\)/)
  const page = read('src/pages/ClassBoardPage.jsx')
  assert.match(page, /!expectedRoomId && !result.ok/)
  assert.match(page, /result.data\?\.room_id !== expectedRoomId/)
  assert.match(page, /return refresh\(\{ expectedRoomId \}\)/)
  const service = read('backend/classroom_access/board_connection.py')
  const claim = service.slice(service.indexOf('def claim_connection('), service.indexOf('def cancel_connection('))
  assert.ok(claim.indexOf('select_for_update()') < claim.indexOf('now = now or timezone.now()'))
  assert.match(claim, /room.generation != row.room_generation \+ 1/)
  assert.match(claim, /token_digest=_digest\(session_token\)/)
  assert.ok(claim.indexOf('return session, session_token') < claim.indexOf('RoomDeviceSession.objects.create('))
})

test('approval QR policy permits only the issuing frontend origin', () => {
  const origin = 'https://school.example'
  assert.deepEqual(classroomApprovalQrPolicy(origin), { origin, notice: '' })
  assert.equal(classroomApprovalQrPolicy(origin, origin + '/').origin, origin)
  for (const wrong of ['https://other.example', 'http://school.example', 'https://school.example:444',
    'https://school.example/path', origin + '?x=1', origin + '#x', 'https://user@school.example',
    'https://school.example\\evil', 'not a URL', '//school.example', 'javascript:alert(1)']) {
    const policy = classroomApprovalQrPolicy(origin, wrong)
    assert.equal(policy.origin, '', wrong)
    assert.match(policy.notice, /configured public site/)
    assert.equal(boardPairApprovalUrl('ab012345-6789-4abc-8def-123456789abc', policy.origin), '')
    assert.equal(classroomOpeningQrUrl('a'.repeat(32), policy), '')
  }
  assert.equal(classroomApprovalQrPolicy('invalid').origin, '')
})

test('loopback QR is marked same-device only, including IPv6 and alternate loopback addresses', () => {
  for (const site of ['http://localhost:5173', 'http://127.0.0.2:5173', 'http://[::1]:5173', 'http://dev.localhost:5173', 'http://0.0.0.0:5173']) {
    const policy = classroomApprovalQrPolicy(site)
    assert.equal(policy.origin, site)
    assert.match(policy.notice, /same-device testing only/)
  }
  assert.equal(classroomApprovalQrPolicy('http://192.168.1.20:5173').notice, '')
})

test('opening QR and scanner share a strict same-origin challenge contract', () => {
  const origin = 'https://school.example'
  const challenge = 'a'.repeat(40)
  const policy = classroomApprovalQrPolicy(origin)
  const route = '/classroom/activate?challenge=' + challenge
  assert.equal(classroomOpeningQrUrl(challenge, policy), origin + route)
  assert.equal(classroomOpeningScanDestination(origin + route, origin), route)
  for (const bad of ['https://other.example' + route, 'http://school.example' + route,
    'https://user:pass@school.example' + route, origin + route + '#fragment',
    origin + route + '&challenge=' + challenge, origin + route + '&next=elsewhere',
    origin + '/classroom/pair?challenge=' + challenge, route, origin + '/classroom/activate?challenge=short',
    origin + '/classroom/activate?challenge=' + 'a'.repeat(257), origin + route + '%0A']) {
    assert.equal(classroomOpeningScanDestination(bad, origin), '', bad)
  }
  for (const bad of ['', 'a'.repeat(31), 'a'.repeat(257), 'a'.repeat(32) + '\n']) {
    assert.equal(classroomOpeningQrUrl(bad, policy), '')
  }
})

test('all board QR surfaces gate rendering while preserving manual codes', () => {
  const board = read('src/components/BoardConnection.jsx')
  const page = read('src/pages/ClassBoardPage.jsx')
  const day = read('src/components/ClassBoardDayView.jsx')
  assert.match(board, /classroomApprovalQrPolicy\(window\.location\.origin,/)
  assert.match(board, /boardPairApprovalUrl\(request\?\.request_id, qrPolicy\.origin\)/)
  assert.match(board, /qrUrl && <div/)
  assert.match(board, /request\.code\.slice/)
  assert.match(page, /classroomOpeningQrUrl\(challenge\?\.challenge, qrPolicy\)/)
  assert.match(page, /remaining > 0 && qrLink/)
  assert.match(page, /remaining > 0 && challenge\.manual_code/)
  assert.match(day, /openingQrLink && <div/)
  assert.match(day, /openingChallenge\.manual_code/)
  assert.doesNotMatch(page, /new URL\(approvalOrigin\)/)
})

test('QR approval receipt must match exact request, institution, room and approver', () => {
  const scope = { requestId: 'ab012345-6789-4abc-8def-123456789abc', orgId: 'org-a', roomId: 'room-a', userId: 'user-a' }
  const receipt = { request_id: scope.requestId, institution_id: scope.orgId, room_id: scope.roomId, approved_by_id: scope.userId, status: 'approved', paired: false, room_name: '101', expires_at: '2027-01-01T00:00:00Z' }
  assert.equal(verifiedBoardApprovalReceipt(receipt, scope), true)
  for (const wrong of [null, {}, { ...receipt, request_id: 'other' }, { ...receipt, institution_id: 'other' }, { ...receipt, room_id: 'other' }, { ...receipt, approved_by_id: 'other' }, { ...receipt, paired: true }, { ...receipt, expires_at: '' }]) {
    assert.equal(verifiedBoardApprovalReceipt(wrong, scope), false)
  }
})

test('QR approval directory and confirmation are fenced by authentication revision', () => {
  const page = read('src/pages/BoardPairApprovalPage.jsx')
  assert.match(page, /useSyncExternalStore\(subscribeToAuthChanges, getAuthRevision, getAuthRevision\)/)
  assert.match(page, /key=\{requestId \+ '\/' \+ session.userId \+ '\/' \+ authRevision\}/)
  assert.match(page, /getAuthRevision\(\) === authRevision/)
  assert.match(page, /listInstitutions\(authRevision\)/)
  assert.match(page, /loadRoomDevices\(orgId, authRevision\)/)
  assert.match(page, /loadedOrg === orgId/)
  assert.match(page, /if \(!isCurrent\(\)\) return/)
  assert.match(page, /verifiedBoardApprovalReceipt\(result.data, \{ requestId, orgId, roomId, userId \}\)/)
  assert.match(page, /if \(uncertain\) return/)
})

test('connection status must match the original request and expiry and include the approved room', () => {
  const request = { request_id: 'ab012345-6789-4abc-8def-123456789abc', code: '012345', device_token: 'A'.repeat(43), expires_at: '2027-01-01T00:00:00Z' }
  const now = Date.parse(request.expires_at) - 1000
  const approved = { request_id: request.request_id, expires_at: request.expires_at, status: 'approved', room_id: 'room', institution_id: 'org', room_name: '101', institution_name: 'School' }
  assert.equal(verifiedBoardEnrollmentRequest(request, now), true)
  assert.equal(verifiedBoardEnrollmentRequest({ ...request, device_token: '012345' }, now), false)
  assert.equal(verifiedBoardEnrollmentStatus(approved, request, now), true)
  assert.equal(verifiedBoardEnrollmentStatus({ ...approved, status: 'waiting' }, request, now), true)
  for (const bad of [{ ...approved, request_id: 'other' }, { ...approved, expires_at: '2027-01-02T00:00:00Z' }, { ...approved, institution_id: '' }, { ...approved, room_id: '' }, { ...approved, status: 'unknown' }]) {
    assert.equal(verifiedBoardEnrollmentStatus(bad, request, now), false)
  }
  assert.equal(verifiedBoardEnrollmentStatus(approved, request, now + 1000), false)
})

test('manual coordinator approval checks exact scope and fences uncertain outcomes', () => {
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  const scope = { orgId: 'org-a', roomId: 'room-a', userId: 'user-a' }
  const receipt = { request_id: 'ab012345-6789-4abc-8def-123456789abc', institution_id: scope.orgId, room_id: scope.roomId, approved_by_id: scope.userId, status: 'approved', paired: false, room_name: '101', expires_at: '2027-01-01T00:00:00Z' }
  assert.equal(verifiedBoardApprovalReceipt(receipt, scope), true)
  assert.equal(verifiedBoardApprovalReceipt({ ...receipt, request_id: '' }, scope), false)
  assert.equal(verifiedBoardApprovalReceipt({ ...receipt, institution_id: 'wrong' }, scope), false)
  assert.match(coordinator, /scope.revision === getAuthRevision\(\)/)
  assert.match(coordinator, /verifiedBoardApprovalReceipt\(result.data, scope\)/)
  assert.match(coordinator, /else if \(result.ok \|\| result.uncertain\)/)
  assert.match(coordinator, /connectUncertain \? <div/)
})

test('credential types are exact and wrong pasted credentials are never truncated into valid codes', async () => {
  const { validBoardConnectionCode, validTeacherPin, validOpeningCode, classroomCredentialError } = await import('../src/lib/classroomPairingCode.js')
  assert.equal(validTeacherPin('0042'), true)
  assert.equal(validTeacherPin('004299'), false)
  assert.equal(validBoardConnectionCode('001234'), true)
  assert.equal(validBoardConnectionCode('0012345'), false)
  assert.equal(validBoardConnectionCode('00x1234'), false)
  assert.equal(validOpeningCode('ABCD-EFGH-JKLM'), true)
  assert.equal(validOpeningCode('ABCD-EFGH-JKLM!'), false)
  assert.equal(validOpeningCode('ABCD-EFGH-JKLM-NPQR'), false)
  assert.match(classroomCredentialError('123456', 'pin'), /connection code/)
  assert.match(classroomCredentialError('0042', 'opening'), /teaching PIN/)
  assert.match(roomSetupCodeError('123456'), /connection code/)
  assert.match(roomSetupCodeError('ABCD-EFGH-JKLM'), /opening code/)
  assert.doesNotMatch(read('src/pages/BoardPairApprovalPage.jsx'), /setCode\(event.target.value.replace/)
  assert.doesNotMatch(read('src/pages/InstitutionTeacherWorkspacePage.jsx'), /setManualCode\(event.target.value.toUpperCase\(\).replace/)
  assert.doesNotMatch(read('src/components/ClassBoardDayView.jsx'), /pin: event.target.value.replace/)
})


test('new-room creation opens the same fenced approval dialog as existing rooms', () => {
  const source = read('src/components/InstitutionClassroomAccess.jsx')
  const add = source.slice(source.indexOf('async function addRoom('), source.indexOf('function openConnection('))
  assert.match(add, /const revision = getAuthRevision\(\)/)
  assert.match(add, /getAuthRevision\(\) !== revision/)
  assert.match(add, /connectionVersion\.current !== version/)
  assert.match(add, /roomsOrgRef\.current !== orgId/)
  assert.match(add, /openConnection\(issued\.room\)/)
  assert.doesNotMatch(add, /setConnectRoom\(/)
  const open = source.slice(source.indexOf('function openConnection('), source.indexOf('function closeConnection('))
  assert.match(open, /connectionScope\.current = \{ orgId, roomId: room.id, userId: session.userId, revision: getAuthRevision\(\) \}/)
})

test('portable PIN is accepted as a teaching credential but not a setup token', async () => {
  const { validTeacherPin, roomSetupCodeError } = await import('../src/lib/classroomPairingCode.js')
  assert.equal(validTeacherPin('012345678901'), true)
  assert.equal(validTeacherPin('0123456789012'), false)
  assert.match(roomSetupCodeError('012345678901'), /teaching PIN/)
})
