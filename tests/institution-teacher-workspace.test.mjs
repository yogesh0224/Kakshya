import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('assigned teachers see the real institution name without losing personal navigation', () => {
  const shell = read('src/components/WorkspaceShell.jsx')
  const page = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  const api = read('src/lib/institutionApi.js')
  const app = read('src/App.jsx')
  assert.match(shell, /institutionNavigation\.teachers\.map/)
  assert.match(shell, /label: org\.name/)
  assert.match(shell, /org\.is_assigned_teacher/)
  assert.match(shell, /institution-workspace\//)
  assert.match(shell, /WORKSPACE_TERMS\.home/)
  assert.match(shell, /WORKSPACE_TERMS\.myLibrary/)
  assert.match(page, /data\?\.display_name/)
  for (const label of ['Home', 'My classes', 'Library', 'Settings']) {
    assert.ok(page.includes(label), label)
  }
  assert.match(api, /getInstitutionTeacherWorkspace/)
  assert.match(app, /path="\/institution-workspace\/:orgId"/)
})

test('teacher directory never gives an ordinary teacher admin overview access', () => {
  const backend = read('backend/classrooms/institution_views.py')
  const urls = read('backend/classrooms/urls.py')
  const page = read('src/pages/InstitutionPage.jsx')
  assert.match(backend, /assigned_teacher=Exists\(assigned\)/)
  assert.match(backend, /role=InstitutionMembership\.Role\.TEACHER, assigned_teacher=True/)
  assert.match(backend, /class InstitutionTeacherWorkspaceView\(APIView\)/)
  assert.match(backend, /permission_classes = \[IsAuthenticated\]/)
  assert.match(backend, /memberships__user=request\.user/)
  assert.match(backend, /memberships__status=ClassMembership\.Status\.ACTIVE/)
  assert.match(backend, /is_assigned_teacher.*m\.assigned_teacher/)
  assert.match(backend, /pin_delivery_available": False/)
  assert.match(urls, /InstitutionTeacherWorkspaceView\.as_view/)
  assert.match(page, /\['owner', 'coordinator', 'manager'\]/)
})

test('institution QR scanner accepts only the current site classroom approval challenge', () => {
  const page = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  assert.match(page, /url\.origin === window\.location\.origin/)
  assert.match(page, /url\.pathname === '\/classroom\/activate'/)
  assert.match(page, /new window\.BarcodeDetector/)
  assert.match(page, /getUserMedia/)
  assert.match(page, /getTracks\(\)\.forEach\(\(track\) => track\.stop\(\)\)/)
  assert.match(page, /Use your phone camera/)
  assert.match(page, /Scan board QR/)
})

test('shared board and teacher institution workspace do not upload teaching materials', () => {
  const board = read('src/pages/ClassBoardPage.jsx')
  const page = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  const api = read('backend/classrooms/institution_views.py')
  assert.doesNotMatch(board, /<input[^>]*type="file"|uploadResource|createResourceAsset/)
  assert.doesNotMatch(page, /<input[^>]*type="file"|uploadResource|createResourceAsset/)
  assert.match(api, /"uploads_on_classroom_board": False/)
  assert.match(page, /Shared room boards are view-only and cannot upload or edit files/)
  assert.match(page, /to="\/library"/)
})

test('single timetable replaces legacy morning-afternoon shift configuration', () => {
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  const workspace = read('src/components/TimetableWorkspace.jsx')
  assert.match(coordinator, /<TimetableWorkspace/)
  assert.match(coordinator, /coordinatorMode === 'today'/)
  assert.match(coordinator, /classToolsOpen && <section aria-label="Single class actions"/)
  assert.match(workspace, /<TimetableEditor/)
  assert.match(workspace, /<TimetableDatePage/)
  assert.doesNotMatch(coordinator, /'Teaching day', start: '08:00', end: '17:00'/)
})

test('institution navigation is distinctly grouped without changing personal workspace', () => {
  const shell = read('src/components/WorkspaceShell.jsx')
  const page = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  assert.match(shell, /institutionWorkspace: true/)
  assert.match(shell, /Teaching at/)
  assert.ok(shell.indexOf("label: 'Settings'") < shell.indexOf('...institutionNavigation.teachers'))
  assert.match(shell, /label: org\.name/)
  assert.match(page, /data\?\.display_name/)
  assert.match(page, /Get my PIN/)
  assert.match(page, /Hide PIN/)
  assert.match(page, /issueMyInstitutionPin/)
  assert.doesNotMatch(page, /Issued for today/)
  assert.match(page, /Your personal Library and teacher-private files stay locked\./)
  assert.match(page, /Preparation library/)
})
