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
  assert.match(panel, /Add weekly period/)
  assert.match(panel, /availableRooms/)
  assert.match(panel, /eligibleTeachers/)
  assert.match(panel, /Select a room/)
  assert.match(panel, /Repeat on/)
  assert.match(panel, /Open board QR automatically 5 minutes early/)
  assert.match(panel, /Skip date/)
  assert.match(panel, /effective_until/)
  assert.match(api, /export const createWeeklyRoutine/)
  assert.match(api, /export const updateWeeklyRoutine/)
  assert.match(api, /export const skipWeeklyRoutineDate/)
  assert.match(coordinator, /<WeeklyRoutinePanel/)
  assert.match(coordinator, /Single-day changes/)
  assert.match(coordinator, /item\.auto_prepare/)
  assert.match(coordinator, /Automatic · 5 min early/)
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
