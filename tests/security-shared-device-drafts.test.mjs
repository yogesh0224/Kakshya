import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const storage = new Map()
const browserStorage = {
  getItem(key) { return storage.has(key) ? storage.get(key) : null },
  setItem(key, value) { storage.set(key, String(value)) },
  removeItem(key) { storage.delete(key) },
  key(index) { return [...storage.keys()][index] ?? null },
  get length() { return storage.size },
}
globalThis.window = {
  localStorage: browserStorage,
  sessionStorage: browserStorage,
  dispatchEvent() {},
  addEventListener() {},
  removeEventListener() {},
}
globalThis.document = { documentElement: { lang: 'en', dataset: {} } }
globalThis.CustomEvent = class {
  constructor(type, options = {}) { this.type = type; this.detail = options.detail }
}

const { acceptServerIdentity, clearAuthenticatedSession } = await import('../src/lib/localAuth.js')
const {
  getClassMemoryDraft, saveClassMemoryDraft, clearClassMemoryDraft,
  clearAccountLocalTeachingCopies,
} = await import('../src/lib/localSessions.js')
const {
  saveTeachingRecoveryCopy, listTeachingRecoveryCopies,
  clearTeachingRecoveryCopiesForUser,
} = await import('../src/lib/teachingConflictRecovery.js')

const draftsKey = 'kakshya:class-memory-drafts:v1'
function signIn(id) {
  acceptServerIdentity({ id, name: 'Teacher ' + id, teaching_enabled: true, is_active: true })
}
function snapshot(id, name) {
  return { userId: id, liveSessionId: 'lesson-session', annotations: { board: [name] } }
}
function reset() {
  clearAuthenticatedSession()
  storage.clear()
}

test('teacher drafts are isolated even when two users teach the same class', () => {
  reset()
  signIn('teacher-a')
  assert.equal(saveClassMemoryDraft('shared-class', snapshot('teacher-a', 'A ink')), true)
  assert.deepEqual(getClassMemoryDraft('shared-class').annotations.board, ['A ink'])
  assert.ok(storage.get(draftsKey)?.includes('account:teacher-a:shared-class'))

  clearAuthenticatedSession()
  assert.equal(getClassMemoryDraft('shared-class'), null)
  signIn('teacher-b')
  assert.equal(getClassMemoryDraft('shared-class'), null)
  assert.equal(saveClassMemoryDraft('shared-class', snapshot('teacher-b', 'B ink')), true)
  assert.equal(saveClassMemoryDraft('shared-class', snapshot('teacher-a', 'wrong owner')), false)
  assert.deepEqual(getClassMemoryDraft('shared-class').annotations.board, ['B ink'])

  signIn('teacher-a')
  assert.deepEqual(getClassMemoryDraft('shared-class').annotations.board, ['A ink'])
  assert.equal(clearClassMemoryDraft('shared-class'), true)
  assert.equal(getClassMemoryDraft('shared-class'), null)
  signIn('teacher-b')
  assert.deepEqual(getClassMemoryDraft('shared-class').annotations.board, ['B ink'])
})

test('legacy unscoped saved draft is accessible only to its verified owner', () => {
  reset()
  storage.set(draftsKey, JSON.stringify({
    'shared-class': { ...snapshot('teacher-a', 'legacy ink'), savedAt: '2026-11-17T00:00:00Z' },
  }))
  assert.equal(getClassMemoryDraft('shared-class'), null)
  signIn('teacher-b')
  assert.equal(getClassMemoryDraft('shared-class'), null)
  signIn('teacher-a')
  assert.deepEqual(getClassMemoryDraft('shared-class').annotations.board, ['legacy ink'])
})

test('explicit privacy cleanup clears only the current account and keeps other teachers copies', () => {
  reset()
  signIn('teacher-a')
  saveClassMemoryDraft('shared-class', snapshot('teacher-a', 'A ink'))
  assert.equal(saveTeachingRecoveryCopy({
    classId: 'shared-class', userId: 'teacher-a', sessionId: 'lesson-session',
    draft: snapshot('teacher-a', 'A recovery'),
  }, { tabId: 'tab-a' }).ok, true)

  signIn('teacher-b')
  saveClassMemoryDraft('shared-class', snapshot('teacher-b', 'B ink'))
  assert.equal(saveTeachingRecoveryCopy({
    classId: 'shared-class', userId: 'teacher-b', sessionId: 'lesson-session',
    draft: snapshot('teacher-b', 'B recovery'),
  }, { tabId: 'tab-b' }).ok, true)
  assert.deepEqual(clearAccountLocalTeachingCopies('teacher-a'), { ok: false, removed: 0 })
  signIn('teacher-a')

  // Ordinary sign-out must not silently delete the only remaining unsaved ink.
  const before = storage.get(draftsKey)
  clearAuthenticatedSession()
  assert.equal(storage.get(draftsKey), before)
  signIn('teacher-a')

  const local = clearAccountLocalTeachingCopies('teacher-a')
  const recovery = clearTeachingRecoveryCopiesForUser('teacher-a')
  assert.deepEqual(local, { ok: true, removed: 1 })
  assert.deepEqual(recovery, { ok: true, removed: 1 })
  assert.equal(getClassMemoryDraft('shared-class'), null)
  assert.equal(listTeachingRecoveryCopies({
    classId: 'shared-class', userId: 'teacher-a',
  }).length, 0)

  signIn('teacher-b')
  assert.deepEqual(getClassMemoryDraft('shared-class').annotations.board, ['B ink'])
  assert.equal(listTeachingRecoveryCopies({
    classId: 'shared-class', userId: 'teacher-b',
  }).length, 1)
})

test('Security Settings requires confirmation and explains the recovery cost', () => {
  const ui = readFileSync(new URL('../src/components/SecuritySettings.jsx', import.meta.url), 'utf8')
  assert.match(ui, /await confirmAction\(/)
  assert.match(ui, /cannot be undone/)
  assert.match(ui, /Download anything you need before clearing/)
  assert.match(ui, /clearAccountLocalTeachingCopies\(account\.userId\)/)
  assert.match(ui, /clearTeachingRecoveryCopiesForUser\(account\.userId\)/)
})
