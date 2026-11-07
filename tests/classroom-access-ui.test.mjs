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
