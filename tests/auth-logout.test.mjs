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
