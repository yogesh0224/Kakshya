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

test('weekly editor supports teacher, room, weekdays, opt-in, skip, and one-off fallback', () => {
  const panel = read('src/components/WeeklyRoutinePanel.jsx')
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(panel, /Weekly timetable/)
  assert.match(panel, /Add weekly shift/)
  assert.match(panel, /Add teaching period/)
  assert.match(panel, /Teaching periods inside this shift/)
  assert.match(panel, /draft\.periods\.map/)
  assert.match(panel, /availableRooms/)
  assert.match(panel, /eligibleTeachers/)
  assert.match(panel, /Select a room/)
  assert.match(panel, /Repeat on/)
  assert.match(panel, /Sun–Fri school week/)
  assert.match(panel, /Mon–Fri/)
  assert.match(panel, /Every day/)
  assert.match(panel, /Weekends/)
  assert.match(panel, /aria-pressed=\{matchesDays\(draft\.weekdays, preset\.days\)\}/)
  assert.match(panel, /All institution classes/)
  assert.match(panel, /aria-label="Institution weekly timetable"/)
  assert.match(panel, /Open board QR automatically 5 minutes before the first teaching period/)
  assert.match(panel, /Skip date/)
  assert.match(panel, /effective_until/)
  assert.match(api, /export const createWeeklyRoutine/)
  assert.match(api, /export const updateWeeklyRoutine/)
  assert.match(api, /export const skipWeeklyRoutineDate/)
  assert.match(coordinator, /<WeeklyRoutinePanel/)
  assert.match(coordinator, /Schedule for a date/)
  assert.match(coordinator, /item\.auto_prepare/)
  assert.match(coordinator, /Automatic at ' \+ nepalTime\(item\.auto_ready_at\)/)
  assert.match(coordinator, /!item\.auto_prepare/)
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


test('coordinator can choose daily vs weekday patterns and change a single date', () => {
  const panel = read('src/components/WeeklyRoutinePanel.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  const backend = read('backend/classroom_access/weekly_routines.py')
  const urls = read('backend/classroom_access/urls.py')
  assert.match(panel, /Daily · same schedule/)
  assert.match(panel, /Weekly · different by weekday/)
  assert.match(panel, /aria-label="Edit weekday timetable"/)
  assert.match(panel, /Copy to this day/)
  assert.match(panel, /startDateChange\(rule, dateAction\.date\)/)
  assert.match(panel, /Save one-day change/)
  assert.match(panel, /Restore weekly/)
  assert.match(panel, /Weekly overview/)
  assert.match(api, /export const saveWeeklyDateChange/)
  assert.match(api, /export const removeWeeklyDateChange/)
  assert.match(urls, /WeeklyRoutineDateOverrideView/)
  assert.match(backend, /def save_weekly_day_override/)
  assert.match(backend, /def remove_weekly_day_override/)
  assert.match(backend, /One-day changes must be saved before the new shift starts/)
})


test('timetable polish reduces redundant calls to action and keeps essential controls visible', () => {
  const ui = read('src/components/WeeklyRoutinePanel.jsx')
  assert.match(ui, /Dates & optional settings/)
  assert.match(ui, /inline-flex max-w-full flex-wrap gap-1/)
  assert.match(ui, /sticky bottom-0 z-10/)
  assert.match(ui, /Save timetable/)
  assert.match(ui, /asClock\(asMinutes\(start\) \+ Math\.min\(45, remaining\)\)/)
  assert.match(ui, /Add a teaching period for /)
  assert.match(ui, /role="alert"/)
  assert.doesNotMatch(ui, /Create first recurring shift/)
  assert.doesNotMatch(ui, /aria-label="Timetable setup overview"/)
})


test('date-specific schedule shows recurring plans and one-time additions without dual-purpose actions', () => {
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  const routinePanel = read('src/components/WeeklyRoutinePanel.jsx')
  const daySchedule = read('src/lib/classroomDaySchedule.js')
  assert.match(coordinator, /scheduleForDate\(/)
  assert.match(coordinator, /Schedule for a date/)
  assert.match(coordinator, /Classes scheduled for selected date/)
  assert.match(coordinator, /Repeats weekly/)
  assert.match(coordinator, /This date only/)
  assert.match(coordinator, /Change lessons/)
  assert.match(coordinator, /Skip this date/)
  assert.match(coordinator, /Edit hours/)
  assert.match(coordinator, /Add a one-time class/)
  assert.match(coordinator, /requestDateAction\(row\.ruleId, 'change'\)/)
  assert.match(coordinator, /requestDateAction\(row\.ruleId, 'skip'\)/)
  assert.match(coordinator, /row\.kind === 'one-time' && canEditRow\(row\)/)
  assert.match(routinePanel, /startDateChange\(rule, dateAction\.date\)/)
  assert.match(routinePanel, /setSkipDate\(dateAction\.date\)/)
  assert.match(daySchedule, /weekly_routine_id/)
  assert.match(daySchedule, /!item\.weekly_routine_id/)
  assert.doesNotMatch(coordinator, /Extra shifts & cancellations/)
})


test('future skipped lessons can be restored using the existing skip endpoint and no new schema', () => {
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  const panel = read('src/components/WeeklyRoutinePanel.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  const schedule = read('backend/classroom_access/weekly_routines.py')
  const view = read('backend/classroom_access/weekly_views.py')
  assert.match(coordinator, /Restore class/)
  assert.match(coordinator, /restoreSkippedDate\(row\)/)
  assert.match(coordinator, /restoreWeeklyRoutineDate\(orgId, row\.ruleId, date\)/)
  assert.match(coordinator, /setWeeklyRefreshToken\(\(value\) => value \+ 1\)/)
  assert.match(panel, /refreshToken/)
  assert.match(panel, /\[orgId, refreshToken\]/)
  assert.match(panel, /You can restore the class before its scheduled start/)
  assert.match(api, /export const restoreWeeklyRoutineDate/)
  assert.match(api, /method: 'DELETE', csrf: true, body: \{ local_date: localDate \}/)
  assert.match(view, /def delete\(self, request, org_id, routine_id\):/)
  assert.match(schedule, /def restore_weekly_date\(/)
  assert.match(schedule, /weekly_routine_date_restored/)
  assert.match(schedule, /A lesson already has teaching history and cannot be restored/)
})


test('date schedule offers a concise expandable lesson list with names and times', () => {
  const coordinator = read('src/components/InstitutionClassroomAccess.jsx')
  const helper = read('src/lib/classroomDaySchedule.js')
  assert.match(coordinator, /View lessons \(\{row\.lessonPeriods\.length\}\)/)
  assert.match(coordinator, /aria-label=\{'Lesson plan for '/)
  assert.match(coordinator, /period\.subject/)
  assert.match(coordinator, /period\.teacher/)
  assert.match(coordinator, /period\.start/)
  assert.match(coordinator, /period\.end/)
  assert.match(helper, /actual\?\.periods/)
  assert.match(helper, /const lessonPeriods = committedPeriods \|\| recurringPeriods/)
  assert.match(helper, /teachers = \[\]/)
  assert.match(helper, /teacher_name/)
})
