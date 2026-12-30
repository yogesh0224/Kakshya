import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  GOOGLE_CALLBACK_PATH, googleAuthorizationUrl, readGoogleCallback, createGoogleCallbackFlow,
} from '../src/lib/googleAuthFlow.js'

const origin = 'http://localhost:5173'
const state = 'a'.repeat(43)
const nonce = 'b'.repeat(43)
const pkce = 'c'.repeat(43)
const code = '4/synthetic-code'
const start = () => {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  for (const [k, v] of Object.entries({
    client_id: 'test.apps.googleusercontent.com', redirect_uri: origin + GOOGLE_CALLBACK_PATH,
    response_type: 'code', scope: 'openid email', state, nonce,
    code_challenge: pkce, code_challenge_method: 'S256', prompt: 'select_account',
  })) url.searchParams.set(k, v)
  return url
}
const modify = (key, value) => { const url = start(); url.searchParams.set(key, value); return url.href }

test('allow only the exact Google endpoint, callback and limited scopes', () => {
  assert.equal(googleAuthorizationUrl(start().href, origin), start().href)
  for (const url of [
    start().href.replace('accounts.google.com', 'evil.example'),
    start().href.replace('https:', 'http:'),
    start().href.replace('/o/oauth2/v2/auth', '/wrong'),
    start().href.replace('accounts.google.com', 'attacker@accounts.google.com'),
    start().href + '#secret',
    modify('redirect_uri', 'https://evil.example/auth/google/callback'),
    modify('scope', 'openid email https://www.googleapis.com/auth/drive'),
    modify('code_challenge_method', 'plain'),
    modify('state', 'short'),
    start().href + '&redirect_uri=https://evil.example',
    start().href + '&access_type=offline',
    null,
  ]) assert.equal(googleAuthorizationUrl(url, origin), null)
})

test('callback accepts one bounded opaque code and a generated state', () => {
  assert.deepEqual(readGoogleCallback('?code=' + encodeURIComponent(code) + '&state=' + state), { code, state })
  for (const search of [
    '?code=x&state=short', '?code=x&state=' + state + '&state=' + state,
    '?code=x&code=y&state=' + state, '?code=&state=' + state,
    '?code=%0A&state=' + state, '?code=' + 'z'.repeat(4097) + '&state=' + state,
    '?code=x&error=access_denied&state=' + state,
  ]) assert.equal(readGoogleCallback(search), null)
  assert.deepEqual(readGoogleCallback('?error=access_denied&error_description=untrusted&state=' + state), { code: '', state })
})

test('scrubs secrets before routing and sends a proof only once', async () => {
  const flow = createGoogleCallbackFlow()
  const paths = []
  const browser = {
    location: { pathname: GOOGLE_CALLBACK_PATH, search: '?code=' + encodeURIComponent(code) + '&state=' + state, hash: '#ignored' },
    history: { state: { synthetic: true }, replaceState: (...args) => paths.push(args) },
  }
  assert.equal(flow.capture(browser), true)
  assert.deepEqual(paths, [[{ synthetic: true }, '', GOOGLE_CALLBACK_PATH]])
  let calls = 0
  const send = async proof => {
    ++calls
    assert.deepEqual(proof, { code, state })
    return { ok: true, userId: 'synthetic' }
  }
  const first = flow.complete(send)
  assert.equal(first, flow.complete(send))
  assert.equal((await first).ok, true)
  assert.equal(calls, 1)
})

test('invalid callback and ordinary routes do not send requests or scrub unrelated paths', async () => {
  const flow = createGoogleCallbackFlow()
  assert.equal(flow.capture({ location: { pathname: '/auth/reset-password' }, history: { replaceState: () => assert.fail() } }), false)
  assert.equal((await flow.complete(() => assert.fail())).ok, false)
})

test('failed or cancelled provider completion does not retry', async () => {
  const flow = createGoogleCallbackFlow()
  flow.capture({ location: { pathname: GOOGLE_CALLBACK_PATH, search: '?error=access_denied&state=' + state }, history: { replaceState() {} } })
  let requests = 0
  const send = async proof => { ++requests; assert.equal(proof.code, ''); throw new Error('not signed in') }
  assert.equal((await flow.complete(send)).ok, false)
  assert.equal((await flow.complete(send)).ok, false)
  assert.equal(requests, 1)
})

test('route is public but bootstrap completes before code submission; no local token storage', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/authenticateApi.js', import.meta.url), 'utf8')
  const flow = readFileSync(new URL('../src/lib/googleAuthFlow.js', import.meta.url), 'utf8')
  const page = readFileSync(new URL('../src/pages/GoogleCallbackPage.jsx', import.meta.url), 'utf8')
  const auth = readFileSync(new URL('../src/pages/AuthPages.jsx', import.meta.url), 'utf8')
  assert.ok(app.indexOf('googleCallbackFlow.capture(window)') < app.indexOf('const appRouter = createBrowserRouter'))
  assert.match(app, /path="\/auth\/google\/callback" element=\{<GoogleCallbackPage/)
  assert.match(app, /if \(googleCallbackRoute\) setAuthReady\(false\)/)
  assert.match(api, /requestKakshya\('\/api\/auth\/google\/callback\/', \{[\s\S]*?method: 'POST', csrf: true/)
  assert.match(api, /payload\.email_verified !== true/)
  assert.doesNotMatch(flow + page, /localStorage|sessionStorage|document\.cookie/)
  assert.equal((auth.match(/<GoogleSignInOption /g) || []).length, 2)
})

test('discarded callback proof is never resubmitted', async () => {
  const flow = createGoogleCallbackFlow()
  flow.capture({ location: { pathname: GOOGLE_CALLBACK_PATH, search: '?code=x&state=' + state }, history: { replaceState() {} } })
  flow.discard()
  assert.equal((await flow.complete(() => assert.fail('discarded proof sent'))).ok, false)
})

test('authenticated linking stays separate from login and fences password confirmation', () => {
  const api = readFileSync(new URL('../src/lib/authenticateApi.js', import.meta.url), 'utf8')
  const linked = api.slice(api.indexOf('export async function getGoogleConnectionStatus'), api.indexOf('// Verification success'))
  for (const path of ['link/start/', 'link/callback/', 'link/confirm/', 'disconnect/']) {
    assert.ok(linked.includes("requestKakshya('/api/auth/google/" + path + "', {"))
  }
  assert.doesNotMatch(linked, /acceptServerIdentity|localStorage|sessionStorage/)
  assert.match(linked, /sameConnectionAccount\(userId, revision\)/)
  assert.match(linked, /confirmation_id: confirmationId, password/)
  assert.match(linked, /payload\?\.linked === false/)
  const page = readFileSync(new URL('../src/pages/GoogleCallbackPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /complete\(linking \? finishGoogleConnection : finishGoogleSignIn\)/)
  assert.match(page, /googleCallbackFlow\.discard\(\)/)
})
