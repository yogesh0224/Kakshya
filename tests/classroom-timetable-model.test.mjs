import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WEEK_DAYS, SCHOOL_DAYS, weekDates, weekdayOf,
  timetableDraft, timetablePayload, validateTimetable, repeatRoutine, routinePreviewDate,
  copyLessonsBetweenDays, addLessonToDay, copyWouldReplaceLessons, lessonEntryDefaults,
} from '../src/lib/timetableModel.js'

const classroom = { id: 'c1', name: 'Grade 11A', subject: '' }
const rooms = [{ id: 'r1', enabled: true, name: '204',
  classes: [{ id: 'c1' }] }]
const lesson = (subject = 'Maths', teacher_id = 't1', start_time = '08:00', end_time = '08:45') =>
  ({ subject, teacher_id, start_time, end_time })

test('Nepali weekly view starts Sunday while backend weekdays start Monday', () => {
  assert.deepEqual(WEEK_DAYS.map((day) => day.index), [6, 0, 1, 2, 3, 4, 5])
  assert.deepEqual(SCHOOL_DAYS, [6, 0, 1, 2, 3, 4])
  assert.deepEqual(weekDates('2026-11-17'), [
    '2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18',
    '2026-11-19', '2026-11-20', '2026-11-21',
  ])
  assert.equal(weekdayOf('2026-11-15'), 6)
  assert.equal(weekdayOf('2026-11-17'), 1)
  assert.deepEqual(weekDates('invalid'), [])
})

test('a new timetable starts with a room and an editable lesson, not a shift wizard', () => {
  const draft = timetableDraft(null, { classroom, rooms, selectedDate: '2026-11-17' })
  assert.equal(draft.room_id, 'r1')
  assert.deepEqual(draft.activeDays, [1])
  assert.equal(draft.selectedDay, 1)
  assert.equal(draft.byDay[1].length, 1)
  assert.equal(draft.byDay[1][0].start_time, '08:00')
  assert.equal(draft.byDay[1][0].end_time, '08:45')
  assert.ok(draft.auto_prepare)
  assert.equal(validateTimetable(draft).day, 1)
})

test('copying a populated day to other weekdays does not share row references', () => {
  let draft = timetableDraft(null, { classroom, rooms, selectedDate: '2026-11-17' })
  draft.byDay[1] = [lesson()]
  assert.deepEqual(draft.activeDays, [1])
  draft = copyLessonsBetweenDays(draft, 1, [0, 2, 3, 4, 6])
  assert.deepEqual([...draft.activeDays].sort((a, b) => a - b), [0, 1, 2, 3, 4, 6])
  assert.equal(validateTimetable(draft), null)
  assert.equal(draft.byDay[0][0].subject, 'Maths')
  assert.equal(draft.byDay[6][0].subject, 'Maths')
  draft.byDay[2][0].subject = 'Science'
  assert.equal(draft.byDay[0][0].subject, 'Maths')
  const payload = timetablePayload(draft)
  assert.equal(payload.periods.length, 2)
  assert.deepEqual(payload.weekdays, [0, 1, 2, 3, 4, 6])
  assert.equal(payload.start_time, '08:00')
  assert.equal(payload.end_time, '08:45')
  const maths = payload.periods.find((item) => item.subject === 'Maths')
  assert.deepEqual([...maths.weekdays].sort((a,b)=>a-b), [0, 1, 3, 4, 6])
})

test('editing a saved timetable expands grouped templates by weekday without mutating the source', () => {
  const rule = {
    id: 'routine', revision: 4, class_id: 'c1',
    room_id: 'r1', label: 'Morning classes',
    enabled: true, auto_prepare: false,
    effective_from: '2026-11-01', effective_until: null,
    weekdays: [0,1],
    periods: [
      { ...lesson(), weekdays: [0, 1] },
      { ...lesson('English', 't2', '09:00', '09:45'), weekdays: [0,1] },
    ],
  }
  const draft = timetableDraft(rule, { classroom, rooms, selectedDate: '2026-11-17' })
  assert.equal(draft.id, 'routine')
  assert.equal(draft.revision, 4)
  assert.equal(draft.auto_prepare, false)
  assert.equal(draft.effective_from, '2026-11-01')
  assert.equal(draft.byDay[0].length, 2)
  assert.equal(draft.byDay[1].length, 2)
  draft.byDay[1][0].subject = 'Tuesday physics'
  assert.equal(rule.periods[0].subject, 'Maths')
  const payload = timetablePayload(draft)
  assert.equal(payload.periods.length, 3)
  assert.equal(payload.auto_prepare, false)
  assert.equal(payload.effective_from, '2026-11-01')
})

test('schedule validation catches overlaps but permits the same teacher in separate lessons', () => {
  const draft = timetableDraft(null, { classroom, rooms, selectedDate: '2026-11-17' })
  draft.activeDays = [1]
  draft.byDay[1] = [lesson(), lesson('English', 't2', '08:30', '09:15')]
  assert.match(validateTimetable(draft).error, /overlap/)
  draft.byDay[1][1].start_time = '08:45'
  draft.byDay[1][1].teacher_id = 't1'
  assert.equal(validateTimetable(draft), null)
  draft.byDay[1].push(lesson('Computer', 't1', '09:15', '09:55'))
  assert.equal(validateTimetable(draft), null)
})

test('the next lesson starts when the previous one ends', () => {
  const map = { 0: [lesson('Science','t1','07:00','07:45')] }
  const next = addLessonToDay(map, 0)
  assert.equal(next[0][1].start_time, '07:45')
  assert.equal(next[0][1].end_time, '08:30')
  assert.equal(map[0].length, 1)
})

test('a full eight-lesson morning accepts the same teacher returning several times', () => {
  const draft = timetableDraft(null, { classroom, rooms, selectedDate: '2026-11-17' })
  const starts = ['06:30', '07:10', '07:50', '08:30', '09:10', '09:50', '10:30', '11:10']
  const ends = ['07:10', '07:50', '08:30', '09:10', '09:50', '10:30', '11:10', '11:50']
  const subjects = ['Maths', 'English', 'Maths', 'Science', 'Maths', 'History', 'Maths', 'Computer']
  draft.byDay[1] = starts.map((start_time, i) =>
    lesson(subjects[i], i % 2 ? 'teacher-b' : 'teacher-a', start_time, ends[i]))
  assert.equal(validateTimetable(draft), null)
  const payload = timetablePayload(draft)
  assert.equal(payload.periods.length, 8)
  assert.equal(payload.start_time, '06:30')
  assert.equal(payload.end_time, '11:50')
  assert.equal(payload.periods.filter((p) => p.teacher_id === 'teacher-a').length, 4)
  draft.byDay[1][2].start_time = '07:05'
  assert.match(validateTimetable(draft).error, /overlap/)
})

test('new lesson duration and gap never change prior lessons or cross midnight', () => {
  const original = { 0: [lesson('Maths', 't1', '08:00', '08:40')] }
  assert.equal(lessonEntryDefaults(original[0]), 40)
  const next = addLessonToDay(original, 0, 40, 10)
  assert.deepEqual(next[0][1], lesson('', '', '08:50', '09:30'))
  assert.equal(original[0].length, 1)
  assert.equal(addLessonToDay({0: [lesson('Late', 't1', '23:00', '23:50')]}, 0, 40, 0), null)
  assert.equal(addLessonToDay(original, 0, -1, 0), null)
  assert.equal(addLessonToDay(original, 0, 40, -5), null)
  assert.equal(lessonEntryDefaults([]), 45)
})
test('copy warns about retained lessons on inactive weekdays', () => {
  const draft = { activeDays: [0], byDay: {0: [lesson()], 1: [lesson('English')], 2: []} }
  assert.equal(copyWouldReplaceLessons(draft, 0, [1]), true)
  assert.equal(copyWouldReplaceLessons(draft, 0, [2]), false)
  assert.equal(copyWouldReplaceLessons(draft, 0, [0]), false)
})


test('weekly editing defaults to a future date and excludes historical predecessors', async () => {
  const { futureTimetableDraft, editableWeeklyRules, verifiedWeeklySaveReceipt } = await import('../src/lib/timetableModel.js')
  const today = '2026-11-08', tomorrow = '2026-11-09'
  const original = { id: 'old', revision: 3, class_id: 'class-a', room_id: 'r1', label: 'Morning', weekdays: [6],
    teacher_id: 't1', subject: 'Maths', start_time: '07:00', end_time: '07:50', effective_from: '2026-11-01', enabled: true }
  const draft = futureTimetableDraft(original, { classroom: { id: 'class-a' }, selectedDate: today }, today)
  assert.equal(draft.effective_from, tomorrow)
  assert.equal(futureTimetableDraft({ ...original, effective_from: '2026-11-15' }, {}, today).effective_from, '2026-11-15')
  assert.deepEqual(editableWeeklyRules([{ ...original, effective_until: today }, { ...original, id: 'next', effective_from: tomorrow }], today).map(r => r.id), ['next'])
  const payload = { class_id: 'class-a', room_id: 'r1', label: 'Morning', effective_from: tomorrow, effective_until: null, enabled: true, auto_prepare: true,
    start_time: '07:00', end_time: '07:50', weekdays: [6], periods: [{ teacher_id: 't1', subject: 'Maths', start_time: '07:00', end_time: '07:50', weekdays: [6] }] }
  const receipt = { ...payload, id: 'next', revision: 0, supersedes_id: 'old', previous_revision: 4, previous_effective_until: today }
  assert.equal(verifiedWeeklySaveReceipt(receipt, draft, payload, today), true)
  for (const wrong of [{ supersedes_id: 'other' }, { previous_effective_until: tomorrow }, { previous_revision: 3 }, { room_id: 'other' }, { effective_from: today }, { periods: [] }, { periods: [{ ...payload.periods[0], subject: 'Wrong' }] }]) {
    assert.equal(verifiedWeeklySaveReceipt({ ...receipt, ...wrong }, draft, payload, today), false)
  }
  assert.equal(verifiedWeeklySaveReceipt({ ...payload, id: 'old', revision: 4 }, draft, payload, today), false)
  assert.equal(verifiedWeeklySaveReceipt({ ...payload, id: 'old', revision: 4 }, { ...draft, original_effective_from: tomorrow }, payload, today), true)
})

test('selecting new repeat days keeps typed lessons and removes the initial day', () => {
  const initial = timetableDraft(null, { classroom, rooms, selectedDate: '2026-11-17' })
  initial.byDay[1] = [lesson()]
  const empty = repeatRoutine(initial, [])
  assert.ok(validateTimetable(empty))
  const next = repeatRoutine(empty, [0, 2, 4])
  assert.equal(validateTimetable(next), null)
  assert.deepEqual(next.byDay[1], [])
  assert.deepEqual(next.byDay[4], [lesson()])
  assert.equal(next.selectedDay, 0)
  assert.deepEqual(timetablePayload(next).periods[0].weekdays, [0, 2, 4])
  assert.notEqual(next.byDay[0][0], next.byDay[4][0])
  assert.deepEqual(initial.activeDays, [1])
})

test('the shared routine never replaces a customized or existing schedule', () => {
  const draft = repeatRoutine(timetableDraft(null, { classroom, rooms }), SCHOOL_DAYS)
  assert.equal(draft.activeDays.length, 6)
  for (const other of [{ ...draft, repeatTogether: false }, { ...draft, id: 'saved' }]) {
    other.byDay[0] = [lesson('English')]
    assert.equal(repeatRoutine(other, [2]), other)
    assert.equal(other.byDay[0][0].subject, 'English')
  }
})

test('saving shows a scheduled day within the effective dates', () => {
  const draft = { enabled: true, effective_from: '2026-11-17', activeDays: [0, 2] }
  assert.equal(routinePreviewDate(draft, '2026-11-16'), '2026-11-18')
  assert.equal(routinePreviewDate(draft, '2026-11-23'), '2026-11-23')
  assert.equal(routinePreviewDate({ ...draft, effective_until: '2026-11-20' }, '2026-11-19'), '2026-11-18')
  assert.equal(routinePreviewDate({ ...draft, enabled: false }, '2026-11-19'), '2026-11-19')
})
