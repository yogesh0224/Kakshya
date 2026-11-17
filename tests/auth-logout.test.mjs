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

const { logoutFromKakshya } = await import('../src/lib/authenticateApi.js')
const { getAuthSession, getSessionHint, acceptServerIdentity, clearAuthenticatedSession } = await import('../src/lib/localAuth.js')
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
