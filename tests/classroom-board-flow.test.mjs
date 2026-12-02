import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { selectBoardView, boardTeacherEntryAllowed, verifiedBoardStartReceipt, verifiedBoardLobby, verifiedOpeningChallenge } from '../src/lib/classroomBoardFlow.js'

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

test('paired room waits for a coordinator launch before displaying opening QR', () => {
  const planned = shift('a', {
    board_launch_required: true, coordinator_launch_ready: false,
    pin_open_ready: false,
  })
  const view = selectBoardView([planned], now)
  assert.equal(view.mode, 'await-coordinator')
  assert.notEqual(view.mode, 'handoff')
  const launched = { ...planned, coordinator_launch_ready: true }
  assert.equal(selectBoardView([launched], now).mode, 'opening')
  const approved = {
    ...launched, status: 'active', teaching_ready: true,
    teachers: [{ id: 'teacher-a', name: 'Teacher' }],
  }
  assert.equal(selectBoardView([approved], now).mode, 'handoff')
})

test('planned room waits for its opening window; no premature QR', () => {
  const before = shift('a', {
    board_launch_required: true, coordinator_launch_ready: false,
    opens_at: '2026-11-09T09:00:00+05:45',
  })
  assert.equal(selectBoardView([before], now).mode, 'waiting')
})

test('two overlapping launched classes require selecting the correct class', () => {
  const a = shift('a', {
    board_launch_required: true, coordinator_launch_ready: true,
  })
  const b = shift('b', {
    board_launch_required: true, coordinator_launch_ready: true,
    class_name: 'Different class',
  })
  const view = selectBoardView([a, b], now)
  assert.equal(view.mode, 'choose')
  assert.equal(selectBoardView([a, b], now, 'b').mode, 'opening')
  assert.equal(selectBoardView([a, b], now, 'b').shift.class_name, 'Different class')
})

test('legacy class board still uses the QR before a first PIN handoff', () => {
  const legacy = shift('legacy', { board_pin_enabled: false })
  assert.equal(selectBoardView([legacy], now).mode, 'opening')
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

test('idle shift opened on an old board offers teacher-approved transfer, not PIN access', () => {
  const stale = shift('a', {
    status: 'active', teaching_ready: false, transfer_available: true,
  })
  const proposed = selectBoardView([stale], now)
  assert.equal(proposed.mode, 'transfer')
  assert.equal(proposed.shift.id, 'a')
  assert.notEqual(proposed.mode, 'handoff')

  const options = [stale, shift('b', {
    class_name: 'Second class', status: 'active',
    teaching_ready: false, transfer_available: true,
  })]
  assert.equal(selectBoardView(options, now).mode, 'choose')
  assert.equal(selectBoardView(options, now, 'b').mode, 'transfer')
})

test('unfinished or actively teaching shifts remain blocked from board transfer', () => {
  const busy = shift('a', {
    status: 'active', teaching_ready: false, transfer_available: false,
  })
  assert.equal(selectBoardView([busy], now).mode, 'blocked')
  assert.equal(selectBoardView([busy], now).mode !== 'teaching', true)
})

test('board transfer requires separate teacher QR or manual code confirmation', () => {
  const source = readFileSync(new URL('../src/components/ClassBoardDayView.jsx', import.meta.url), 'utf8')
  const approve = readFileSync(new URL('../src/pages/ClassShiftApprovalPage.jsx', import.meta.url), 'utf8')
  const backend = readFileSync(new URL('../backend/classroom_access/lobby_services.py', import.meta.url), 'utf8')
  assert.match(source, /view\.mode === 'transfer'/)
  assert.match(source, /getChallenge\(shift\)/)
  assert.match(source, /Move opening to this board/)
  assert.match(approve, /Approve board transfer/)
  assert.match(backend, /class_shift_board_transferred/)
  assert.match(backend, /shift_can_transfer_board\(shift, state, now=now\)/)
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


test('board PIN targets the visible eligible roster and never a locked or stale shift', () => {
  const entry = {shiftId:'a',teacherId:'teacher',pin:'0042'}
  const view = {mode:'handoff',shift:{id:'a',teachers:[{id:'teacher',pin_issued:true,can_start_now:true}]}}
  assert.equal(boardTeacherEntryAllowed(view,entry),true)
  assert.equal(boardTeacherEntryAllowed({...view,mode:'opening'},entry),false)
  assert.equal(boardTeacherEntryAllowed(view,{...entry,shiftId:'b'}),false)
  assert.equal(boardTeacherEntryAllowed({...view,shift:{...view.shift,pin_locked:true}},entry),false)
  assert.equal(boardTeacherEntryAllowed({...view,shift:{...view.shift,teachers:[{id:'teacher',pin_issued:false,can_start_now:true}]}},entry),false)
  assert.equal(boardTeacherEntryAllowed({...view,shift:{...view.shift,teachers:[{id:'teacher',pin_issued:true,can_start_now:false}]}},entry),false)
})
test('board requires verified response shape and restricted start receipt', () => {
  const receipt = {started:true,teacher_id:'teacher',personal_identity_verified:false,class_materials_unlocked:true,private_resources_unlocked:false}
  assert.equal(verifiedBoardStartReceipt(receipt,'teacher'),true)
  assert.equal(verifiedBoardStartReceipt(receipt,'other'),false)
  assert.equal(verifiedBoardStartReceipt({...receipt,private_resources_unlocked:true},'teacher'),false)
  assert.equal(verifiedBoardStartReceipt({...receipt,started:false},'teacher'),false)
  assert.equal(verifiedBoardLobby({room_id:'room',shifts:[]},'room'),true)
  assert.equal(verifiedBoardLobby({room_id:'room'},'room'),false)
  assert.equal(verifiedBoardLobby({room_id:'room',shifts:[null]},'room'),false)
  assert.equal(verifiedBoardLobby({room_id:'room',shifts:[{id:'a',status:'active',current_teacher_id:'teacher',teaching_ready:true}]},'room'),false)
  assert.equal(verifiedBoardLobby({room_id:'room',shifts:[{id:'a',status:'active',current_teacher_id:'teacher',teaching_ready:true,teaching_started_at:new Date(now).toISOString()}]},'room'),true)
  const challenge={challenge:'x'.repeat(43),board_transfer:false,expires_at:new Date(now+1000).toISOString()}
  assert.equal(verifiedOpeningChallenge(challenge,now),true)
  assert.equal(verifiedOpeningChallenge(challenge,now+1000),false)
  assert.equal(verifiedOpeningChallenge({...challenge,challenge:''},now),false)
  assert.equal(selectBoardView([shift('a',{status:'closed'})],now).mode,'finished')
  assert.equal(selectBoardView([shift('a',{status:'cancelled'})],now).mode,'cancelled')
})
test('board pauses new actions offline and waits for authoritative lobby after PIN', () => {
  const page=readFileSync(new URL('../src/pages/ClassBoardPage.jsx',import.meta.url),'utf8')
  const view=readFileSync(new URL('../src/components/ClassBoardDayView.jsx',import.meta.url),'utf8')
  const start=page.slice(page.indexOf('async function beginTeacher'),page.indexOf('async function finishTeacher'))
  assert.match(start,/actionLock\.current/)
  assert.match(start,/!boardTeacherEntryAllowed\(current, teacherEntry\)/)
  assert.match(start,/verifiedBoardStartReceipt/)
  assert.match(start,/await refresh\(\)/)
  assert.doesNotMatch(start,/setLobby\(/)
  assert.match(view,/if \(offline\) return/)
  assert.match(view,/aria-label="PIN keypad"/)
  assert.match(view,/type="password"/)
  assert.match(page,/document\.visibilityState === 'hidden'/)
})

test('closing and recovery records block new board openings, without authorizing a PIN', () => {
  for (const status of ['closing', 'recovery']) {
    const unresolved = shift('blocked', { status })
    const ready = shift('next', { status: 'planned' })
    const view = selectBoardView([ready, unresolved], now)
    assert.equal(view.mode, 'blocked')
    assert.equal(boardTeacherEntryAllowed(view, { shiftId: 'blocked', teacherId: 't' }), false)
    assert.equal(verifiedBoardLobby({ room_id: 'room', shifts: [unresolved] }, 'room'), true)
  }
})
