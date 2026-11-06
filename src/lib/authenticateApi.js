import { acceptServerIdentity, clearAuthenticatedSession } from './localAuth'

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

async function ensureCsrfToken() {
  if (csrfToken) return csrfToken

  const response = await fetch(apiUrl('/api/auth/csrf/'), {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })
  const payload = await readPayload(response)

  if (!response.ok || !payload?.csrfToken) {
    throw new Error(errorMessage(payload, 'Kakshya could not establish a secure session.'))
  }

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

async function performKakshyaRequest(path, { method, body, csrf, timeoutMs }) {
  const headers = { Accept: 'application/json' }
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData

  if (body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json'
  }

  if (csrf) {
    headers['X-CSRFToken'] = await ensureCsrfToken()
  }

  const controller = timeoutMs ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetch(apiUrl(path), {
      method,
      credentials: 'include',
      headers,
      ...(controller ? { signal: controller.signal } : {}),
      body:
        body === undefined
          ? undefined
          : isFormData
            ? body
            : JSON.stringify(body),
    })
    const payload = await readPayload(response)
    return { response, payload }
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

export async function requestKakshya(path, { method = 'GET', body, csrf = false, timeoutMs = 0 } = {}) {
  let result = await performKakshyaRequest(path, { method, body, csrf, timeoutMs })

  if (csrf && isCsrfFailure(result.response, result.payload)) {
    csrfToken = ''
    result = await performKakshyaRequest(path, { method, body, csrf, timeoutMs })
  }

  return result
}

export async function hydrateAuthentication() {
  try {
    const { response, payload } = await requestKakshya('/api/auth/me/', { timeoutMs: 5000 })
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
    return { ok: response.ok, error: response.ok ? '' : errorMessage(payload, 'Could not send verification email.') }
  } catch {
    return { ok: false, error: 'Cannot reach Django to request a verification link.' }
  }
}

export async function confirmKakshyaEmailVerification(token) {
  try {
    const { response, payload } = await requestKakshya('/api/auth/verification/confirm/', {
      method: 'POST', csrf: true, body: { token },
    })
    return {
      ok: response.ok,
      error: response.ok ? '' : errorMessage(payload, 'Email verification failed.'),
      ...(response.ok && typeof payload?.email === 'string' ? { email: payload.email } : {}),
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
