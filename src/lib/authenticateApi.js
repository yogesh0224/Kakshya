import { acceptServerIdentity, clearAuthenticatedSession, getAuthRevision, getAuthSession } from './localAuth'

let csrfToken = ''
const API_BASE_URL = (import.meta.env?.VITE_API_URL || '').replace(/\/+$/, '')

function apiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`
}

function errorMessage(payload, fallback) {
  const detail = payload?.detail
  if (Array.isArray(detail)) return detail.join(' ')
  if (typeof detail === 'string' && detail.trim()) return detail
  return fallback
}

async function readPayload(response) {
  if (response.status === 204) return null
  try {
    return await response.json()
  } catch {
    return null
  }
}

function assertAuthRevision(expected) {
  if (expected !== undefined && expected !== getAuthRevision()) {
    const error = new Error('Account verification changed. Refresh before trying again.')
    error.name = 'AuthRevisionChanged'
    throw error
  }
}

async function ensureCsrfToken(expectedAuthRevision, signal, assertActive) {
  assertActive(); assertAuthRevision(expectedAuthRevision)
  if (csrfToken) return csrfToken

  const response = await fetch(apiUrl('/api/auth/csrf/'), {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' }, ...(signal ? { signal } : {}),
  })
  const payload = await readPayload(response)
  assertActive()

  if (!response.ok || !payload?.csrfToken) {
    throw new Error(errorMessage(payload, 'Kakshya could not establish a secure session.'))
  }

  assertAuthRevision(expectedAuthRevision)
  csrfToken = payload.csrfToken
  return csrfToken
}

function isCsrfFailure(response, payload) {
  return (
    response.status === 403 &&
    typeof payload?.detail === 'string' &&
    payload.detail.toLowerCase().includes('csrf')
  )
}

async function performKakshyaRequest(path, { method, body, csrf, expectedAuthRevision, signal, assertActive }) {
  assertActive(); assertAuthRevision(expectedAuthRevision)
  const headers = { Accept: 'application/json' }
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData

  if (body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json'
  }

  if (csrf) {
    headers['X-CSRFToken'] = await ensureCsrfToken(expectedAuthRevision, signal, assertActive)
  }
  // Cookies are attached at dispatch, not when the caller chose the action.
  assertActive(); assertAuthRevision(expectedAuthRevision)
  const response = await fetch(apiUrl(path), {
    method, credentials: 'include', headers,
    ...(signal ? { signal } : {}),
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  })
  const payload = await readPayload(response)
  assertActive(); assertAuthRevision(expectedAuthRevision)
  return { response, payload }
}

export async function requestKakshya(path, { method = 'GET', body, csrf = false, timeoutMs = 0, expectedAuthRevision } = {}) {
  // One budget for CSRF, response parsing and the sole confirmed CSRF
  // rejection retry. A timeout never retries an uncertain write.
  const controller = timeoutMs ? new AbortController() : null
  const signal = controller?.signal
  const timeoutError = () => Object.assign(new Error('Kakshya request timed out.'), { name: 'TimeoutError' })
  const assertActive = () => { if (signal?.aborted) throw timeoutError() }
  let timer
  const deadline = controller ? new Promise((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(timeoutError()) }, timeoutMs)
  }) : null
  const options = { method, body, csrf, expectedAuthRevision, signal, assertActive }
  const perform = async () => {
    let result = await performKakshyaRequest(path, options)
    assertActive(); assertAuthRevision(expectedAuthRevision)
    if (csrf && isCsrfFailure(result.response, result.payload)) {
      csrfToken = ''
      result = await performKakshyaRequest(path, options)
      assertActive(); assertAuthRevision(expectedAuthRevision)
    }
    return result
  }
  try {
    return await (deadline ? Promise.race([perform(), deadline]) : perform())
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

export async function hydrateAuthentication() {
  const revision = getAuthRevision()
  const superseded = () => {
    const session = getAuthSession()
    return { ok: Boolean(session), authenticated: Boolean(session), session, superseded: true }
  }
  try {
    const { response, payload } = await requestKakshya('/api/auth/me/', { timeoutMs: 5000 })
    // A late success or denial must not publish over a newer identity or logout.
    if (revision !== getAuthRevision()) return superseded()
    if (response.status === 401 || response.status === 403 || (response.ok && !payload?.id)) {
      clearAuthenticatedSession()
      return { ok: false, authenticated: false }
    }
    if (!response.ok) {
      // A slow or failing backend does not prove that the cookie expired.
      // Keep the local account and show an explicit Retry verification state.
      return { ok: false, authenticated: false, unavailable: true }
    }

    const session = acceptServerIdentity(payload)
    return { ok: true, authenticated: true, session }
  } catch {
    if (revision !== getAuthRevision()) return superseded()
    return { ok: false, authenticated: false, unavailable: true }
  }
}

export async function loginWithKakshya({ identifier, password }) {
  try {
    const { response, payload } = await requestKakshya('/api/auth/login/', {
      method: 'POST',
      csrf: true,
      body: { identifier, password },
    })

    if (!response.ok) {
      return {
        ok: false,
        error: errorMessage(payload, 'Email, username or password is incorrect.'),
        verificationRequired: payload?.code === 'email_verification_required',
      }
    }

    csrfToken = ''
    return { ok: true, session: acceptServerIdentity(payload) }
  } catch {
    return {
      ok: false,
      error: 'Kakshya could not reach the authentication service. Check that the backend is running and try again.',
    }
  }
}

// Verification success requires a recognizable JSON receipt, not just 2xx.
// A misrouted proxy/SPA can otherwise render a false "Email verified" screen.
function verificationReceipt(response, payload, expectedStatus) {
  return response.ok && response.status === expectedStatus &&
    typeof payload?.detail === 'string' && Boolean(payload.detail.trim())
}

export async function registerWithKakshya({ name, email, password }) {
  try {
    const { response, payload } = await requestKakshya('/api/auth/register/', {
      method: 'POST',
      csrf: true,
      body: { name, email, password },
    })

    if (!response.ok) {
      return {
        ok: false,
        error: errorMessage(payload, 'Kakshya could not create this account.'),
      }
    }

    if (!verificationReceipt(response, payload, 202)) {
      return { ok: false, error: 'Signup returned an unexpected response. Check the authentication service.' }
    }
    // Signup intentionally does not establish a session. Email must be proven.
    return { ok: true, verificationRequired: true }
  } catch {
    return {
      ok: false,
      error: 'Kakshya could not reach the authentication service. Check that the backend is running and try again.',
    }
  }
}

export async function resendKakshyaEmailVerification({ email = '' } = {}) {
  try {
    const { response, payload } = await requestKakshya('/api/auth/verification/resend/', {
      method: 'POST', csrf: true, body: { email },
    })
    const ok = verificationReceipt(response, payload, 200)
    return { ok, error: ok ? '' : errorMessage(response.ok ? null : payload, 'Could not confirm the verification email request.') }
  } catch {
    return { ok: false, error: 'Cannot reach Django to request a verification link.' }
  }
}

export async function confirmKakshyaEmailVerification(token) {
  try {
    const { response, payload } = await requestKakshya('/api/auth/verification/confirm/', {
      method: 'POST', csrf: true, body: { token },
    })
    const ok = verificationReceipt(response, payload, 200)
    return {
      ok,
      error: ok ? '' : errorMessage(response.ok ? null : payload, 'Email verification could not be confirmed.'),
      ...(ok && typeof payload?.email === 'string' ? { email: payload.email } : {}),
    }
  } catch {
    return { ok: false, error: 'Cannot reach Django. Please retry your verification link.' }
  }
}

export async function requestKakshyaPasswordReset({ email }) {
  try {
    const { response, payload } = await requestKakshya('/api/auth/password-reset/', {
      method: 'POST',
      csrf: true,
      body: { email },
    })

    if (!response.ok) {
      return {
        ok: false,
        error: errorMessage(payload, 'Kakshya could not request a password reset.'),
      }
    }

    return { ok: true }
  } catch {
    return {
      ok: false,
      error: 'Kakshya could not reach the authentication service. Try again.',
    }
  }
}

export async function confirmKakshyaPasswordReset({ uid, token, password }) {
  try {
    const { response, payload } = await requestKakshya('/api/auth/password-reset/confirm/', {
      method: 'POST',
      csrf: true,
      body: { uid, token, password },
    })

    if (!response.ok) {
      return {
        ok: false,
        error: errorMessage(payload, 'Kakshya could not reset this password.'),
      }
    }

    csrfToken = ''
    clearAuthenticatedSession()
    return { ok: true }
  } catch {
    return {
      ok: false,
      error: 'Kakshya could not reach the authentication service. Try again.',
    }
  }
}

export async function changeKakshyaPassword({ currentPassword, newPassword }) {
  try {
    const { response, payload } = await requestKakshya('/api/auth/change-password/', {
      method: 'POST',
      csrf: true,
      body: {
        current_password: currentPassword,
        new_password: newPassword,
      },
    })

    if (!response.ok) {
      return {
        ok: false,
        error: errorMessage(payload, 'Kakshya could not change this password.'),
      }
    }

    return { ok: true, session: acceptServerIdentity(payload) }
  } catch {
    return {
      ok: false,
      error: 'Kakshya could not reach the authentication service. Try again.',
    }
  }
}

export async function logoutFromKakshya() {
  try {
    const { response, payload } = await requestKakshya('/api/auth/logout/', {
      method: 'POST',
      csrf: true,
      timeoutMs: 12000,
    })
    if (!response.ok) {
      return {
        ok: false,
        error: errorMessage(payload, 'Could not confirm sign-out. Please retry.'),
      }
    }
    // Clear the browser identity only once Django has revoked the session.
    clearAuthenticatedSession()
    csrfToken = ''
    return { ok: true }
  } catch {
    return { ok: false, error: 'Could not reach Kakshya to sign out. Please retry.' }
  }
}

export async function updateKakshyaProfile({ name, email, phone, institution, currentPassword = '' }) {
  try {
    const { response, payload } = await requestKakshya('/api/auth/me/', {
      method: 'PATCH', csrf: true,
      body: {
        name, email, phone, institution,
        ...(currentPassword ? { current_password: currentPassword } : {}),
      },
    })
    if (!response.ok || !payload?.id) {
      return {
        ok: false, field: payload?.field || '',
        error: errorMessage(payload, 'Your profile could not be saved.'),
      }
    }
    return { ok: true, session: acceptServerIdentity(payload) }
  } catch {
    return { ok: false, error: 'Cannot reach Django. Your changes were not saved; please retry.' }
  }
}
