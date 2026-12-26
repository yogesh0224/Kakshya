import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  EMPTY_ADMIN_DIRECTORY, verifyAdminDirectoryPayload, adminDirectorySnapshot,
} from '../src/lib/adminDirectoryState.js'

const source = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')

test('only valid current backend list responses are treated as verified', () => {
  const payload = { count: 2, results: [{ id: 'a' }, { id: 'b' }] }
  assert.equal(verifyAdminDirectoryPayload(payload), payload)
  for (const invalid of [null, {}, { count: 1, results: null },
    { count: '1', results: [] }, { count: -1, results: [] },
    { count: 1.5, results: [] }, { count: NaN, results: [] },
    { count: 0, results: [{ id: 1 }] }, { count: 1, results: [null] },
    { count: 1, results: [true] }, { count: 1, results: [[]] }]) {
    assert.throws(() => verifyAdminDirectoryPayload(invalid), /Unexpected server response/)
  }
})

test('a previous filter response is never shown under current filters', () => {
  const old = { count: 1, results: [{ email: 'private@school.example' }] }
  const view = adminDirectorySnapshot(
    { token: 'pending', status: 'ready', payload: old, error: '' },
    'approved',
  )
  assert.equal(view.state, 'loading')
  assert.equal(view.payload, EMPTY_ADMIN_DIRECTORY)
  assert.equal(view.payload.results.length, 0)
  assert.equal(view.error, '')
})

test('errors never masquerade as zero verified records or leaked old records', () => {
  const old = { count: 5, results: [{ id: 'sensitive' }] }
  const view = adminDirectorySnapshot(
    { token: 'users', status: 'error', payload: old, error: 'API unavailable' },
    'users',
  )
  assert.equal(view.state, 'error')
  assert.equal(view.error, 'API unavailable')
  assert.equal(view.payload.results.length, 0)
})

test('verified empty and verified nonempty responses are distinct from loading', () => {
  const empty = { count: 0, results: [] }
  const full = { count: 2, results: [{ id: 1 }, { id: 2 }] }
  assert.deepEqual(adminDirectorySnapshot(
    { token: 'a', status: 'ready', payload: empty }, 'a',
  ), { state: 'ready', payload: empty, error: '' })
  assert.deepEqual(adminDirectorySnapshot(
    { token: 'a', status: 'ready', payload: full }, 'a',
  ), { state: 'ready', payload: full, error: '' })
  assert.equal(adminDirectorySnapshot(null, 'a').state, 'loading')
})

test('all four staff directories use scoped results with explicit recovery and accessible filters', () => {
  const names = [
    'AdminTeachingRequestsPage.jsx', 'AdminSupportCasesPage.jsx',
    'AdminUsersPage.jsx', 'AdminClassesPage.jsx',
  ]
  const hook = source('src/lib/useAdminDirectory.js')
  const notice = source('src/components/AdminListState.jsx')
  assert.match(hook, /adminDirectorySnapshot\(result, token\)/)
  assert.match(hook, /if \(!active\) return/)
  assert.match(hook, /verifyAdminDirectoryPayload\(payload\)/)
  assert.match(hook, /clearTimeout\(timer\)/)
  assert.match(notice, /role=\{failed \? 'alert' : 'status'\}/)
  assert.match(notice, /onRetry/)
  assert.match(notice, /onClear/)
  assert.match(notice, /emptyTitle \|\| 'No records yet'/)
  for (const name of names) {
    const page = source('src/pages/' + name)
    assert.match(page, /useAdminDirectory\(/, name)
    assert.match(page, /<AdminListState/, name)
    assert.match(page, /state === 'ready'/, name)
    assert.match(page, /onRetry=\{reload\}/, name)
    assert.match(page, /aria-label="(Filter|Search)/, name)
    assert.doesNotMatch(page, /setPayload\(/, name)
  }
})

test('staff shell and form errors support keyboard recovery', () => {
  const shell = source('src/components/AdminShell.jsx')
  const support = source('src/pages/AdminSupportCasesPage.jsx')
  const classes = source('src/pages/AdminClassesPage.jsx')
  assert.match(shell, /Skip to main content/)
  assert.match(shell, /href="#staff-main-content"/)
  assert.match(shell, /id="staff-main-content"/)
  assert.match(shell, /aria-expanded=\{menuOpen\}/)
  assert.match(shell, /event\.key !== 'Escape'/)
  assert.match(shell, /menuButtonRef\.current\?\.focus\(\)/)
  assert.match(support, /setNotes\(\(current\) =>/)
  assert.match(support, /setActionError\(''\)/)
  assert.match(classes, /setReason\(event\.target\.value\); setActionError\(''\)/)
})

test('sensitive staff decisions remain explicitly gated', () => {
  const requests = source('src/pages/AdminTeachingRequestsPage.jsx')
  const support = source('src/pages/AdminSupportCasesPage.jsx')
  const accounts = source('src/pages/AdminUsersPage.jsx')
  const classes = source('src/pages/AdminClassesPage.jsx')
  assert.match(requests, /await confirmAction\('Approve teaching access/)
  assert.match(requests, /resolveAdminTeachingRequest\(item\.id, decision\)/)
  assert.match(support, /Mark this support case resolved/)
  assert.match(support, /resolution_note: notes\[item\.id\]/)
  assert.match(accounts, /Deactivate /)
  assert.match(accounts, /Disable teaching access for/)
  assert.match(classes, /describeAdminImpact\('class-moderation'/)
  assert.match(classes, /reason\.trim\(\)/)
})
