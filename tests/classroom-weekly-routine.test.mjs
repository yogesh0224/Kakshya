import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { shiftQrAvailability } from '../src/lib/classroomShiftWindow.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('auto-prepared recurring shifts show QR at five minutes, not earlier', () => {
  const start = Date.parse('2026-11-11T08:00:00+05:45')
  const shift = {
    status: 'planned', auto_prepare: true,
    opens_at: '2026-11-11T08:00:00+05:45',
    closes_at: '2026-11-11T09:00:00+05:45',
  }
  assert.equal(shiftQrAvailability(shift, start - 6 * 60 * 1000), 'early')
  assert.equal(shiftQrAvailability(shift, start - 5 * 60 * 1000), 'ready')
  assert.equal(shiftQrAvailability(shift, start), 'ready')
  assert.equal(shiftQrAvailability(shift, start + 60 * 60 * 1000), 'ended')
  assert.equal(shiftQrAvailability({ ...shift, status: 'cancelled' }, start), 'unavailable')
})

test('manual one-off shifts retain their 15-minute activation window', () => {
  const start = Date.parse('2026-11-11T08:00:00+05:45')
  const shift = {
    status: 'planned', auto_prepare: false,
    opens_at: '2026-11-11T08:00:00+05:45',
    closes_at: '2026-11-11T09:00:00+05:45',
  }
  assert.equal(shiftQrAvailability(shift, start - 16 * 60 * 1000), 'early')
  assert.equal(shiftQrAvailability(shift, start - 15 * 60 * 1000), 'ready')
})

test('coordinator owns recurring rules and board session only reads date-scoped shifts', () => {
  const urls = read('backend/classroom_access/urls.py')
  const views = read('backend/classroom_access/weekly_views.py')
  const materializer = read('backend/classroom_access/weekly_routines.py')
  const board = read('backend/classroom_access/room_services.py')
  const launch = read('backend/classroom_access/room_launch.py')
  assert.match(urls, /WeeklyRoutineListCreateView/)
  assert.match(urls, /WeeklyRoutineSkipView/)
  assert.match(views, /class WeeklyRoutineListCreateView\(CoordinatorAccessView\)/)
  assert.match(views, /class WeeklyRoutineSkipView\(CoordinatorAccessView\)/)
  assert.match(materializer, /classroom__organization=institution/)
  assert.match(materializer, /room=room/)
  assert.match(materializer, /WeeklyRoutineSkip\.objects\.filter/)
  assert.match(materializer, /Classroom\.objects\.select_for_update/)
  assert.match(board, /ensure_weekly_day\(room=session\.room, now=now\)/)
  assert.match(board, /"auto_prepare": bool/)
  assert.match(launch, /return routine_auto_ready\(shift=shift, room_session=room_session, now=now\)/)
  assert.match(launch, /if item\.get\("auto_prepare"\)/)
})

test('single timetable editor preserves weekly room teacher and board settings', () => {
  const workspace = read('src/components/TimetableWorkspace.jsx')
  const editor = read('src/components/TimetableEditor.jsx')
  const model = read('src/lib/timetableModel.js')
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(coordinator, /<TimetableWorkspace/)
  assert.doesNotMatch(coordinator, /<WeeklyRoutinePanel/)
  assert.match(workspace, /scheduleForDate/)
  assert.match(workspace, /<TimetableEditor/)
  assert.match(workspace, /<TimetableLessonDrawer/)
  assert.match(editor, /aria-label="Weekdays"/)
  assert.match(editor, /noValidate onSubmit=\{submit\}/)
  assert.match(editor, /role="tabpanel"/)
  assert.match(editor, /Classes on this day/)
  assert.match(editor, /Copy to other days/)
  assert.match(editor, /Add lesson/)
  assert.match(editor, /Prepare board QR automatically/)
  assert.match(editor, /Save timetable/)
  assert.match(model, /SCHOOL_DAYS = \[6, 0, 1, 2, 3, 4\]/)
  assert.match(model, /timetablePayload/)
  assert.match(api, /export const createWeeklyRoutine/)
  assert.match(api, /export const updateWeeklyRoutine/)
  assert.match(api, /export const skipWeeklyRoutineDate/)
})
test('recurring teacher identity and Class Memory remain separately protected', () => {
  const routines = read('backend/classroom_access/weekly_routines.py')
  const approval = read('backend/classroom_access/lobby_services.py')
  const teaching = read('backend/classroom_access/teaching_services.py')
  assert.match(routines, /teacher_id.*eligible_teacher\(rule\.teacher/)
  assert.match(approval, /This opening is assigned to another teacher/)
  assert.match(teaching, /This teaching slot is assigned to another teacher/)
  assert.match(teaching, /teacher\.pk != shift\.weekly_routine\.teacher_id/)
  assert.doesNotMatch(routines, /TeacherDailyPin\.objects\.create|TeachingSession\.objects\.create|approve_room_day\(/)
})

test('automatic board QR stays locked when no eligible teacher remains', () => {
  const schedule = read('backend/classroom_access/weekly_routines.py')
  const launch = read('backend/classroom_access/room_launch.py')
  assert.match(schedule, /from \.teaching_services import roster_for_shift/)
  assert.match(schedule, /if not roster_for_shift\(shift\):/)
  assert.match(launch, /return routine_auto_ready\(shift=shift, room_session=room_session, now=now\)/)
})

test('coordinator Today reports missing recurring slots with direct timetable repair', () => {
  const schedule = read('backend/classroom_access/weekly_routines.py')
  const launch = read('backend/classroom_access/room_launch.py')
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(schedule, /def missing_weekly_occurrences/)
  assert.match(schedule, /WeeklyRoutineSkip\.objects\.filter/)
  assert.match(schedule, /Timetable conflict/)
  assert.match(launch, /skipped\.extend\(missing_weekly_occurrences/)
  assert.match(coordinator, /key=\{item\.shift_id \|\| item\.routine_id\}/)
  assert.match(coordinator, /if \(item\.routine_id\) selectWorkspaceSection\('schedule'\)/)
  assert.match(coordinator, /dayPlan\.skipped\.map/)
})


test('weekly shift model distinguishes period templates from historical sessions', () => {
  const schedule = read('backend/classroom_access/weekly_routines.py')
  const models = read('backend/classroom_access/models.py')
  const approval = read('backend/classroom_access/lobby_services.py')
  const teaching = read('backend/classroom_access/teaching_services.py')
  assert.match(models, /class WeeklyRoutinePeriod\(models\.Model\)/)
  assert.match(schedule, /TeachingPeriod\.objects\.bulk_create/)
  assert.match(schedule, /def first_teaching_start\(shift\)/)
  assert.match(schedule, /Every enabled shift day needs a teaching period/)
  assert.match(approval, /first scheduled teacher must approve the opening/i)
  assert.match(teaching, /not scheduled for the current period/)
  assert.match(schedule, /dated TeachingPeriod records have no FK to templates/i)
})


test('weekday copy replaces a daily-mode switch and date overrides keep their server gate', () => {
  const editor = read('src/components/TimetableEditor.jsx')
  const workspace = read('src/components/TimetableWorkspace.jsx')
  const model = read('src/lib/timetableModel.js')
  const api = read('src/lib/classroomAccessApi.js')
  const backend = read('backend/classroom_access/weekly_routines.py')
  assert.match(editor, /copyLessonsBetweenDays/)
  assert.match(editor, /Replace the lessons on the selected days/)
  assert.doesNotMatch(editor, /Daily · same schedule|Weekly · different by weekday/)
  assert.match(model, /const grouped = new Map/)
  assert.match(workspace, /row\.dateChangesAvailable/)
  assert.match(workspace, /saveWeeklyDateChange/)
  assert.match(api, /export const saveWeeklyDateChange/)
  assert.match(api, /export const removeWeeklyDateChange/)
  assert.match(backend, /def save_weekly_day_override/)
  assert.match(backend, /One-day changes must be saved before the new shift starts/)
})
test('timetable editor keeps frequent actions visible and advanced options secondary', () => {
  const editor = read('src/components/TimetableEditor.jsx')
  const workspace = read('src/components/TimetableWorkspace.jsx')
  assert.match(editor, /role="dialog" aria-modal="true"/)
  assert.match(editor, /More settings/)
  assert.match(editor, /Copy to other days/)
  assert.match(editor, /Save timetable/)
  assert.match(workspace, /grid grid-cols-7/)
  assert.match(workspace, /aria-label="Timetable dates"/)
  assert.match(workspace, /shortDate\(date/)
  assert.doesNotMatch(workspace, /Daily & weekly timetable|Extra shifts & cancellations/)
})
test('date actions stay inside timetable and keep extra classes distinct', () => {
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  const workspace = read('src/components/TimetableWorkspace.jsx')
  const helper = read('src/lib/classroomDaySchedule.js')
  assert.match(coordinator, /<TimetableWorkspace/)
  assert.match(workspace, /scheduleForDate\(/)
  assert.match(workspace, /Change this day/)
  assert.match(workspace, /Add extra class/)
  assert.match(workspace, /saveWeeklyDateChange/)
  assert.match(workspace, /updateClassShift/)
  assert.match(workspace, /cancelClassShift/)
  assert.match(workspace, /row\.kind === 'recurring'/)
  assert.match(helper, /weekly_routine_id/)
  assert.match(helper, /!item\.weekly_routine_id/)
  assert.doesNotMatch(coordinator, /Extra shifts & cancellations/)
})
test('future skips are reversible in the date view without requiring a new schema', () => {
  const workspace = read('src/components/TimetableWorkspace.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  const backend = read('backend/classroom_access/weekly_routines.py')
  assert.match(workspace, /restoreDay\(row\)/)
  assert.match(workspace, /restoreWeeklyRoutineDate\(orgId, row\.ruleId, date\)/)
  assert.match(workspace, /await reloadAll\(\)/)
  assert.match(api, /export const restoreWeeklyRoutineDate/)
  assert.match(api, /method: 'DELETE', csrf: true, body: \{ local_date: localDate \}/)
  assert.match(backend, /def restore_weekly_date\(/)
  assert.match(backend, /weekly_routine_date_restored/)
  assert.match(backend, /A lesson already has teaching history and cannot be restored/)
})
test('subject teacher and time are visible in the timetable without opening an expander', () => {
  const workspace = read('src/components/TimetableWorkspace.jsx')
  const helper = read('src/lib/classroomDaySchedule.js')
  assert.match(workspace, /sortedLessons\.map/)
  assert.match(workspace, /lesson\.subject/)
  assert.match(workspace, /lesson\.teacher/)
  assert.match(workspace, /lesson\.start/)
  assert.match(workspace, /lesson\.end/)
  assert.match(workspace, /Break/)
  assert.match(helper, /actual\?\.periods/)
  assert.match(helper, /const lessonPeriods = committedPeriods \|\| recurringPeriods/)
})
