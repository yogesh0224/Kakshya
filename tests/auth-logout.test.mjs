import test from 'node:test'
import assert from 'node:assert/strict'

const state = new Map()
globalThis.window = {
  localStorage: {
    getItem(key) { return state.has(key) ? state.get(key) : null },
    setItem(key, value) { state.set(key, String(value)) },
    removeItem(key) { state.delete(key) },
  },
  dispatchEvent() {},
  addEventListener() {},
  removeEventListener() {},
}
globalThis.document = { documentElement: { lang: 'en', dataset: {} } }
globalThis.CustomEvent = class {
  constructor(type, options = {}) {
    this.type = type
    this.detail = options.detail
  }
}

const { logoutFromKakshya, hydrateAuthentication, requestKakshya } = await import('../src/lib/authenticateApi.js')
const { getAuthSession, getSessionHint, acceptServerIdentity, clearAuthenticatedSession, getAuthRevision } = await import('../src/lib/localAuth.js')
const sessionKey = 'kakshya:auth-session:v2'
const originalFetch = globalThis.fetch

function seedSession() {
  clearAuthenticatedSession()
  state.clear()
  acceptServerIdentity({
    id: 'verified-user', name: 'Verified User', email: 'verified@example.test',
    teaching_enabled: false, is_active: true,
  })
}

function fakeFetch(logoutStatus) {
  globalThis.fetch = async (path) => {
    if (path === '/api/auth/csrf/') {
      return new Response(JSON.stringify({ csrfToken: 'test-csrf' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    assert.equal(path, '/api/auth/logout/')
    return new Response(logoutStatus === 204 ? null : JSON.stringify({ detail: 'Django rejected logout' }), {
      status: logoutStatus,
      headers: { 'Content-Type': 'application/json' },
    })
  }
}

test('failed server logout retains verified browser session', async () => {
  seedSession()
  fakeFetch(500)
  try {
    const result = await logoutFromKakshya()
    assert.equal(result.ok, false)
    assert.match(result.error, /Django rejected logout/)
    assert.equal(getAuthSession()?.userId, 'verified-user')
    assert.equal(getSessionHint()?.userId, 'verified-user')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('successful server logout clears browser identity', async () => {
  seedSession()
  fakeFetch(204)
  try {
    const result = await logoutFromKakshya()
    assert.deepEqual(result, { ok: true })
    assert.equal(getAuthSession(), null)
    assert.equal(getSessionHint(), null)
    assert.equal(state.get(sessionKey), undefined)
  } finally {
    globalThis.fetch = originalFetch
  }
})

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status, headers: { 'Content-Type': 'application/json' },
  })
}

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

test('late successful auth hydration cannot restore a signed-out identity', async () => {
  seedSession()
  const pending = deferred()
  globalThis.fetch = () => pending.promise
  try {
    const hydration = hydrateAuthentication()
    clearAuthenticatedSession()
    pending.resolve(json({ id: 'verified-user' }))
    assert.equal((await hydration).superseded, true)
    assert.equal(getAuthSession(), null)
    assert.equal(getSessionHint(), null)
  } finally { globalThis.fetch = originalFetch }
})

test('late auth denial cannot clear a newly verified account', async () => {
  seedSession()
  const pending = deferred()
  globalThis.fetch = () => pending.promise
  try {
    const hydration = hydrateAuthentication()
    acceptServerIdentity({ id: 'new-user' })
    pending.resolve(json({ detail: 'Expired' }, 401))
    assert.equal((await hydration).superseded, true)
    assert.equal(getAuthSession()?.userId, 'new-user')
    assert.equal(getSessionHint()?.userId, 'new-user')
  } finally { globalThis.fetch = originalFetch }
})

test('same account signing in again is a new revision, not permission to reuse old responses', async () => {
  seedSession()
  const revision = getAuthRevision()
  const pending = deferred()
  globalThis.fetch = () => pending.promise
  try {
    const hydration = hydrateAuthentication()
    clearAuthenticatedSession()
    acceptServerIdentity({ id: 'verified-user', name: 'New session' })
    assert.notEqual(getAuthRevision(), revision)
    pending.resolve(json({ id: 'verified-user', name: 'Old session', is_staff: true }))
    assert.equal((await hydration).superseded, true)
    assert.equal(getAuthSession()?.name, 'New session')
    assert.equal(getAuthSession()?.isStaff, false)
  } finally { globalThis.fetch = originalFetch }
})

test('scoped institution write cannot dispatch after identity changes during CSRF lookup', async () => {
  seedSession()
  // Reset cached CSRF through a confirmed logout, then establish a new identity.
  fakeFetch(204)
  await logoutFromKakshya()
  seedSession()
  const pending = deferred()
  const calls = []
  globalThis.fetch = (path) => { calls.push(path); return pending.promise }
  try {
    const write = requestKakshya('/api/institutions/example/invite/', {
      method: 'POST', csrf: true, body: { email: 'example@example.test' },
      expectedAuthRevision: getAuthRevision(),
    })
    acceptServerIdentity({ id: 'other-account' })
    pending.resolve(json({ csrfToken: 'old-token' }))
    await assert.rejects(write, { name: 'AuthRevisionChanged' })
    assert.deepEqual(calls, ['/api/auth/csrf/'])
  } finally { globalThis.fetch = originalFetch }
})

test('scoped institution write cannot retry a CSRF rejection after identity changes', async () => {
  seedSession()
  const pending = deferred()
  const dispatched = deferred()
  const calls = []
  globalThis.fetch = (path) => {
    calls.push(path)
    if (path === '/api/auth/csrf/') return Promise.resolve(json({ csrfToken: 'token' }))
    dispatched.resolve()
    return pending.promise
  }
  try {
    const write = requestKakshya('/api/institutions/example/invite/', {
      method: 'POST', csrf: true, body: {},
      expectedAuthRevision: getAuthRevision(),
    })
    await dispatched.promise
    acceptServerIdentity({ id: 'other-account' })
    pending.resolve(json({ detail: 'CSRF failed' }, 403))
    await assert.rejects(write, { name: 'AuthRevisionChanged' })
    assert.equal(calls.filter((path) => path.includes('/invite/')).length, 1)
  } finally { globalThis.fetch = originalFetch }
})

const { fetchLibraryAssets, deleteLibraryAsset } = await import('../src/lib/libraryAssetsApi.js')
const { fetchResourcePreview, clearResourcePreviewCache } = await import('../src/lib/resourcePreviewApi.js')
const { hydrateClassResources } = await import('../src/lib/classResourcesApi.js')

test('old Library list cannot return private file metadata after a new account is verified', async () => {
  seedSession()
  const pending = deferred()
  globalThis.fetch = () => pending.promise
  try {
    const read = fetchLibraryAssets()
    acceptServerIdentity({ id: 'other-account' })
    pending.resolve(json([{ id: 'private-asset', original_name: 'Private file.pdf' }]))
    const result = await read
    assert.equal(result.ok, false)
    assert.equal(result.assets, undefined)
  } finally { globalThis.fetch = originalFetch }
})

test('Library deletion cannot retry with a different authenticated identity', async () => {
  seedSession()
  const pending = deferred()
  const dispatched = deferred()
  const calls = []
  globalThis.fetch = (path) => {
    calls.push(path)
    if (path === '/api/auth/csrf/') return Promise.resolve(json({ csrfToken: 'library-token' }))
    dispatched.resolve()
    return pending.promise
  }
  try {
    const deletion = deleteLibraryAsset('private-asset')
    await dispatched.promise
    acceptServerIdentity({ id: 'other-account' })
    pending.resolve(json({ detail: 'CSRF failed' }, 403))
    assert.equal((await deletion).ok, false)
    assert.equal(calls.filter((path) => path.includes('/assets/private-asset/')).length, 1)
  } finally { globalThis.fetch = originalFetch }
})

test('completed preview is not reused after server-side permission withdrawal', async () => {
  seedSession()
  clearResourcePreviewCache()
  let calls = 0
  globalThis.fetch = async () => ++calls === 1
    ? json({ resource_id: 'private-resource', kind: 'pdf', page_count: 1 })
    : json({ detail: 'Access denied' }, 403)
  try {
    assert.equal((await fetchResourcePreview('private-resource')).ok, true)
    assert.equal((await fetchResourcePreview('private-resource')).forbidden, true)
    assert.equal(calls, 2)
  } finally { globalThis.fetch = originalFetch; clearResourcePreviewCache() }
})

test('preview coalesces concurrent reads but never reuses old same-account session work', async () => {
  seedSession()
  clearResourcePreviewCache()
  const pending = deferred()
  let calls = 0
  globalThis.fetch = () => ++calls === 1 ? pending.promise :
    Promise.resolve(json({ resource_id: 'private-resource', name: 'New session' }))
  try {
    const first = fetchResourcePreview('private-resource')
    const second = fetchResourcePreview('private-resource')
    assert.equal(calls, 1)
    clearAuthenticatedSession()
    acceptServerIdentity({ id: 'verified-user' })
    const fresh = await fetchResourcePreview('private-resource')
    assert.equal(fresh.preview.name, 'New session')
    pending.resolve(json({ resource_id: 'private-resource', name: 'Old session' }))
    assert.equal((await first).ok, false)
    assert.equal((await second).ok, false)
    assert.equal(calls, 2)
  } finally { globalThis.fetch = originalFetch; clearResourcePreviewCache() }
})

test('queued class material hydration cannot dispatch under a later account', async () => {
  seedSession()
  let calls = 0
  globalThis.fetch = async () => { calls++; return json([]) }
  try {
    const old = hydrateClassResources('class-a')
    acceptServerIdentity({ id: 'other-account' })
    assert.equal((await old).ok, false)
    assert.equal(calls, 0)
    assert.equal((await hydrateClassResources('class-a')).ok, true)
    assert.equal(calls, 1)
  } finally { globalThis.fetch = originalFetch }
})

test('preview response must identify the requested resource', async () => {
  seedSession()
  clearResourcePreviewCache()
  globalThis.fetch = async () => json({ resource_id: 'different-resource', name: 'Wrong record' })
  try {
    assert.equal((await fetchResourcePreview('private-resource')).ok, false)
  } finally { globalThis.fetch = originalFetch; clearResourcePreviewCache() }
})

const { hydrateClassMemories, fetchServerMemory, fetchTeacherMemorySummaryPage, fetchStudentMemoryIndex } = await import('../src/lib/teachingApi.js')
const { saveTeacherMemoryBookmark } = await import('../src/lib/memoryBookmarksApi.js')

test('queued full history cannot dispatch after account verification changes', async () => {
  seedSession()
  let calls = 0
  globalThis.fetch = async () => { calls++; return json([]) }
  try {
    const old = hydrateClassMemories('class-a')
    acceptServerIdentity({ id: 'other-account' })
    assert.equal((await old).ok, false)
    assert.equal(calls, 0)
    assert.equal((await hydrateClassMemories('class-a')).ok, true)
    assert.equal(calls, 1)
  } finally { globalThis.fetch = originalFetch }
})

test('delayed full history cannot write the new account cache', async () => {
  seedSession()
  const pending = deferred(), dispatched = deferred()
  globalThis.fetch = () => { dispatched.resolve(); return pending.promise }
  try {
    const old = hydrateClassMemories('class-a')
    await dispatched.promise
    acceptServerIdentity({ id: 'other-account' })
    pending.resolve(json([{ id: 'old-memory', classroom_id: 'class-a', snapshot: {} }]))
    assert.equal((await old).ok, false)
    assert.equal([...state.values()].some(value => value.includes('old-memory')), false)
  } finally { globalThis.fetch = originalFetch }
})

test('legacy full history refuses records belonging to another class', async () => {
  seedSession()
  globalThis.fetch = async () => json([{ id: 'foreign-memory', classroom_id: 'class-b', snapshot: {} }])
  try {
    assert.equal((await hydrateClassMemories('class-a')).ok, false)
    assert.equal([...state.values()].some(value => value.includes('foreign-memory')), false)
  } finally { globalThis.fetch = originalFetch }
})

test('same account reauthentication rejects late summary, student index and exact replay', async () => {
  seedSession()
  const pending = deferred()
  globalThis.fetch = async (path) => {
    await pending.promise
    if (path.includes('view=summary')) return json({ page: 1, has_more: false, next_page: null, results: [] })
    if (path.includes('view=student-index')) return json({ scope: 'all', results: [] })
    return json({ id: 'old-memory', classroom_id: 'class-a', snapshot: {} })
  }
  try {
    const requests = [fetchTeacherMemorySummaryPage('class-a'), fetchStudentMemoryIndex('class-a'), fetchServerMemory('old-memory')]
    clearAuthenticatedSession()
    acceptServerIdentity({ id: 'verified-user' })
    pending.resolve()
    const results = await Promise.all(requests)
    for (const result of results) {
      assert.equal(result.ok, false)
      assert.match(result.error, /Account verification changed/)
    }
  } finally { globalThis.fetch = originalFetch }
})

test('teacher bookmark write cannot retry after an account change', async () => {
  seedSession()
  const pending = deferred(), dispatched = deferred()
  const calls = []
  globalThis.fetch = (path) => {
    calls.push(path)
    if (path === '/api/auth/csrf/') return Promise.resolve(json({ csrfToken: 'bookmark-token' }))
    dispatched.resolve()
    return pending.promise
  }
  try {
    const write = saveTeacherMemoryBookmark('memory-a', 0, 'Example')
    await dispatched.promise
    acceptServerIdentity({ id: 'other-account' })
    pending.resolve(json({ detail: 'CSRF failed' }, 403))
    assert.equal((await write).ok, false)
    assert.equal(calls.filter(path => path.includes('/bookmarks/')).length, 1)
  } finally { globalThis.fetch = originalFetch }
})

function homeSummaryPage(results, hasMore = false) {
  return { results, page: 1, has_more: hasMore, next_page: hasMore ? 2 : null }
}

function homeSummaryRow(id = 'home-memory', classroom_id = 'class-a') {
  return { id, classroom_id, title: 'Last saved lesson', created_at: '2026-11-30T05:00:00Z',
    snapshot: { annotations: ['unexpected-private-ink'] } }
}

test('teacher Home summary request is one metadata record and never writes replay cache', async () => {
  seedSession()
  const before = [...state.entries()]
  const requests = []
  globalThis.fetch = async (path) => {
    requests.push(path)
    return json(homeSummaryPage([homeSummaryRow()], true))
  }
  try {
    const result = await fetchTeacherMemorySummaryPage('class-a', 1, 1)
    assert.deepEqual(requests, ['/api/classes/class-a/memories/?view=summary&page=1&limit=1'])
    assert.deepEqual(result, { ok: true, memories: [{
      id: 'home-memory', classId: 'class-a', topic: 'Last saved lesson',
      endedAt: '2026-11-30T05:00:00Z', serverBacked: true, summaryOnly: true,
    }], page: 1, hasMore: true })
    assert.deepEqual([...state.entries()], before)
  } finally { globalThis.fetch = originalFetch }
})

test('teacher Home summary fails closed on wrong-class, oversized and denied responses', async () => {
  seedSession()
  try {
    for (const payload of [
      homeSummaryPage([homeSummaryRow('foreign', 'class-b')]),
      homeSummaryPage([homeSummaryRow(), homeSummaryRow('extra')]),
      { ...homeSummaryPage([homeSummaryRow()]), page: 2 },
    ]) {
      globalThis.fetch = async () => json(payload)
      const result = await fetchTeacherMemorySummaryPage('class-a', 1, 1)
      assert.equal(result.ok, false)
      assert.equal(result.memories, undefined)
    }
    globalThis.fetch = async () => json({ detail: 'Access denied' }, 403)
    const denied = await fetchTeacherMemorySummaryPage('class-a', 1, 1)
    assert.equal(denied.ok, false)
    assert.equal(denied.status, 403)
    assert.equal(denied.memories, undefined)
  } finally { globalThis.fetch = originalFetch }
})

test('teacher Home empty summary is a successful empty history, not a full-list fallback', async () => {
  seedSession()
  let calls = 0
  globalThis.fetch = async () => { calls++; return json(homeSummaryPage([])) }
  try {
    const result = await fetchTeacherMemorySummaryPage('class-a', 1, 1)
    assert.deepEqual(result, { ok: true, memories: [], page: 1, hasMore: false })
    assert.equal(calls, 1)
  } finally { globalThis.fetch = originalFetch }
})

const { hydrateAccountNotifications, getNotifications, getNotificationLoadState,
  markNotificationRead } = await import('../src/lib/localNotifications.js')

function notificationFeed(id, unread = true) {
  return { notifications: [{ id, kind: 'announcement', title: id, unread,
    time: '2026-11-30T05:00:00Z', target: '/classes/class-a' }] }
}

test('notification navigation reuses only a recent verified feed; explicit refresh still reads', async () => {
  seedSession()
  let calls = 0
  globalThis.fetch = async () => json(notificationFeed('notice-' + ++calls))
  try {
    assert.equal((await hydrateAccountNotifications({ passive: true })).ok, true)
    assert.equal((await hydrateAccountNotifications({ passive: true })).reused, true)
    assert.equal(calls, 1)
    assert.equal((await hydrateAccountNotifications()).ok, true)
    assert.equal(calls, 2)
    assert.equal(getNotifications('account')[0].id, 'notice-2')
  } finally { globalThis.fetch = originalFetch }
})

test('notification passive reuse expires and failed reads cannot reuse old data', async () => {
  seedSession()
  let calls = 0
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'performance')
  let now = 100
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now } })
  globalThis.fetch = async () => ++calls === 1 ? json(notificationFeed('old')) : json({ detail: 'Denied' }, 403)
  try {
    assert.equal((await hydrateAccountNotifications()).ok, true)
    now += 9999
    assert.equal((await hydrateAccountNotifications({ passive: true })).reused, true)
    now += 1
    assert.equal((await hydrateAccountNotifications({ passive: true })).ok, false)
    assert.deepEqual(getNotifications('account'), [])
    assert.equal(getNotificationLoadState().status, 'error')
    assert.equal((await hydrateAccountNotifications({ passive: true })).ok, false)
    assert.equal(calls, 3)
  } finally {
    globalThis.fetch = originalFetch
    if (descriptor) Object.defineProperty(globalThis, 'performance', descriptor)
    else delete globalThis.performance
  }
})

test('same-account notification reauthentication cannot share or clear an old pending read', async () => {
  seedSession()
  const old = deferred(), fresh = deferred(), firstStarted = deferred(), secondStarted = deferred()
  let calls = 0
  globalThis.fetch = () => {
    if (++calls === 1) { firstStarted.resolve(); return old.promise }
    secondStarted.resolve()
    return fresh.promise
  }
  try {
    const first = hydrateAccountNotifications()
    await firstStarted.promise
    clearAuthenticatedSession()
    acceptServerIdentity({ id: 'verified-user' })
    assert.deepEqual(getNotifications('account'), [])
    const second = hydrateAccountNotifications({ passive: true })
    await secondStarted.promise
    old.resolve(json(notificationFeed('old-private')))
    assert.equal((await first).ok, false)
    const third = hydrateAccountNotifications()
    fresh.resolve(json(notificationFeed('new-private')))
    assert.equal((await second).ok, true)
    assert.equal((await third).ok, true)
    assert.equal(calls, 2)
    assert.equal(getNotifications('account')[0].id, 'new-private')
  } finally { globalThis.fetch = originalFetch }
})

test('notification read receipt cannot be overwritten by a delayed GET', async () => {
  seedSession()
  const old = deferred(), readStarted = deferred(), receipt = deferred(), writeStarted = deferred()
  let gets = 0, patches = 0
  globalThis.fetch = (path, options) => {
    if (path === '/api/auth/csrf/') return Promise.resolve(json({ csrfToken: 'notice-csrf' }))
    if (options?.method === 'PATCH') { patches++; writeStarted.resolve(); return receipt.promise }
    gets++; readStarted.resolve(); return old.promise
  }
  try {
    const read = hydrateAccountNotifications()
    await readStarted.promise
    const write = markNotificationRead('account', 'event-a')
    await writeStarted.promise
    const during = hydrateAccountNotifications()
    receipt.resolve(json(notificationFeed('event-a', false)))
    assert.equal((await write).ok, true)
    assert.equal((await during).ok, true)
    old.resolve(json(notificationFeed('event-a', true)))
    assert.equal((await read).ok, false)
    assert.equal(getNotifications('account')[0].unread, false)
    assert.equal(gets, 1)
    assert.equal(patches, 1)
  } finally { globalThis.fetch = originalFetch }
})

test('notification write cannot retry across an account change', async () => {
  seedSession()
  const old = deferred(), dispatched = deferred()
  let patches = 0
  globalThis.fetch = (path, options) => {
    if (path === '/api/auth/csrf/') return Promise.resolve(json({ csrfToken: 'notice-csrf' }))
    if (options?.method === 'PATCH') { patches++; dispatched.resolve(); return old.promise }
    return Promise.resolve(json(notificationFeed('new-user')))
  }
  try {
    const write = markNotificationRead('account', 'event-a')
    await dispatched.promise
    acceptServerIdentity({ id: 'other-user' })
    old.resolve(json({ detail: 'CSRF failed' }, 403))
    assert.equal((await write).ok, false)
    assert.equal(patches, 1)
    assert.deepEqual(getNotifications('account'), [])
    assert.equal((await hydrateAccountNotifications({ passive: true })).ok, true)
    assert.equal(getNotifications('account')[0].id, 'new-user')
  } finally { globalThis.fetch = originalFetch }
})

test('timed personal write cannot dispatch after stalled CSRF lookup resolves late', async () => {
  seedSession()
  fakeFetch(204)
  await logoutFromKakshya()
  seedSession()
  const pending = deferred()
  const calls = []
  let signal
  globalThis.fetch = (path, options) => {
    calls.push(path); signal = options.signal
    return pending.promise
  }
  try {
    await assert.rejects(requestKakshya('/api/institutions/a/rooms/connect/', {
      method: 'POST', csrf: true, body: {}, timeoutMs: 15, expectedAuthRevision: getAuthRevision(),
    }), { name: 'TimeoutError' })
    assert.equal(signal.aborted, true)
    pending.resolve(json({ csrfToken: 'late-token' }))
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(calls, ['/api/auth/csrf/'])
  } finally { globalThis.fetch = originalFetch }
})

test('timed personal write with stalled response body never retries transport loss', async () => {
  seedSession()
  const pending = deferred()
  const calls = []
  globalThis.fetch = (path) => {
    calls.push(path)
    return path === '/api/auth/csrf/' ? Promise.resolve(json({ csrfToken: 'valid-token' }))
      : Promise.resolve({ status: 403, ok: false, json: () => pending.promise })
  }
  try {
    await assert.rejects(requestKakshya('/api/institutions/a/rooms/connect/', {
      method: 'POST', csrf: true, body: {}, timeoutMs: 15, expectedAuthRevision: getAuthRevision(),
    }), { name: 'TimeoutError' })
    pending.resolve({ detail: 'CSRF failed' })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(calls.filter(path => path.includes('/connect/')).length, 1)
  } finally { globalThis.fetch = originalFetch }
})

test('account profile and old cached profiles never remain in local storage', async () => {
  const settings = await import('../src/lib/localSettings.js')
  clearAuthenticatedSession()
  state.clear()
  state.set('kakshya:user-settings:v1', JSON.stringify({
    'account:old': {profile: {name: 'Old Private Name', email: 'old@example.test', phone: '5550100'}, preferences: {live: {cameraOn: true}}},
  }))
  acceptServerIdentity({id: 'verified-user', name: 'Private Name', email: 'private@example.test', phone: '5550101', institution: 'Private College'})
  settings.savePreferences('account', {live: {cameraOn: true}})
  assert.equal(settings.getUserProfile('account').email, 'private@example.test')
  const stored = state.get('kakshya:user-settings:v1')
  for (const value of ['Private Name', 'private@example.test', '5550101', 'Private College', 'old@example.test', '5550100']) {
    assert.ok(!stored.includes(value), 'private value persisted')
  }
  clearAuthenticatedSession()
  assert.equal(settings.getUserProfile('account').email, '')
  assert.equal(JSON.parse(state.get('kakshya:user-settings:v1'))['account:verified-user'].preferences.live.cameraOn, true)
})
