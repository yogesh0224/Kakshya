import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('coordinator can edit only future planned one-time teaching windows', () => {
  const ui = read('src/components/TimetableWorkspace.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(ui, /updateClassShift\(orgId, classroom\.id, extraDraft\.id/)
  assert.match(ui, /const isEditable = \(row, localDate\) => !row\.ruleUnavailable && row\.status === 'planned'/)
  assert.match(ui, /Date\.parse\(nepalIso\(localDate, row\.start\)\) > Date\.now\(\)/)
  assert.match(ui, /revision: extraDraft\.revision/)
  assert.match(api, /method: 'PATCH', csrf: true/)
  assert.match(api, /export function nepalClock24\(value\)/)
})

test('QR and manual code both require personal teacher approval', () => {
  const board = read('src/pages/ClassBoardPage.jsx')
  const teacher = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  const approval = read('src/pages/ClassShiftApprovalPage.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(board, /challenge\.manual_code/)
  assert.match(board, /remaining > 0 && challenge\.manual_code/)
  assert.match(board, /shift\.revision !== old\.shiftRevision/)
  assert.match(board, /const current = selectBoardView\(lobby\?\.shifts, Date\.now\(\), selectedShiftId\)/)
  assert.match(board, /if \(!\['opening', 'transfer'\]\.includes\(current\.mode\) \|\| current\.shift\?\.id !== shift\.id\) return/)
  assert.match(board, /shiftRevision: current\.shift\.revision/)
  assert.match(board, /result\.data\.board_transfer !== \(current\.mode === 'transfer'\)/)
  assert.match(board, /!verifiedOpeningChallenge\(result\.data\)/)
  assert.doesNotMatch(board, /shiftRevision: shift\.revision/)
  assert.match(teacher, /resolveManualShiftCode\(manualCode\)/)
  assert.match(teacher, /navigate\('\/classroom\/activate\?challenge='/)
  assert.match(approval, /approveShiftChallenge\(challenge, authRevision.current\)/)
  assert.match(api, /\/api\/classroom-access\/activation\/manual-code\//)
  assert.doesNotMatch(teacher, /localStorage\.setItem\(.*manualCode/)
})

test('backend manual code cannot open teaching or private resources', () => {
  const service = read('backend/classroom_access/lobby_services.py')
  const views = read('backend/classroom_access/lobby_views.py')
  const room = read('backend/classroom_access/room_views.py')
  assert.match(service, /MANUAL_CODE_SIZE = 12/)
  assert.match(service, /cache\.add\(_manual_cache_key\(compact\)/)
  assert.match(service, /preview_shift_activation\(challenge_token=challenge, teacher=teacher\)/)
  assert.match(views, /class TeacherManualCodeResolveView\(TeacherActivationAPIView\)/)
  assert.match(views, /"teacher-manual-open:" \+ str\(request\.user\.pk\)/)
  assert.match(room, /"manual_code": issue_manual_activation_code\(raw\)/)
  assert.match(views, /"manual_code": issue_manual_activation_code\(raw\)/)
})
