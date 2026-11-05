import test from 'node:test'
import assert from 'node:assert/strict'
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
