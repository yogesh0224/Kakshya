import {
  cacheServerAuthSession,
  clearAuthSessionCache,
} from "./localAuth"
import {
  KakshyaApiError,
  kakshyaRequest,
  resetCsrfToken,
} from "./kakshyaApi"

function resultError(error) {
  return {
    ok: false,
    error: error instanceof Error ? error.message : "Kakshya could not complete this request.",
  }
}

export async function refreshDjangoSession() {
  try {
    const user = await kakshyaRequest("/api/auth/me/")
    return { ok: true, session: cacheServerAuthSession(user), user }
  } catch (error) {
    if (error instanceof KakshyaApiError && [401, 403].includes(error.status)) {
      clearAuthSessionCache()
      return { ok: true, session: null, user: null }
    }
    return resultError(error)
  }
}

export async function loginWithDjango({ identifier, password }) {
  try {
    const user = await kakshyaRequest("/api/auth/login/", {
      method: "POST",
      body: { identifier, password },
    })
    resetCsrfToken()
    return { ok: true, user, session: cacheServerAuthSession(user) }
  } catch (error) {
    return resultError(error)
  }
}

export async function registerWithDjango({ name, email, password }) {
  try {
    const user = await kakshyaRequest("/api/auth/register/", {
      method: "POST",
      body: { name, email, password },
    })
    resetCsrfToken()
    return { ok: true, user, session: cacheServerAuthSession(user) }
  } catch (error) {
    return resultError(error)
  }
}

export async function logoutFromDjango() {
  try {
    await kakshyaRequest("/api/auth/logout/", { method: "POST" })
    resetCsrfToken()
    clearAuthSessionCache()
    return { ok: true }
  } catch (error) {
    return resultError(error)
  }
}

export async function requestDjangoPasswordReset({ email }) {
  try {
    await kakshyaRequest("/api/auth/password-reset/", {
      method: "POST",
      body: { email },
    })
    return { ok: true }
  } catch (error) {
    return resultError(error)
  }
}

export async function confirmDjangoPasswordReset({ uid, token, password }) {
  try {
    await kakshyaRequest("/api/auth/password-reset/confirm/", {
      method: "POST",
      body: { uid, token, password },
    })
    return { ok: true }
  } catch (error) {
    return resultError(error)
  }
}
