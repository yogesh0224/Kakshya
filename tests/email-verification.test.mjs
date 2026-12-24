import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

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
  constructor(type, options = {}) { this.type = type; this.detail = options.detail }
}

const {
  registerWithKakshya, resendKakshyaEmailVerification, confirmKakshyaEmailVerification,
  loginWithKakshya,
} = await import('../src/lib/authenticateApi.js')
const { acceptServerIdentity, getAuthSession, clearAuthenticatedSession } = await import('../src/lib/localAuth.js')
const originalFetch = globalThis.fetch

// Tests share the module's in-memory verified identity, not just localStorage.
// Reset both between tests so one authenticated scenario cannot affect the next.
beforeEach(() => {
  clearAuthenticatedSession()
  state.clear()
})

function jsonResponse(value, status) {
  return new Response(JSON.stringify(value), {
    status, headers: { 'Content-Type': 'application/json' },
  })
}

test('email sign-up, resend and verification never create a browser session', async () => {
  state.clear()
  const called = []
  globalThis.fetch = async (url, opts = {}) => {
    called.push({ url, body: opts.body ? JSON.parse(opts.body) : null })
    if (url === '/api/auth/csrf/') return jsonResponse({ csrfToken: 'local-csrf' }, 200)
    if (url === '/api/auth/register/') return jsonResponse({ detail: 'Check email.' }, 202)
    if (url === '/api/auth/verification/resend/') return jsonResponse({ detail: 'Check email.' }, 200)
    if (url === '/api/auth/verification/confirm/') return jsonResponse({ detail: 'Verified.' }, 200)
    throw new Error('unexpected request ' + url)
  }
  try {
    const registration = await registerWithKakshya({
      name: 'New Learner', email: 'learner@example.test', password: 'Strong-Pass-71!',
    })
    assert.deepEqual(registration, { ok: true, verificationRequired: true })
    assert.equal(getAuthSession(), null)

    const resend = await resendKakshyaEmailVerification({ email: 'learner@example.test' })
    assert.deepEqual(resend, { ok: true, error: '' })

    const confirmed = await confirmKakshyaEmailVerification('signed-local-token')
    assert.deepEqual(confirmed, { ok: true, error: '' })
    assert.equal(getAuthSession(), null)
    assert.deepEqual(called.filter((x) => x.url.startsWith('/api/auth/') && x.body).map((x) => x.url), [
      '/api/auth/register/', '/api/auth/verification/resend/', '/api/auth/verification/confirm/',
    ])
    assert.equal(called.at(-1).body.token, 'signed-local-token')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('pending login is not accepted; verified-email flag follows Django truth', async () => {
  state.clear()
  globalThis.fetch = async (url) => {
    if (url === '/api/auth/login/') return jsonResponse({
      detail: 'Verify your email before signing in.', code: 'email_verification_required',
    }, 403)
    if (url === '/api/auth/csrf/') return jsonResponse({ csrfToken: 'local-csrf' }, 200)
    throw new Error('unexpected request ' + url)
  }
  try {
    const denied = await loginWithKakshya({ identifier: 'learner@example.test', password: 'correct' })
    assert.equal(denied.ok, false)
    assert.equal(denied.verificationRequired, true)
    assert.equal(getAuthSession(), null)

    const unverifiedLegacy = acceptServerIdentity({ id: 'legacy', email: 'legacy@example.test' })
    assert.equal(unverifiedLegacy.emailVerified, false)
    assert.equal(getAuthSession()?.emailVerified, false)
    const verified = acceptServerIdentity({
      id: 'verified', email: 'verified@example.test', email_verified: true,
      pending_email: 'new@example.test',
    })
    assert.equal(verified.emailVerified, true)
    assert.equal(verified.pendingEmail, 'new@example.test')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('concept B verification UI preserves Kakshya theme, navigation and neutral resend', () => {
  const pages = readFileSync(new URL('../src/pages/AuthPages.jsx', import.meta.url), 'utf8')
  const layout = readFileSync(new URL('../src/components/VerificationLayout.jsx', import.meta.url), 'utf8')
  const checkPage = pages.slice(
    pages.indexOf('export function CheckEmailPage()'),
    pages.indexOf('export function VerifyEmailPage()'),
  )
  const verifyPage = pages.slice(
    pages.indexOf('export function VerifyEmailPage()'),
    pages.indexOf('export function ManagedPasswordChangePage()'),
  )

  // Concept B uses the actual Kakshya design system rather than new colors.
  assert.ok(layout.includes('max-w-[474px]'))
  assert.ok(layout.includes('<BrandMark />'))
  assert.ok(layout.includes('bg-canvas'))
  assert.ok(layout.includes('font-sans'))
  assert.ok(layout.includes('text-ink'))
  assert.ok(layout.includes('bg-brand'))
  assert.ok(layout.includes('border-line'))
  assert.ok(layout.includes('Step ${stage} of 3'))
  assert.ok(!layout.includes('HeroIcon'))
  assert.ok(!layout.includes('blur-[110px]'))

  // Pending signup explains that only the email link confirms ownership.
  assert.ok(checkPage.includes('<VerificationLayout'))
  assert.ok(checkPage.includes('title="Check your email"'))
  assert.ok(checkPage.includes('Verification address'))
  assert.ok(checkPage.includes('Only the email link confirms your address.'))
  assert.ok(!checkPage.includes("I've verified my email"))
  assert.ok(checkPage.includes('to="/auth/login"'))
  assert.ok(checkPage.includes('to="/auth/forgot-password"'))
  assert.ok(checkPage.includes('state={{ email: validEmail ? displayEmail'))
  assert.ok(!checkPage.includes('confirmKakshyaEmailVerification('))
  assert.ok(checkPage.includes('Resend email'))
  assert.ok(checkPage.includes('aria-expanded={showResend}'))
  assert.ok(checkPage.includes('hidden={!showResend}'))
  assert.ok(checkPage.includes('resendKakshyaEmailVerification({ email: email.trim().toLowerCase() })'))
  assert.ok(checkPage.includes('If this address still needs verification'))
  assert.ok(checkPage.includes('to="/auth/register"'))
  assert.ok(!checkPage.includes('Django terminal'))
  assert.ok(!checkPage.includes('inboxForEmail'))
  assert.ok(!checkPage.includes('Open your inbox'))

  // Keep signed fragment tokens, strict single-use API and login prefill.
  assert.ok(verifyPage.includes('window.location.hash'))
  assert.ok(verifyPage.includes('window.history.replaceState'))
  assert.ok(verifyPage.includes('confirmKakshyaEmailVerification(token)'))
  assert.ok(verifyPage.includes("state.status === 'success'"))
  assert.ok(verifyPage.includes("state.status === 'error'"))
  assert.ok(verifyPage.includes('stage={success ? 3 : 2}'))
  assert.ok(verifyPage.includes('to="/auth/check-email"'))
  assert.ok(verifyPage.includes("signedIn ? 'Return to settings' : 'Continue to sign in'"))
  assert.ok(verifyPage.includes('state={!signedIn && state.email ? { email: state.email } : undefined}'))
  assert.ok(pages.includes("typeof location.state?.email === 'string' ? location.state.email : ''"))
})

test('only recognized mailbox providers get safe direct inbox links', async () => {
  const { inboxForEmail } = await import('../src/lib/emailInbox.js')
  assert.equal(inboxForEmail(' Student+lesson@GMAIL.COM ').label, 'Open Gmail')
  assert.equal(inboxForEmail('teacher@outlook.com').label, 'Open Outlook')
  assert.equal(inboxForEmail('student@yahoo.com').label, 'Open Yahoo Mail')
  assert.equal(inboxForEmail('student@xavier.edu.np'), null)
  assert.equal(inboxForEmail('test@gmail.com.attacker.invalid'), null)
  assert.equal(inboxForEmail('a@@gmail.com'), null)
  assert.equal(inboxForEmail('not-an-address'), null)
  assert.equal(inboxForEmail(null), null)
})

test('successful email confirmation carries verified address for sign-in prefill', async () => {
  state.clear()
  globalThis.fetch = async (url) => {
    if (url === '/api/auth/csrf/') return jsonResponse({ csrfToken: 'local-csrf' }, 200)
    if (url === '/api/auth/verification/confirm/') {
      return jsonResponse({ detail: 'Email verified.', email: 'student@example.test' }, 200)
    }
    throw new Error('Unexpected request ' + url)
  }
  try {
    const confirmed = await confirmKakshyaEmailVerification('signed-local-token')
    assert.deepEqual(confirmed, { ok: true, error: '', email: 'student@example.test' })
    assert.equal(getAuthSession(), null)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('verification actions reject proxy HTML, empty JSON and unexpected success status', async () => {
  for (const reply of [
    () => new Response('<html>SPA fallback</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    () => jsonResponse({}, 200),
    () => jsonResponse({ detail: 'Unexpected' }, 201),
  ]) {
    globalThis.fetch = async (url) => {
      if (url === '/api/auth/csrf/') return jsonResponse({ csrfToken: 'local-csrf' }, 200)
      return reply()
    }
    try {
      assert.equal((await registerWithKakshya({ name: 'Learner', email: 'learner@example.test', password: 'test' })).ok, false)
      assert.equal((await resendKakshyaEmailVerification({ email: 'learner@example.test' })).ok, false)
      assert.equal((await confirmKakshyaEmailVerification('test-token')).ok, false)
      assert.equal(getAuthSession(), null)
    } finally {
      globalThis.fetch = originalFetch
    }
  }
})


test('password reset links support fragments and legacy queries without mixing secrets', async () => {
  const { readPasswordResetProof, scrubPasswordResetUrl } = await import('../src/lib/authFormValidation.js')
  assert.deepEqual(readPasswordResetProof({hash:'#uid=abc&token=secret'}), {uid:'abc',token:'secret'})
  assert.deepEqual(readPasswordResetProof({search:'?uid=old&token=legacy'}), {uid:'old',token:'legacy'})
  assert.deepEqual(readPasswordResetProof({hash:'#uid=new',search:'?uid=old&token=legacy'}), {uid:'new',token:''})
  assert.equal(scrubPasswordResetUrl('https://kakshyaa.com/auth/reset-password?uid=old&token=legacy&lang=en#uid=abc&token=secret'), '/auth/reset-password?lang=en')
  assert.equal(scrubPasswordResetUrl('https://kakshyaa.com/auth/reset-password?lang=en#section'), null)
  const page = readFileSync(new URL('../src/pages/AuthPages.jsx', import.meta.url), 'utf8')
  assert.match(page, /useState\(\(\) => readPasswordResetProof\(location\)\)/)
  assert.match(page, /window.history.replaceState\(window.history.state, '', safeUrl\)/)
})
