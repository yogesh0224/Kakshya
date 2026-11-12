import test from 'node:test'
import assert from 'node:assert/strict'
import { scheduleForDate } from '../src/lib/classroomDaySchedule.js'

const routines = [{
  id: 'r1', class_id: 'c1', label: 'Morning shift', room_name: '204',
  enabled: true, effective_from: '2026-11-01', effective_until: null,
  weekdays: [0, 1, 2, 3, 4], start_time: '08:00', end_time: '12:00',
  periods: [
    { weekdays: [0], start_time: '08:00', end_time: '08:45', subject: 'Maths' },
    { weekdays: [1], start_time: '09:00', end_time: '09:45', subject: 'Science' },
  ],
  date_overrides: [], skipped_dates: [], date_changes_available: false,
}]

test('weekly rules appear for future dates without materialized shifts', () => {
  const monday = scheduleForDate({
    date: '2026-11-16', classroomId: 'c1', routines,
  })
  const nextMonday = scheduleForDate({
    date: '2026-11-23', classroomId: 'c1', routines,
  })
  assert.equal(monday.length, 1)
  assert.equal(monday[0].kind, 'recurring')
  assert.equal(monday[0].periodCount, 1)
  assert.equal(nextMonday[0].label, monday[0].label)
  assert.equal(scheduleForDate({
    date: '2026-11-15', classroomId: 'c1', routines,
  }).length, 0)
})

test('a one-date override changes only its occurrence; skipped dates remain visible', () => {
  const enhanced = [{
    ...routines[0], date_changes_available: true,
    date_overrides: [{
      local_date: '2026-11-16', label: 'Special Monday',
      start_time: '10:00', end_time: '11:00',
      periods: [{ teacher_id: 't1', subject: 'Computer' }],
    }],
    skipped_dates: [{ local_date: '2026-11-17', reason: 'Holiday' }],
  }]
  const altered = scheduleForDate({
    date: '2026-11-16', classroomId: 'c1', routines: enhanced,
  })[0]
  assert.equal(altered.label, 'Special Monday')
  assert.equal(altered.start, '10:00')
  assert.equal(altered.changed, true)
  assert.equal(altered.dateChangesAvailable, true)
  assert.equal(scheduleForDate({
    date: '2026-11-23', classroomId: 'c1', routines: enhanced,
  })[0].label, 'Morning shift')
  assert.equal(scheduleForDate({
    date: '2026-11-17', classroomId: 'c1', routines: enhanced,
  })[0].status, 'cancelled')
})

test('dated recurring occurrences do not appear twice, even after materialization', () => {
  const result = scheduleForDate({
    date: '2026-11-16', classroomId: 'c1', routines,
    shifts: [
      { id: 'dated', weekly_routine_id: 'r1', local_date: '2026-11-16', status: 'active' },
      { id: 'extra', weekly_routine_id: null, local_date: '2026-11-16',
        label: 'Special seminar', opens_at: '2026-11-16T14:00:00+05:45',
        closes_at: '2026-11-16T15:00:00+05:45', periods: [], status: 'planned' },
    ],
  })
  assert.equal(result.length, 2)
  assert.equal(result[0].kind, 'recurring')
  assert.equal(result[0].status, 'active')
  assert.equal(result[1].kind, 'one-time')
  assert.equal(result[1].start, '14:00')
})

test('only the selected class and effective date are included', () => {
  assert.equal(scheduleForDate({
    date: '2026-11-16', classroomId: 'c2', routines,
  }).length, 0)
  assert.equal(scheduleForDate({
    date: '2026-10-05', classroomId: 'c1', routines,
  }).length, 0)
  assert.deepEqual(scheduleForDate({
    date: '', classroomId: 'c1', routines,
  }), [])
})


test('skipped weekday shows its reason and can return to the normal weekly schedule', () => {
  const skipped = [{ ...routines[0], skipped_dates: [{
    local_date: '2026-11-16', reason: 'Public holiday',
  }] }]
  const row = scheduleForDate({
    date: '2026-11-16', classroomId: 'c1', routines: skipped,
  })[0]
  assert.equal(row.status, 'cancelled')
  assert.equal(row.skipped, true)
  assert.equal(row.skipReason, 'Public holiday')
  const restored = [{ ...skipped[0], skipped_dates: [] }]
  const normal = scheduleForDate({
    date: '2026-11-16', classroomId: 'c1', routines: restored,
  })[0]
  assert.equal(normal.status, 'planned')
  assert.equal(normal.skipped, false)
  assert.equal(normal.label, 'Morning shift')
})
