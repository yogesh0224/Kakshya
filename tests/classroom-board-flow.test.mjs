import test from 'node:test'
import assert from 'node:assert/strict'
import { selectBoardView } from '../src/lib/classroomBoardFlow.js'

const now = Date.parse('2026-11-09T08:00:00+05:45')
const shift = (id, extra = {}) => ({
  id, class_name: 'SM87', label: 'Teaching day', status: 'planned',
  opens_at: '2026-11-09T08:00:00+05:45',
  closes_at: '2026-11-09T16:00:00+05:45',
  ...extra,
})

test('board opens one QR but does not choose between overlapping classes', () => {
  assert.deepEqual(selectBoardView([shift('a')], now), {
    mode: 'opening', shift: shift('a'), selectedFromMany: false,
  })
  const options = [shift('a'), shift('b', { class_name: 'SM88' })]
  assert.equal(selectBoardView(options, now).mode, 'choose')
  const selected = selectBoardView(options, now, 'b')
  assert.equal(selected.mode, 'opening')
  assert.equal(selected.shift.id, 'b')
  assert.equal(selected.selectedFromMany, true)
})

test('an active teacher takes precedence over other ready or scheduled shifts', () => {
  const working = shift('a', { status: 'active', teaching_ready: true, current_teacher_id: 'teacher-1' })
  const view = selectBoardView([shift('b'), working], now)
  assert.equal(view.mode, 'teaching')
  assert.equal(view.shift.id, 'a')
})

test('after handoff, the opened shift stays open for the next teacher', () => {
  const opened = shift('a', { status: 'active', teaching_ready: true, current_teacher_id: null })
  assert.equal(selectBoardView([opened], now).mode, 'handoff')
  assert.equal(selectBoardView([opened, shift('b')], now).mode, 'choose')
  assert.equal(selectBoardView([opened, shift('b')], now, 'a').mode, 'handoff')
  assert.equal(selectBoardView([opened, shift('b')], now, 'b').mode, 'opening')
})

test('never grant PIN entry for a shift opened on another board', () => {
  const blocked = shift('a', { status: 'active', teaching_ready: false })
  assert.equal(selectBoardView([blocked], now).mode, 'blocked')
  assert.equal(selectBoardView([blocked, shift('b')], now).mode, 'blocked')
})

test('waiting and expired shifts never show a usable opening QR', () => {
  const future = shift('a', { opens_at: '2026-11-09T11:00:00+05:45' })
  assert.equal(selectBoardView([future], now).mode, 'waiting')
  const expired = shift('a', { status: 'expired' })
  assert.equal(selectBoardView([expired], now).mode, 'finished')
  assert.equal(selectBoardView([], now).mode, 'empty')
})

test('two active classes without a teacher require deliberate selection', () => {
  const candidates = [
    shift('a', { status: 'active', teaching_ready: true }),
    shift('b', { status: 'active', teaching_ready: true }),
  ]
  assert.equal(selectBoardView(candidates, now).mode, 'choose')
  const explicit = selectBoardView(candidates, now, 'b')
  assert.equal(explicit.mode, 'handoff')
  assert.equal(explicit.shift.id, 'b')
})

test('current class stays selectable during overlap; a new class still requires QR', () => {
  const oldClass = shift('old', {
    status: 'active', teaching_ready: true, current_teacher_id: null,
  })
  const newClass = shift('new', { class_name: 'New class' })
  const choices = [oldClass, newClass]
  assert.equal(selectBoardView(choices, now).mode, 'choose')
  assert.equal(selectBoardView(choices, now, 'old').mode, 'handoff')
  assert.equal(selectBoardView(choices, now, 'new').mode, 'opening')
  assert.equal(selectBoardView(choices, now, 'new').selectedFromMany, true)
})

test('expired shift cannot open QR and is not misreported as unscheduled', () => {
  const expired = shift('morning', {
    label: 'Morning shift', status: 'expired',
    opens_at: '2026-11-09T06:30:00+05:45',
    closes_at: '2026-11-09T11:10:00+05:45',
  })
  const afternoon = Date.parse('2026-11-09T16:05:00+05:45')
  const view = selectBoardView([expired], afternoon)
  assert.equal(view.mode, 'finished')
  assert.equal(view.shift.id, 'morning')
})
