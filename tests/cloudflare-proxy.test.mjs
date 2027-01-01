import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { onRequest } from '../functions/api/[[path]].js'

test('Cloudflare API proxy pins the configured origin for network-path-like URLs', async () => {
  const originalFetch = globalThis.fetch
  let captured
  globalThis.fetch = async (request) => {
    captured = new URL(request.url)
    return new Response('proxied', { status: 200 })
  }

  try {
    const response = await onRequest({
      request: new Request('https://app.example.test//attacker.example.test/steal?x=1'),
      env: { API_ORIGIN: 'https://api.example.test' },
    })

    assert.equal(response.status, 200)
    assert.equal(captured.origin, 'https://api.example.test')
    assert.equal(captured.pathname, '//attacker.example.test/steal')
    assert.equal(captured.search, '?x=1')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Cloudflare API proxy rejects missing and non-HTTPS upstream configurations', async () => {
  for (const configuredOrigin of ['', 'http://api.example.test', 'https://api.example.test/path']) {
    const response = await onRequest({
      request: new Request('https://app.example.test/api/auth/me/'),
      env: { API_ORIGIN: configuredOrigin },
    })
    assert.equal(response.status, 500)
  }
})

test('proxy strips untrusted identity and never follows an upstream redirect', async () => {
  const originalFetch = globalThis.fetch
  const secret = 'synthetic-edge-secret-0123456789-abcdef'
  globalThis.fetch = async (request, options) => {
    assert.equal(options.cache, 'no-store')
    assert.equal(request.redirect, 'manual')
    assert.equal(request.headers.get('x-kakshya-edge-secret'), secret)
    assert.equal(request.headers.get('x-kakshya-client-ip'), '192.0.2.8')
    assert.equal(request.headers.get('x-forwarded-for'), null)
    assert.equal(request.headers.get('cookie'), 'sessionid=synthetic')
    return new Response(null, {status: 302, headers: {Location: 'https://elsewhere.example.test/'}})
  }
  try {
    const response = await onRequest({
      request: new Request('https://app.example.test/api/auth/me/', {headers: {
        'CF-Connecting-IP': '192.0.2.8', 'X-Forwarded-For': '198.51.100.23',
        'X-Kakshya-Edge-Secret': 'forged', 'X-Kakshya-Client-IP': '198.51.100.23',
        Cookie: 'sessionid=synthetic',
      }}),
      env: {API_ORIGIN: 'https://api.example.test', KAKSHYA_EDGE_SECRET: secret},
    })
    assert.equal(response.status, 502)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  } finally { globalThis.fetch = originalFetch }
})

test('proxy strips caller identity without a configured secret and disables API caching', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (request) => {
    assert.equal(request.headers.get('x-kakshya-edge-secret'), null)
    assert.equal(request.headers.get('x-kakshya-client-ip'), null)
    return new Response('ok', {headers: {'Cache-Control': 'public, max-age=3600'}})
  }
  try {
    const response = await onRequest({
      request: new Request('https://app.example.test/api/auth/me/', {headers: {
        'X-Kakshya-Edge-Secret': 'forged', 'X-Kakshya-Client-IP': '192.0.2.8',
      }}),
      env: {API_ORIGIN: 'https://api.example.test'},
    })
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  } finally { globalThis.fetch = originalFetch }
})

test('same upstream API redirects stay on the browser origin', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(null, {status: 301, headers: {
    Location: 'https://api.example.test/api/auth/me/',
  }})
  try {
    const response = await onRequest({
      request: new Request('https://app.example.test/api/auth/me'),
      env: {API_ORIGIN: 'https://api.example.test'},
    })
    assert.equal(response.status, 301)
    assert.equal(response.headers.get('location'), '/api/auth/me/')
  } finally { globalThis.fetch = originalFetch }
})

test('proxy and static frontend reject framing and private API caching', async () => {
  const error = await onRequest({
    request: new Request('https://app.example.test/api/auth/me/'),
    env: {},
  })
  for (const [key, value] of [
    ['cache-control', 'private, no-store'], ['pragma', 'no-cache'],
    ['x-content-type-options', 'nosniff'], ['x-frame-options', 'DENY'],
  ]) assert.equal(error.headers.get(key), value)
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('ok', {headers: {'X-Frame-Options': 'SAMEORIGIN'}})
  try {
    const response = await onRequest({
      request: new Request('https://app.example.test/api/auth/me/'),
      env: { API_ORIGIN: 'https://api.example.test' },
    })
    assert.equal(response.headers.get('x-frame-options'), 'DENY')
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  } finally { globalThis.fetch = originalFetch }
  const staticHeaders = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  assert.match(staticHeaders, /frame-ancestors 'none'/)
  assert.match(staticHeaders, /X-Frame-Options: DENY/)
  assert.match(staticHeaders, /Referrer-Policy: same-origin/)
})


test('proxy preserves only verified inline PDF framing on material paths', async () => {
  const originalFetch = globalThis.fetch
  const id = '12345678-1234-1234-1234-123456789abc'
  const inlineHeaders = {
    'X-Frame-Options': 'SAMEORIGIN', 'Content-Type': 'application/pdf',
    'Content-Disposition': 'inline; filename="lesson.pdf"',
  }
  try {
    for (const [path, status, headers, expected] of [
      ['/api/resources/' + id + '/file/', 200, inlineHeaders, 'SAMEORIGIN'],
      ['/api/institutions/' + id + '/memories/' + id + '/resources/' + id + '/rendered/', 200, inlineHeaders, 'SAMEORIGIN'],
      ['/api/classroom-access/independent/' + id + '/teaching/materials/' + id + '/file/', 200, inlineHeaders, 'SAMEORIGIN'],
      ['/api/classroom-access/shifts/' + id + '/teaching/materials/' + id + '/rendered/', 206, inlineHeaders, 'SAMEORIGIN'],
      ['/api/auth/me/', 200, inlineHeaders, 'DENY'],
      ['/api/resources/' + id + '/file/', 403, inlineHeaders, 'DENY'],
      ['/api/resources/' + id + '/file/', 200, {...inlineHeaders, 'Content-Type': 'text/html'}, 'DENY'],
      ['/api/resources/' + id + '/file/', 200, {...inlineHeaders, 'Content-Disposition': 'attachment; filename="lesson.pdf"'}, 'DENY'],
      ['/api/resources/' + id + '/file/', 200, {...inlineHeaders, 'X-Frame-Options': 'DENY'}, 'DENY'],
    ]) {
      globalThis.fetch = async () => new Response('synthetic', {status, headers})
      const response = await onRequest({
        request: new Request('https://app.example.test' + path),
        env: {API_ORIGIN: 'https://api.example.test'},
      })
      assert.equal(response.headers.get('x-frame-options'), expected, path)
      assert.equal(response.headers.get('cache-control'), 'private, no-store')
    }
  } finally { globalThis.fetch = originalFetch }
})


test('static content keeps low-risk enforced rules separate from the candidate CSP', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  const enforced = headers.match(/^\s*Content-Security-Policy: (.+)$/m)?.[1]
  const candidate = headers.match(/^\s*Content-Security-Policy-Report-Only: (.+)$/m)?.[1]
  assert.ok(enforced)
  assert.ok(candidate)
  assert.match(enforced, /frame-ancestors 'none'/)
  assert.match(enforced, /base-uri 'self'/)
  assert.match(enforced, /object-src 'none'/)
  assert.match(enforced, /form-action 'self'/)
  const directives = Object.fromEntries(candidate.split(';').map(value => {
    const [name, ...sources] = value.trim().split(/\s+/)
    return [name, sources]
  }))
  for (const key of ['default-src', 'script-src', 'connect-src', 'form-action', 'base-uri']) {
    assert.deepEqual(directives[key], ["'self'"], key)
  }
  for (const key of ['object-src', 'frame-src', 'frame-ancestors']) {
    assert.deepEqual(directives[key], ["'none'"], key)
  }
  assert.deepEqual(directives['worker-src'], ["'self'", 'blob:'])
  assert.deepEqual(directives['style-src'], ["'self'", "'unsafe-inline'"])
  assert.doesNotMatch(directives['script-src'].join(' '), /unsafe-inline|unsafe-eval|\*/)
  assert.doesNotMatch(candidate, /report-uri|report-to/, 'No collection endpoint configured')
  const config = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8')
  assert.match(config, /process\.env\.KAKSHYA_CSP_VERIFY !== '1'/)
  assert.match(config, /preview: \{ headers: cspVerificationHeaders\(\) \}/)
})

test('sign-in body limit checks streamed bytes before forwarding and preserves other uploads', async () => {
  const originalFetch = globalThis.fetch
  const forwarded = []
  const send = (body, path = '/api/auth/login/', headers = {}) => onRequest({
    request: new Request('https://app.example.test' + path, {method: 'POST', body, headers, duplex: 'half'}),
    env: {API_ORIGIN: 'https://api.example.test'},
  })
  globalThis.fetch = async req => {
    forwarded.push(await req.text())
    return new Response('ok')
  }
  try {
    const full = 'a'.repeat(16384)
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(16000))
        controller.enqueue(new Uint8Array(385))
        controller.close()
      },
    })
    const rejected = await send(stream)
    assert.equal(rejected.status, 413)
    assert.equal(rejected.headers.get('Cache-Control'), 'private, no-store')
    assert.equal((await send('short', undefined, {'Content-Length': '16385'})).status, 413)
    assert.deepEqual(forwarded, [])
    assert.equal((await send(full)).status, 200)
    assert.equal((await send(full + 'x', '/api/library/assets/')).status, 200)
    assert.deepEqual(forwarded, [full, full + 'x'])
  } finally {
    globalThis.fetch = originalFetch
  }
})
