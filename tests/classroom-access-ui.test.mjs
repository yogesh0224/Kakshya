import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('institution workspace exposes a focused classroom-setup tab', () => {
  const institution = read('src/pages/InstitutionPage.jsx')
  assert.match(institution, /id: 'classroom', text: 'Classroom setup'/)
  assert.match(institution, /InstitutionClassroomAccess/)
  assert.match(institution, /\['owner', 'coordinator'\]\.includes\(overview\.role\)/)
})

test('shared board and teacher QR approval have distinct routes and auth boundaries', () => {
  const app = read('src/App.jsx')
  assert.match(app, /path="\/classroom" element=\{<ClassBoardPage/)
  assert.match(app, /path="\/classroom\/activate" element=\{<RequireAuth><ClassShiftApprovalPage/)
  const ui = read('src/pages/ClassBoardPage.jsx')
  assert.match(ui, /loginClassBoard/)
  assert.match(ui, /requestShiftChallenge/)
  assert.match(ui, /QRCodeSVG/)
  assert.doesNotMatch(ui, /teaching-sessions\/.*start/)
  const approval = read('src/pages/ClassShiftApprovalPage.jsx')
  assert.match(approval, /teacher\?\.authSource !== 'django'/)
  assert.match(approval, /approveShiftChallenge/)
  assert.match(approval, /window\.history\.replaceState/)
})

test('QR payload stays on first-party browser and never goes to an external image service', () => {
  const ui = read('src/pages/ClassBoardPage.jsx')
  assert.match(ui, /window\.location\.origin/)
  assert.match(ui, /VITE_PUBLIC_SITE_URL/)
  assert.doesNotMatch(ui, /qrserver|quickchart|googleapis|api\.qr/)
  assert.match(read('index.html'), /name="referrer" content="no-referrer"/)
  const lock = JSON.parse(read('package-lock.json'))
  assert.equal(lock.packages['node_modules/qrcode.react'].version, '4.2.0')
})

test('class lobby API remains isolated from teacher and coordinator sessions', () => {
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(api, /\/api\/classroom-access\/csrf\//)
  assert.match(api, /credentials: 'include'/)
  assert.match(api, /cache: 'no-store'/)
  assert.match(api, /clearAuthenticatedSession\(\)/)
  assert.match(api, /requestKakshya/)
  assert.doesNotMatch(api, /localStorage\.setItem|sessionStorage\.setItem/)
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(coordinator, /issueClassCredential/)
  assert.match(coordinator, /issueDailyTeacherPin/)
  assert.match(coordinator, /createClassShift/)
  assert.match(coordinator, /createClassPeriod/)
  assert.match(coordinator, /private|privately/i)
})

test('unfinished teaching unlock remains visibly unavailable in the frontend', () => {
  const ui = read('src/pages/ClassBoardPage.jsx')
  assert.match(ui, /Teacher PIN unlock and lesson access are not enabled yet/)
  const approval = read('src/pages/ClassShiftApprovalPage.jsx')
  assert.match(approval, /It does not unlock your personal files/)
})

test('coordinator setup is compact, theme-aligned and navigable', () => {
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  const institution = read('src/pages/InstitutionPage.jsx')
  assert.match(coordinator, /Classroom setup/)
  assert.match(coordinator, /role="tablist" aria-label="Classroom settings"/)
  assert.match(coordinator, /role="tabpanel" id="classroom-timetable-panel"/)
  assert.match(coordinator, /role="tabpanel" id="classroom-access-panel"/)
  assert.match(coordinator, /aria-label="Select classroom"/)
  assert.match(coordinator, /const ready = availability === 'ready' && loadedKey === requestedKey/)
  assert.match(coordinator, /loadedKey === requestedKey/)
  assert.match(coordinator, /availability !== 'ready'/)
  assert.match(coordinator, /python scripts\/classroom_local_doctor\.py/)
  assert.match(coordinator, /Local testing guide/)
  assert.doesNotMatch(coordinator, /Local setup instructions/)
  assert.match(institution, /canCreate && activeTab === 'overview'/)
  assert.match(coordinator, /role="tablist" aria-label="Classroom settings"/)
  assert.match(coordinator, /KAKSHYA_CLASSROOM_ACCESS_ENABLED=1/)
  assert.match(coordinator, /KAKSHYA_CLASSROOM_LOBBY_ENABLED=1/)
  assert.match(coordinator, /bg-surface/)
  assert.match(coordinator, /border-line/)
  assert.doesNotMatch(coordinator, /One class\. Every teaching period\./)
  assert.doesNotMatch(coordinator, /Recommended next step/)
})

test('credential dialog has keyboard escape and focus restoration', () => {
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(coordinator, /dialogRef = useRef\(null\)/)
  assert.match(coordinator, /closeRef\.current\?\.focus\(\)/)
  assert.match(coordinator, /event\.key === 'Escape'/)
  assert.match(coordinator, /event\.key !== 'Tab'/)
  assert.match(coordinator, /previous\?\.isConnected/)
})

test('shared board prioritizes the next remaining lesson and keeps teaching locked', () => {
  const board = read('src/pages/ClassBoardPage.jsx')
  assert.match(board, /shift\.remaining_periods\.map\(\(period, index\)/)
  assert.match(board, /First remaining period/)
  assert.match(board, /Teacher PIN unlock and lesson access are not enabled yet/)
})

test('classroom QR dialog supports keyboard close and focus management', () => {
  const board = read('src/pages/ClassBoardPage.jsx')
  assert.match(board, /qrDialogRef = useRef\(null\)/)
  assert.match(board, /qrCloseRef\.current\?\.focus\(\)/)
  assert.match(board, /event\.key === 'Escape'/)
  assert.match(board, /event\.key !== 'Tab'/)
  assert.match(board, /previous\?\.isConnected/)
  assert.match(board, /aria-describedby="shift-qr-instructions"/)
})
