import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolveLaunchRoom, resolveShiftLaunchRoom } from '../src/lib/classroomLaunchRoom.js'

const pairedA = { id: 'room-a', name: 'A', paired: true }
const pairedB = { id: 'room-b', name: 'B', paired: true }
const unpaired = { id: 'room-c', name: 'C', paired: false }

test('one paired class room can be launched without another choice', () => {
  assert.equal(resolveLaunchRoom([pairedA]), pairedA)
  assert.equal(resolveLaunchRoom([pairedA], 'room-a'), pairedA)
  assert.equal(resolveLaunchRoom([pairedA], 'ignored'), null)
})

test('multiple paired rooms require an explicit matching choice', () => {
  assert.equal(resolveLaunchRoom([pairedA, pairedB]), null)
  assert.equal(resolveLaunchRoom([pairedA, pairedB], 'wrong'), null)
  assert.equal(resolveLaunchRoom([pairedA, pairedB], 'room-b'), pairedB)
  assert.equal(resolveLaunchRoom([pairedA, unpaired, pairedB], 'room-c'), null)
})

test('refresh must not substitute a different room after the explicit choice disappears', () => {
  assert.equal(resolveLaunchRoom([pairedA, pairedB], 'room-b'), pairedB)
  assert.equal(resolveLaunchRoom([pairedA], 'room-b'), null)
  assert.equal(resolveLaunchRoom([pairedA, { ...pairedB, paired: false }], 'room-b'), null)
  assert.equal(resolveLaunchRoom([pairedA], 'room-a'), pairedA)
})

test('no paired room never allows launch, even when one is selected', () => {
  assert.equal(resolveLaunchRoom([]), null)
  assert.equal(resolveLaunchRoom(null, 'room-a'), null)
  assert.equal(resolveLaunchRoom([unpaired], 'room-c'), null)
})

test('coordinator UI requires room selection, not the first room default', () => {
  const ui = readFileSync(new URL('../src/components/InstitutionClassroomAccess.jsx', import.meta.url), 'utf8')
  assert.match(ui, /resolveShiftLaunchRoom\(pairedClassRooms, shiftItem, launchRooms\[shiftItem\.id\]\)/)
  assert.match(ui, /<option value="">Choose room<\/option>/)
  assert.match(ui, /pairedClassRooms\.length === 1 && launchRooms\[item\.id\] && !resolveShiftLaunchRoom/)
  assert.match(ui, /!resolveShiftLaunchRoom\(pairedClassRooms, item, launchRooms\[item\.id\]\)/)
  assert.match(ui, /!item\.weekly_routine_id && \(pairedClassRooms\.length > 1/)
  assert.match(ui, /launched\?\.launch_ready === true && launched\.shift_id === shiftItem\.id && launched\.room_id === room\.id/)
})


test('weekly preparation uses the scheduled paired room, never a different allowed room', () => {
  const weekly = { id: 'shift-a', weekly_routine_id: 'routine-a', scheduled_room_id: 'room-b' }
  assert.equal(resolveShiftLaunchRoom([pairedA, pairedB], weekly), pairedB)
  assert.equal(resolveShiftLaunchRoom([pairedA, pairedB], weekly, 'room-a'), pairedB)
  assert.equal(resolveShiftLaunchRoom([pairedA], weekly), null)
  assert.equal(resolveShiftLaunchRoom([pairedA, { ...pairedB, paired: false }], weekly), null)
  assert.equal(resolveShiftLaunchRoom([pairedA], { ...weekly, scheduled_room_id: null }), null)
  assert.equal(resolveShiftLaunchRoom([pairedA], { id: 'shift-b', weekly_routine_id: 'routine-b' }), null)
})

test('one-off preparation preserves the explicit room choice and refuses stale targets', () => {
  const extra = { id: 'extra', weekly_routine_id: null, scheduled_room_id: null }
  assert.equal(resolveShiftLaunchRoom([pairedA, pairedB], extra), null)
  assert.equal(resolveShiftLaunchRoom([pairedA, pairedB], extra, 'room-a'), pairedA)
  assert.equal(resolveShiftLaunchRoom([pairedB], extra, 'room-a'), null)
  assert.equal(resolveShiftLaunchRoom([pairedB], extra), pairedB)
})

test('board projection and dated conflicts share exact weekly-room scope without dropping active recovery', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  const board = read('backend/classroom_access/room_services.py').slice(read('backend/classroom_access/room_services.py').indexOf('def room_shifts_today('))
  assert.match(board, /Q\(weekly_routine__isnull=True\)[\s\S]*?Q\(weekly_routine__room_id=session.room_id\)[\s\S]*?Q\(status=ClassShift.Status.ACTIVE\)/)
  const weekly = read('backend/classroom_access/weekly_routines.py')
  assert.match(weekly, /Q\(weekly_routine__room_id=room.pk\)/)
  assert.match(weekly, /Q\(weekly_routine__isnull=True,\s*classroom_id__in=room.classrooms.values\("pk"\)\)/)
  assert.match(weekly, /board_teaching__room_session__room_id=room.pk/)
  const dated = weekly.slice(weekly.indexOf('def _other_room_conflicts('), weekly.indexOf('\ndef ', weekly.indexOf('def _other_room_conflicts(')))
  assert.match(dated, /_room_occupying_shifts\(rule\.room\)\.filter\(/)
  const ensure = weekly.slice(weekly.indexOf('def ensure_weekly_day('), weekly.indexOf('def missing_weekly_occurrences('))
  const lock = ensure.indexOf('locked_room = RoomDevice.objects.select_for_update(nowait=True).get(pk=rule.room_id)')
  const identity = ensure.indexOf('rule.room_id != locked_room.pk')
  const collision = ensure.indexOf('_room_occupying_shifts(locked_room).filter(')
  const create = ensure.indexOf('ClassShift.objects.create(')
  assert.ok(lock >= 0 && lock < identity && identity < collision && collision < create)
  assert.doesNotMatch(ensure, /_room_occupying_shifts\(rule\.room\)/)
  assert.match(read('backend/classroom_access/views.py'), /"scheduled_room_id": str\(shift.weekly_routine.room_id\) if shift.weekly_routine_id else None/)
})
