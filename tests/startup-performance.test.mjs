import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isPublicStartupPath } from '../src/lib/startupRoutes.js'

test('public entry points do not need Django; private paths do', () => {
  for (const path of ['/', '/auth', '/auth/login', '/auth/login/', '/auth/register', '/auth/forgot-password', '/auth/reset-password']) {
    assert.equal(isPublicStartupPath(path), true, path)
  }
  for (const path of ['/app', '/classes', '/join', '/join/ABC123', '/auth/change-password', '/admin']) {
    assert.equal(isPublicStartupPath(path), false, path)
  }
})

test('root router imports workspace and public pages lazily', () => {
  const source = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(source, /lazy\(\(\) => import\('\.\/PrivateApp'\)\)/)
  assert.match(source, /lazy\(\(\) => import\('\.\/PublicApp'\)\)/)
  assert.doesNotMatch(source, /from ['"]\.\/pages\/|from ['"]\.\/lib\/authenticateApi/)
})

test('external stylesheet no longer blocks the first paint', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/)
})

function mockDom() {
  const storage = new Map()
  globalThis.window = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
    dispatchEvent() {},
  }
  globalThis.document = { documentElement: { lang: 'en', dataset: {} } }
  globalThis.CustomEvent ||= class {
    constructor(type, options = {}) {
      this.type = type
      this.detail = options.detail
    }
  }
}

test('StrictMode session verification shares one in-flight fetch', async () => {
  mockDom()
  const { hydrateAuthentication } = await import('../src/lib/authenticateApi.js')
  const originalFetch = globalThis.fetch
  let count = 0
  let settle
  globalThis.fetch = () => {
    count += 1
    return new Promise((resolve) => { settle = resolve })
  }
  try {
    const a = hydrateAuthentication()
    const b = hydrateAuthentication()
    assert.strictEqual(a, b)
    assert.equal(count, 1)
    settle({ status: 401, ok: false, json: async () => ({}) })
    const [first, second] = await Promise.all([a, b])
    assert.equal(first.authenticated, false)
    assert.equal(second.authenticated, false)
  } finally {
    globalThis.fetch = originalFetch
  }
})
