import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')

test('board client renews the room-only cookie using CSRF and never exposes the token', () => {
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(api, /export const renewRoomBoardSession/)
  assert.match(api, /classroom-access\/rooms\/renew\//)
  assert.match(api, /method: 'POST', body: \{\}/)
  assert.match(api, /if \(method !== 'GET'\) headers\['X-CSRFToken'\] = await csrf\(\)/)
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
  assert.match(services, /min\(now \+ ROOM_SESSION_AGE, absolute_deadline\)/)
  assert.match(views, /class RoomSessionRenewView\(RoomBoardMixin\):/)
  assert.match(views, /renew_room_session\(token=token\)/)
  assert.match(views, /_set_room_cookie\(response, token, max_age=age\)/)
  assert.match(views, /_clear_room_cookie\(response\)/)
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
