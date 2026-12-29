// The callback proof lives only in module memory, never in browser storage.
export const GOOGLE_CALLBACK_PATH = '/auth/google/callback'
const START_ORIGIN = 'https://accounts.google.com'
const START_PATH = '/o/oauth2/v2/auth'
const STATE = /^[A-Za-z0-9_-]{43}$/
const failure = () => ({ ok: false, error: 'Google sign-in could not be completed. Please try again or sign in with your password.' })

export function googleAuthorizationUrl(value, origin) {
  try {
    const url = new URL(value)
    if (url.origin !== START_ORIGIN || url.pathname !== START_PATH || url.username || url.password || url.hash) return null
    const required = {
      redirect_uri: origin + GOOGLE_CALLBACK_PATH,
      response_type: 'code', scope: 'openid email', code_challenge_method: 'S256',
      prompt: 'select_account',
    }
    for (const [key, expected] of Object.entries(required)) {
      if (url.searchParams.getAll(key).length !== 1 || url.searchParams.get(key) !== expected) return null
    }
    for (const key of ['state', 'nonce', 'code_challenge', 'client_id']) {
      if (url.searchParams.getAll(key).length !== 1) return null
      const val = url.searchParams.get(key)
      if (key === 'client_id' ? !/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(val) : !STATE.test(val)) return null
    }
    const permitted = new Set([...Object.keys(required), 'state', 'nonce', 'code_challenge', 'client_id'])
    if ([...url.searchParams.keys()].some(key => !permitted.has(key))) return null
    return url.href
  } catch {
    return null
  }
}

export function readGoogleCallback(search) {
  const params = new URLSearchParams(search)
  if (params.getAll('state').length !== 1 || !STATE.test(params.get('state') || '')) return null
  const state = params.get('state')
  if (params.has('error')) {
    // Consume a genuine cancelled challenge without forwarding Google error text.
    return params.getAll('error').length === 1 && !params.has('code') ? { state, code: '' } : null
  }
  const code = params.get('code')
  if (params.getAll('code').length !== 1 || !code || code.length > 4096 || /[\x00-\x20\x7f]/.test(code)) return null
  return { state, code }
}

// The factory also makes the single-use lifecycle testable without a browser.
export function createGoogleCallbackFlow() {
  let pending = null
  let completion
  return {
    capture(browser) {
      if (browser.location.pathname !== GOOGLE_CALLBACK_PATH) return false
      const { search, hash } = browser.location
      if (search || hash) {
        pending = readGoogleCallback(search)
        // Strip the code, state and any provider error before the router starts.
        browser.history.replaceState(browser.history.state, '', GOOGLE_CALLBACK_PATH)
      }
      return true
    },
    discard() {
      pending = null
      completion = Promise.resolve(failure())
    },
    complete(send) {
      if (!completion) {
        const proof = pending
        pending = null
        // React StrictMode and re-renders must never submit the same code twice.
        completion = proof ? Promise.resolve().then(() => send(proof)).catch(failure) : Promise.resolve(failure())
      }
      return completion
    },
  }
}

export const googleCallbackFlow = createGoogleCallbackFlow()
