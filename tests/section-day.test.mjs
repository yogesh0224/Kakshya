import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPeriods, rankedTeachers, overlaps, weeklyLesson } from '../src/lib/sectionDay.js'

test('shifts support custom duration and breaks, rejecting overnight schedules', () => {
  assert.deepEqual(buildPeriods('06:15', 2, 40, 10, 'Morning'), [
    ['06:15', '06:55', 'Morning'],
    ['07:05', '07:45', 'Morning'],
  ])
  assert.deepEqual(buildPeriods('18:00', 1, 60, 0, 'Evening'), [['18:00', '19:00', 'Evening']])
  assert.deepEqual(buildPeriods('23:30', 1, 45, 0, 'Night'), [])
})

test('same-section staff rank first among available teachers', () => {
  const teachers = ['Ana', 'Ben', 'Chen', 'Devi'].map((name) => ({ name, id: name }))
  const choices = rankedTeachers(
    teachers,
    (id) => ({ Ben: 'Absent', Chen: 'Busy' })[id],
    new Set(['Ben', 'Devi']),
  )
  assert.deepEqual(
    choices.filter((t) => !t.reason).map((t) => t.name),
    ['Devi', 'Ana'],
  )
})

test('partial overlaps block cover while adjacent times stay available', () => {
  const starts = ['07:00', '07:30', '07:40'],
    ends = ['07:40', '08:30', '08:20']
  assert.ok(overlaps(starts, ends, 0, 1))
  assert.ok(!overlaps(starts, ends, 0, 2))
})

test('existing weekly subjects and new assignments coexist', () => {
  const subjects = new Map([['Math', { lead: 'Ana' }]])
  assert.deepEqual(weeklyLesson('Math', subjects).teachers, ['Ana'])
  assert.deepEqual(weeklyLesson({ subject: 'Math', teacher: 'Ben' }, subjects).teachers, ['Ben'])
})
