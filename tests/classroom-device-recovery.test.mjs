import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { withBoardRequestDeadline, BOARD_REQUEST_TIMEOUT_MS, BOARD_SAVE_TIMEOUT_MS } from '../src/lib/boardRequestDeadline.js'

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')

test('board client renews the room-only cookie using CSRF and never exposes the token', () => {
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(api, /export const renewRoomBoardSession/)
  assert.match(api, /classroom-access\/rooms\/renew\//)
  assert.match(api, /method: 'POST', body: \{\}/)
  assert.match(api, /if \(method !== 'GET'\) headers\['X-CSRFToken'\] = await csrf\(context, path\.startsWith\('\/api\/classroom-access\/independent\/'\)\)/)
  assert.match(api, /credentials: 'include', cache: 'no-store'/)
})

test('board renews in its existing room session without restarting lessons', () => {
  const ui = read('src/pages/ClassBoardPage.jsx')
  assert.match(ui, /const nextRenewalAtRef = useRef\(0\)/)
  assert.match(ui, /const renewingRef = useRef\(false\)/)
  assert.match(ui, /if \(lobby\?\.board_mode !== 'room'\) return undefined/)
  assert.match(ui, /result = await renewRoomBoardSession\(\)/)
  assert.match(ui, /12 \* 60 \* 60 \* 1000/)
  assert.match(ui, /5 \* 60 \* 1000/)
  assert.match(ui, /setLobby\(\(previous\) => previous\?\.board_mode === 'room'/)
  assert.doesNotMatch(ui, /window\.location\.reload\(/)
  assert.doesNotMatch(ui, /localStorage\.setItem\([^\n]*room/)
})

test('offline startup recovers without unpairing or requiring a new setup code', () => {
  const ui = read('src/pages/ClassBoardPage.jsx')
  assert.match(ui, /if \(!lobby && !offline\) return undefined/)
  assert.match(ui, /const interval = lobby \? \(challenge \? 3000 : 5000\) : 10000/)
  assert.match(ui, /if \(!lobby && offline\) return <Shell compact>/)
  assert.match(ui, /This board will retry automatically/)
  assert.match(ui, /Try now/)
  assert.match(ui, /setOffline\(false\)/)
})

test('backend renewal remains CSRF protected, room restricted and capped', () => {
  const services = read('backend/classroom_access/room_services.py')
  const views = read('backend/classroom_access/room_views.py')
  const urls = read('backend/classroom_access/urls.py')
  assert.match(services, /ROOM_SESSION_ABSOLUTE_AGE = timedelta\(days=180\)/)
  assert.match(services, /def renew_room_session\(\*, token, now=None\):/)
  assert.match(services, /valid_room_session\(session, now=now\)/)
  assert.match(services, /min\(max\(session\.expires_at, now \+ ROOM_SESSION_AGE\), absolute_deadline\)/)
  assert.match(services, /room_session_deadline\(session\) > now/)
  const lobby = read('backend/classroom_access/lobby_views.py')
  assert.match(lobby, /@method_decorator\(csrf_protect, name="dispatch"\)\s+class RestrictedBoardAPIView\(/)
  assert.match(lobby, /class ClassOnlyAPIView\(RestrictedBoardAPIView\):/)
  assert.match(views, /class RoomBoardMixin\(ClassOnlyAPIView\):/)
  assert.match(views, /class RoomSessionRenewView\(RoomBoardMixin\):/)
  const renewal = views.split('class RoomSessionRenewView(')[1].split('\nclass ')[0]
  assert.match(renewal, /token = request\.COOKIES\.get\(ROOM_COOKIE,/)
  assert.match(renewal, /session = renew_room_session\(token=token\)/)
  assert.match(renewal, /_set_room_cookie\(response, token, session=session\)/)
  assert.match(renewal, /except PermissionDenied:[\s\S]*?_clear_room_cookie\(response\)\s+return response/)
  const cookie = views.split('def _set_room_cookie(')[1].split('\ndef ')[0]
  assert.match(services, /return min\(session\.expires_at, session\.created_at \+ ROOM_SESSION_ABSOLUTE_AGE\)/)
  assert.match(cookie, /room_session_deadline\(session\) - timezone\.now\(\)/)
  assert.match(cookie, /max_age=max\(0, int\(\(room_session_deadline\(session\) - timezone\.now\(\)\)\.total_seconds\(\)\)\)/)
  assert.match(cookie, /httponly=True/)
  assert.match(urls, /classroom-access\/rooms\/renew\//)
  assert.doesNotMatch(views, /request\.data\.get\('token'\)/)
})

test('Windows startup persists a separate room profile and waits for the web app', () => {
  const script = read('scripts/install-smartboard-startup.ps1')
  const launcher = read('scripts/start-smartboard.ps1')
  assert.match(script, /GetFolderPath\("Startup"\)/)
  assert.match(script, /ClassroomBoardProfile/)
  assert.match(script, /ClassroomBoard.config.json/)
  assert.match(script, /Copy-Item -LiteralPath \$launcherSource/)
  assert.match(script, /CreateShortcut\(\$shortcutPath\)/)
  assert.match(script, /ExecutionPolicy RemoteSigned/)
  assert.match(script, /\$url\.Scheme -ne "https"/)
  assert.match(script, /\$Remove/)
  assert.match(launcher, /Invoke-WebRequest -Uri \$uri\.AbsoluteUri -Method Get/)
  assert.match(launcher, /Start-Sleep -Seconds 10/)
  assert.match(launcher, /Start-Process -FilePath \$browserPath/)
  assert.match(launcher, /--user-data-dir/)
  assert.match(launcher, /--app=/)
  assert.match(launcher, /--start-fullscreen/)
  for (const source of [script, launcher]) {
    assert.doesNotMatch(source, /--inprivate|--incognito|--kiosk/)
    assert.doesNotMatch(source, /Invoke-Expression|schtasks\.exe|Set-ExecutionPolicy/)
    assert.doesNotMatch(source, /room_cookie|TeacherDailyPin|password=/i)
  }
})

test('coordinator receives advance re-pair notice without exposing board secrets', () => {
  const rooms = read('backend/classroom_access/room_services.py')
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(rooms, /"re_pair_by":/)
  assert.match(rooms, /current_session\.created_at \+ ROOM_SESSION_ABSOLUTE_AGE/)
  assert.match(ui, /room\.re_pair_by/)
  assert.match(ui, /14 \* 24 \* 60 \* 60 \* 1000/)
  assert.match(ui, /Re-pair soon/)
  assert.match(ui, /schedule after classes/)
})

test('emergency unpair revokes pending enrollment and fences stale board checkpoint writes', () => {
  const service = readFileSync(new URL('../backend/classroom_access/room_services.py', import.meta.url), 'utf8')
  const memory = readFileSync(new URL('../backend/classroom_access/board_memory.py', import.meta.url), 'utf8')
  const recovery = readFileSync(new URL('../backend/classroom_access/board_memory_recovery.py', import.meta.url), 'utf8')
  assert.match(service, /BoardConnectionRequest\.objects\.filter\(/)
  assert.match(service, /require_finished_room_turn\(room\)/)
  assert.match(memory, /board\["room_session"\]\.refresh_from_db\(\)/)
  assert.match(recovery, /verified_turn\(session\)/)
  assert.match(recovery, /turn\.get\("room_session_id"\) !=/)
})

test('suspended teacher recovery is staff-only, explicit, audited and does not restore access', () => {
  const api = read('backend/operations/emergency_board_recovery.py')
  const account = read('backend/operations/views.py')
  const panel = read('src/components/EmergencyBoardRecoveryPanel.jsx')
  const routes = read('backend/operations/urls.py')
  assert.match(api, /permission_classes = \[IsAdminUser\]/)
  assert.match(api, /if teacher\.is_active:/)
  assert.match(api, /session\.revision < 1/)
  assert.match(api, /board_lesson\.emergency_checkpoint_recovered/)
  assert.match(api, /verified_turn\(session\)/)
  assert.match(account, /revoke_teacher_pins_for_membership_change\(/)
  assert.match(routes, /emergency-board-lessons\//)
  assert.match(panel, /!acknowledged/)
  assert.match(panel, /data\.account_disabled !== true/)
  assert.match(read('src/lib/adminApi.js'), /acknowledge_last_checkpoint: true/)
  assert.match(read('src/pages/AdminUserManagePage.jsx'), /<EmergencyBoardRecoveryPanel key=\{userId\}/)
})

test('board request deadline prevents dispatch after stalled CSRF and late continuation', async () => {
  let resume, dispatched = false, signal
  const pending = new Promise(resolve => { resume = resolve })
  const result = await withBoardRequestDeadline(async context => {
    signal = context.signal
    await pending
    context.markDispatched()
    dispatched = true
    return { ok: true }
  }, { timeoutMs: 10, write: true })
  assert.equal(result.kind, 'timeout')
  assert.equal(result.uncertain, false)
  assert.equal(signal.aborted, true)
  resume()
  await Promise.resolve()
  assert.equal(dispatched, false)
})

test('lost response after dispatch reports uncertain write without replay', async () => {
  let calls = 0
  const result = await withBoardRequestDeadline(async context => {
    context.markDispatched()
    calls++
    await new Promise(() => {})
  }, { timeoutMs: 10, write: true })
  assert.equal(result.ok, false)
  assert.equal(result.kind, 'timeout')
  assert.equal(result.uncertain, true)
  assert.equal(calls, 1)
})

test('confirmed CSRF rejection clears uncertainty but does not restart deadline', async () => {
  const result = await withBoardRequestDeadline(async context => {
    context.markDispatched()
    context.markRejected()
    await new Promise(() => {})
  }, { timeoutMs: 10, write: true })
  assert.equal(result.kind, 'timeout')
  assert.equal(result.uncertain, false)
})

test('caller abort fences even a late body and already-aborted calls never dispatch', async () => {
  const controller = new AbortController()
  let resume, applied = false
  const pending = new Promise(resolve => { resume = resolve })
  const task = withBoardRequestDeadline(async context => {
    context.markDispatched()
    await pending
    context.assertActive()
    applied = true
    return { ok: true }
  }, { signal: controller.signal, write: true })
  await Promise.resolve()
  controller.abort()
  const result = await task
  assert.equal(result.kind, 'cancelled')
  assert.equal(result.uncertain, true)
  resume()
  await Promise.resolve()
  assert.equal(applied, false)
  const stopped = await withBoardRequestDeadline(() => { applied = true }, { signal: controller.signal })
  assert.equal(stopped.kind, 'cancelled')
  assert.equal(applied, false)
})

test('board request completes normally and uses distinct bounded save budget', async () => {
  const receipt = { ok: true, data: { saved: true } }
  assert.deepEqual(await withBoardRequestDeadline(context => {
    context.markDispatched()
    return receipt
  }, { write: true }), receipt)
  assert.equal(BOARD_REQUEST_TIMEOUT_MS, 15000)
  assert.equal(BOARD_SAVE_TIMEOUT_MS, 45000)
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(api, /signal: context\.signal/)
  assert.match(api, /payloadOf\(response, assertActive\)/)
  assert.match(api, /context\.markRejected\(\)/)
  assert.equal((api.match(/timeoutMs: BOARD_SAVE_TIMEOUT_MS/g) || []).length, 2)
  assert.match(api, /readOnly: true, signal/)
  assert.doesNotMatch(api, /return board\(path,/)
})

test('uncertain cancellation retains original proof and prevents alternate enrollment', () => {
  const board = read('src/components/BoardConnection.jsx')
  const page = read('src/pages/ClassBoardPage.jsx')
  const reset = board.slice(board.indexOf('async function reset()'), board.indexOf('return <section'))
  assert.match(reset, /setCancelPending\(true\); onRecoveryChange\(true\)/)
  assert.match(reset, /result\.ok && result\.data\?\.status === 'cancelled'/)
  assert.ok(reset.indexOf("result.data?.status === 'cancelled'") < reset.indexOf('setRequest(null)'))
  assert.match(board, /controller\.abort\(\)/)
  assert.match(board, /if \(uncertain && seconds > 0\)/)
  assert.match(board, /const existing = await onPaired\(approval\.room_id\)/)
  assert.match(page, /onRecoveryChange=\{setConnectionRecovery\}/)
  assert.match(page, /if \(connectionRecovery\) return/)
  assert.doesNotMatch(page, /loginClassBoard/)
})

test('reload recovery retains no device proof and cannot replace an unresolved claim', async () => {
  const { readBoardEnrollmentMarker, writeBoardEnrollmentMarker, clearBoardEnrollmentMarker, recoveryMayReset } = await import('../src/lib/boardEnrollmentRecovery.js')
  let raw = null
  const storage = { getItem: () => raw, setItem: (_, value) => { raw = value }, removeItem: () => { raw = null } }
  const request = { request_id: '11111111-1111-4111-8111-111111111111', expires_at: '2027-01-01T00:00:00Z', code: '012345', device_token: 'SECRET-PROOF' }
  const room = '22222222-2222-4222-8222-222222222222'
  assert.equal(writeBoardEnrollmentMarker(request, '', storage), true)
  assert.equal(raw.includes(request.device_token), false)
  assert.equal(Object.hasOwn(JSON.parse(raw), 'code'), false)
  assert.equal(recoveryMayReset(readBoardEnrollmentMarker(storage), { now: Date.parse(request.expires_at) - 1 }), false)
  assert.equal(writeBoardEnrollmentMarker(request, room, storage), true)
  const marker = readBoardEnrollmentMarker(storage)
  assert.equal(marker.phase, 'claim')
  assert.equal(marker.roomId, room)
  assert.equal(writeBoardEnrollmentMarker(request, '', storage), false)
  assert.equal(writeBoardEnrollmentMarker({ ...request, request_id: room }, room, storage), false)
  const now = Date.parse(request.expires_at)
  assert.equal(recoveryMayReset(marker, { now, roomDenied: true }), false)
  assert.equal(recoveryMayReset(marker, { now, coordinatorConfirmed: true }), false)
  assert.equal(recoveryMayReset(marker, { now, roomDenied: true, coordinatorConfirmed: true }), true)
  assert.equal(clearBoardEnrollmentMarker(room, storage), false)
  assert.equal(clearBoardEnrollmentMarker(request.request_id, storage), true)
  assert.equal(readBoardEnrollmentMarker(storage), null)
})

test('reload claim verifies expected room before exposing new enrollment', () => {
  const page = read('src/pages/ClassBoardPage.jsx')
  const board = read('src/components/BoardConnection.jsx')
  assert.match(page, /useState\(readBoardEnrollmentMarker\)/)
  assert.match(page, /if \(marker\?\.phase === 'claim'\) void refresh\(\{ expectedRoomId: marker.roomId \}\)/)
  const recovery = page.indexOf('if (!lobby && reloadRecovery)')
  const enrollment = page.indexOf('if (!lobby) return')
  const connect = page.indexOf('<BoardConnection')
  assert.ok(recovery >= 0 && recovery < enrollment && enrollment < connect,
    'Reload recovery must precede the unpaired board and its connection controls')
  assert.match(page, /roomDenied: denied, coordinatorConfirmed: true/)
  assert.match(board, /writeBoardEnrollmentMarker\(request, approval.room_id\)/)
  assert.match(board, /verifiedBoardEnrollmentStatus\(result.data, request\)/)
  assert.match(board, /Date.now\(\) - verifiedAt > 10000/)
})


test('class moderation preserves board checkpoints and recovery retains authorization fences', () => {
  const moderation = read('backend/operations/moderation_views.py')
  const recovery = read('backend/classroom_access/board_memory_recovery.py')
  const emergency = read('backend/operations/emergency_board_recovery.py')
  // Native lessons are finalized through Class Memory; board turns stay recoverable.
  assert.match(moderation, /preserved_board_sessions = active_sessions\.filter\(\s*current_stage__has_key="board_turn",\s*\)\.count\(\)/)
  assert.match(moderation, /for session in active_sessions\.exclude\(\s*current_stage__has_key="board_turn",\s*\)\.select_related\("started_by"\):\s*end_teaching_session\(session=session, user=session.started_by\)/)
  assert.match(moderation, /"preserved_board_sessions": preserved_board_sessions/)
  assert.ok(moderation.indexOf('Classroom.objects.select_for_update()') < moderation.indexOf('request.user.refresh_from_db'))
  assert.match(recovery, /if \(not classroom_accepts_changes\(shift.classroom\)/)
  assert.ok(emergency.indexOf('ClassLobbySession.objects.select_for_update()') < emergency.indexOf('Institution.objects.select_for_update()'))
  assert.ok(emergency.indexOf('request.user.refresh_from_db') < emergency.indexOf('end_teaching_session('))
  assert.match(emergency, /or ClassMemory.objects.filter\(session_id=session.pk\).exists\(\)/)
})
