import test from 'node:test'
import assert from 'node:assert/strict'
import { roomSetupCodeError } from '../src/lib/classroomPairingCode.js'

test('daily four-digit PIN is not accepted as a room setup code', () => {
  assert.match(roomSetupCodeError('5664'), /teaching PIN/)
  assert.match(roomSetupCodeError('0000'), /teaching PIN/)
  assert.match(roomSetupCodeError('  1234  '), /teaching PIN/)
})

test('room setup codes must be complete but do not expose their content', () => {
  assert.match(roomSetupCodeError(''), /Enter the room setup code/)
  assert.match(roomSetupCodeError('short-code'), /full room setup code/)
  assert.equal(roomSetupCodeError('A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6'), '')
  assert.equal(roomSetupCodeError('a'.repeat(128)), '')
  assert.match(roomSetupCodeError('a'.repeat(129)), /full room setup code/)
})
