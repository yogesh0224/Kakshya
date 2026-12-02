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


test('legacy shift mutation decisions use class-first locks and the post-lock clock', () => {
  const source = read('backend/classroom_access/services.py')
  const create = source.slice(source.indexOf('def create_shift('), source.indexOf('def update_shift('))
  const update = source.slice(source.indexOf('def update_shift('), source.indexOf('def cancel_shift('))
  const cancel = source.slice(source.indexOf('def cancel_shift('), source.indexOf('def create_period('))
  const period = source.slice(source.indexOf('def create_period('), source.indexOf('def borrow_next_period_minutes('))
  const classLock = create.indexOf('Classroom.objects.select_for_update()')
  assert.ok(classLock >= 0 && create.indexOf('_lock_shift_authority(coordinator=coordinator, classroom=classroom)', classLock) > classLock)
  const authority = source.slice(source.indexOf('def _lock_shift_authority('), source.indexOf('def create_shift('))
  assert.ok(authority.indexOf('Institution.objects.select_for_update()') >= 0 &&
    authority.indexOf('Institution.objects.select_for_update()') < authority.indexOf('require_class_coordinator(coordinator, classroom)'))
  for (const mutation of [update, cancel]) {
    const klass = mutation.indexOf('Classroom.objects.select_for_update()')
    const shift = mutation.indexOf('ClassShift.objects.select_for_update()')
    const clock = mutation.indexOf('now = now or timezone.now()')
    const authority = mutation.indexOf('_lock_shift_authority(')
    assert.ok(klass >= 0 && klass < shift && shift < authority && authority < clock && clock < mutation.indexOf('now >= shift.opens_at'))
  }
  assert.ok(period.indexOf('Classroom.objects.select_for_update()') >= 0 &&
    period.indexOf('Classroom.objects.select_for_update()') < period.indexOf('ClassShift.objects.select_for_update()'))
})


test('one-off creation checks overlapping absolute windows and period writes refresh authority', () => {
  const source = read('backend/classroom_access/services.py')
  const create = source.slice(source.indexOf('def create_shift('), source.indexOf('def update_shift('))
  assert.match(create, /ClassShift.objects.filter\(\s*classroom=classroom,\s*\).exclude\(status=ClassShift.Status.CANCELLED\).filter\(\s*opens_at__lt=closes_at, closes_at__gt=opens_at,/)
  const period = source.slice(source.indexOf('def create_period('), source.indexOf('def borrow_next_period_minutes('))
  assert.ok(period.indexOf('_lock_shift_authority(') < period.indexOf('teacher.refresh_from_db('))
  assert.ok(period.indexOf('teacher.refresh_from_db(') < period.indexOf('eligible_teacher('))
})
