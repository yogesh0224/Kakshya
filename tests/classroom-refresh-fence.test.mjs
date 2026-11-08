import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createClassLobbyRefreshFence } from '../src/lib/classroomRefreshFence.js'

test('only the latest in-flight lobby response may update the board', () => {
  const fence = createClassLobbyRefreshFence()
  const slower = fence.beginRefresh()
  const faster = fence.beginRefresh()
  assert.equal(fence.shouldApply(slower), false)
  assert.equal(fence.shouldApply(faster), true)
  assert.equal(fence.shouldApply(null), false)
})

test('sign-out blocks new polls and invalidates older responses', () => {
  const fence = createClassLobbyRefreshFence()
  const oldClass = fence.beginRefresh()
  fence.beginSessionChange()
  assert.equal(fence.beginRefresh(), null)
  assert.equal(fence.shouldApply(oldClass), false)
  fence.endSessionChange()
  assert.equal(fence.shouldApply(oldClass), false)
  assert.equal(fence.shouldApply(fence.beginRefresh()), true)
})

test('a failed account change can resume refreshing without reviving previous data', () => {
  const fence = createClassLobbyRefreshFence()
  const oldRequest = fence.beginRefresh()
  fence.beginSessionChange()
  fence.endSessionChange()
  const retry = fence.beginRefresh()
  assert.equal(fence.shouldApply(oldRequest), false)
  assert.equal(fence.shouldApply(retry), true)
})

test('later refresh is fenced even when request numbers restart in another session', () => {
  const fence = createClassLobbyRefreshFence()
  const first = fence.beginRefresh()
  fence.beginSessionChange()
  fence.endSessionChange()
  const second = fence.beginRefresh()
  assert.equal(first.request, second.request)
  assert.notEqual(first.generation, second.generation)
  assert.equal(fence.shouldApply(first), false)
  assert.equal(fence.shouldApply(second), true)
})

test('teardown invalidation ignores old responses without blocking new requests', () => {
  const fence = createClassLobbyRefreshFence()
  const before = fence.beginRefresh()
  fence.invalidate()
  const after = fence.beginRefresh()
  assert.equal(fence.shouldApply(before), false)
  assert.equal(fence.shouldApply(after), true)
})

test('shared-board screen fences out-of-order responses and sign-in/sign-out transitions', () => {
  const board = readFileSync(new URL('../src/pages/ClassBoardPage.jsx', import.meta.url), 'utf8')
  assert.match(board, /const ticket = refreshFenceRef\.current\.beginRefresh\(\)/)
  assert.match(board, /if \(!refreshFenceRef\.current\.shouldApply\(ticket\)\) return result/)
  assert.match(board, /refreshFenceRef\.current\.beginSessionChange\(\)/)
  assert.match(board, /refreshFenceRef\.current\.endSessionChange\(\)/)
  assert.match(board, /refreshFenceRef\.current\.invalidate\(\)/)
})
