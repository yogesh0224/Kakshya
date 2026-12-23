import test from 'node:test'
import assert from 'node:assert/strict'
import { scheduleForDate, lessonStatusLabel } from '../src/lib/classroomDaySchedule.js'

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


test('future weekdays show each day’s actual subject teacher and time', () => {
  const planned = [{ ...routines[0], periods: [
    { weekdays: [0], teacher_id: 't1', teacher_name: 'Original teacher',
      subject: 'Mathematics', start_time: '08:00', end_time: '08:45' },
    { weekdays: [0], teacher_id: 't2', teacher_name: 'Second teacher',
      subject: 'English', start_time: '09:00', end_time: '09:45' },
    { weekdays: [1], teacher_id: 't2', teacher_name: 'Second teacher',
      subject: 'Science', start_time: '10:00', end_time: '10:45' },
  ] }]
  const monday = scheduleForDate({
    date: '2026-11-16', classroomId: 'c1', routines: planned,
    teachers: [{ id: 't1', name: 'Ms. Sharma' }],
  })[0]
  assert.equal(monday.periodCount, 2)
  assert.deepEqual(monday.lessonPeriods.map((item) => [
    item.start, item.end, item.subject, item.teacher,
  ]), [
    ['08:00', '08:45', 'Mathematics', 'Ms. Sharma'],
    ['09:00', '09:45', 'English', 'Second teacher'],
  ])
  const tuesday = scheduleForDate({
    date: '2026-11-17', classroomId: 'c1', routines: planned,
  })[0]
  assert.deepEqual(tuesday.lessonPeriods.map((item) => item.subject), ['Science'])
})

test('single-date replacements can resolve substitute teachers from the current roster', () => {
  const exception = [{
    ...routines[0],
    date_overrides: [{
      local_date: '2026-11-16', label: 'Special Monday',
      start_time: '10:00', end_time: '11:00',
      periods: [
        { teacher_id: 'substitute', subject: 'Science',
          start_time: '10:00', end_time: '11:00' },
      ],
    }],
  }]
  const changed = scheduleForDate({
    date: '2026-11-16', classroomId: 'c1', routines: exception,
    teachers: [{ id: 'substitute', name: 'Ms. Rai' }],
  })[0]
  assert.deepEqual(changed.lessonPeriods.map((item) => [
    item.start, item.end, item.subject, item.teacher,
  ]), [['10:00', '11:00', 'Science', 'Ms. Rai']])
  assert.equal(changed.changed, true)
  const nextWeek = scheduleForDate({
    date: '2026-11-23', classroomId: 'c1', routines: exception,
  })[0]
  assert.equal(nextWeek.lessonPeriods[0].subject, 'Maths')
})

test('materialized teaching periods and shift hours take precedence over revised templates', () => {
  const actual = {
    id: 'dated', weekly_routine_id: 'r1', local_date: '2026-11-16',
    label: 'Original lesson', status: 'active',
    opens_at: '2026-11-16T07:00:00+05:45',
    closes_at: '2026-11-16T09:00:00+05:45',
    periods: [{
      teacher_id: 'old', teacher_name: 'Mr. Thapa', subject: 'Original subject',
      scheduled_start_at: '2026-11-16T07:10:00+05:45',
      scheduled_end_at: '2026-11-16T07:55:00+05:45',
      position: 1, status: 'closed',
    }],
  }
  const row = scheduleForDate({
    date: '2026-11-16', classroomId: 'c1', routines,
    shifts: [actual],
    // Historical completed lessons must keep the teacher shown when taught.
    teachers: [{ id: 'old', name: 'Renamed teacher' }],
  })[0]
  assert.equal(row.label, 'Original lesson')
  assert.equal(row.start, '07:00')
  assert.equal(row.end, '09:00')
  assert.equal(row.lessonPeriods[0].subject, 'Original subject')
  assert.equal(row.lessonPeriods[0].teacher, 'Mr. Thapa')
  assert.equal(row.lessonPeriods[0].start, '07:10')
  assert.equal(row.lessonPeriods[0].end, '07:55')
})

test('one-time class periods are sorted by start and left unnamed if not identified', () => {
  const row = scheduleForDate({
    date: '2026-11-16', classroomId: 'c1',
    shifts: [{
      id: 'extra', local_date: '2026-11-16', label: 'Workshop',
      opens_at: '2026-11-16T14:00:00+05:45',
      closes_at: '2026-11-16T16:00:00+05:45',
      status: 'planned', periods: [
        { subject: 'Second', teacher_id: 't2',
          scheduled_start_at: '2026-11-16T15:00:00+05:45',
          scheduled_end_at: '2026-11-16T15:45:00+05:45' },
        { subject: 'First', teacher_id: 't1',
          scheduled_start_at: '2026-11-16T14:00:00+05:45',
          scheduled_end_at: '2026-11-16T14:45:00+05:45' },
      ],
    }],
  })[0]
  assert.equal(row.kind, 'one-time')
  assert.deepEqual(row.lessonPeriods.map((item) => item.subject), ['First', 'Second'])
  assert.equal(row.periodCount, 2)
  assert.equal(row.lessonPeriods[0].teacher, '')
})

test('recorded periods survive disabled, changed or missing weekly rules without fabricated room or lessons', () => {
  const actual = { id: 'old-shift', weekly_routine_id: 'r1', local_date: '2026-11-16', label: 'Recorded', status: 'closed',
    opens_at: '2026-11-16T07:00:00+05:45', closes_at: '2026-11-16T08:00:00+05:45', periods: [] }
  for (const rules of [[{ ...routines[0], enabled: false }], [{ ...routines[0], weekdays: [1] }], []]) {
    const rows = scheduleForDate({ date: actual.local_date, classroomId: 'c1', routines: rules, shifts: [actual] })
    assert.equal(rows.length, 1)
    assert.equal(rows[0].id, actual.id)
    assert.equal(rows[0].status, 'closed')
    assert.equal(rows[0].recorded, true)
    assert.equal(rows[0].roomSource, 'unknown')
    assert.equal(rows[0].room, '')
    assert.deepEqual(rows[0].lessonPeriods, [])
  }
  assert.equal(scheduleForDate({ date: actual.local_date, classroomId: 'c1', routines, shifts: [{ ...actual, classroom_id: 'other' }] })[0].recorded, false)
})

test('a single active board can contain both scheduled and completed lessons', () => {
  const owner = { recorded: true, status: 'active' }
  const label = status => lessonStatusLabel({ owner, status }, false)
  assert.equal(label('scheduled'), 'Scheduled')
  assert.equal(label('active'), 'In progress')
  assert.equal(label('completed'), 'Completed')
  assert.equal(label('cancelled'), 'Cancelled')
  assert.equal(label('interrupted'), 'Interrupted')
  assert.equal(lessonStatusLabel({ owner, status: 'scheduled' }, true), 'No completion recorded')
  assert.equal(lessonStatusLabel({ owner: { recorded: false } }, true), 'No lesson record')
  assert.equal(lessonStatusLabel({ owner: { recorded: false } }, false), 'Planned')
})
