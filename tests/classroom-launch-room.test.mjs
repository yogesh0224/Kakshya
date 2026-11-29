import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolveLaunchRoom } from '../src/lib/classroomLaunchRoom.js'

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
  assert.match(ui, /resolveLaunchRoom\(pairedClassRooms, launchRooms\[shiftItem\.id\]\)/)
  assert.match(ui, /<option value="">Choose room<\/option>/)
  assert.match(ui, /pairedClassRooms\.length === 1 && launchRooms\[item\.id\] && !resolveLaunchRoom/)
  assert.match(ui, /!resolveLaunchRoom\(pairedClassRooms, launchRooms\[item\.id\]\)/)
})
