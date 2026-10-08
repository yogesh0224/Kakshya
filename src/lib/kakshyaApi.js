let csrfToken = ""

export class KakshyaApiError extends Error {
  constructor(message, { status = 0, payload = null } = {}) {
    super(message)
    this.name = "KakshyaApiError"
    this.status = status
    this.payload = payload
  }
}

function apiUrl(path) {
  const origin = String(import.meta.env.VITE_API_ORIGIN || "").replace(/\/$/, "")
  return origin + path
}

function detailMessage(payload, fallback) {
  if (Array.isArray(payload?.detail)) return payload.detail.join(" ")
  if (typeof payload?.detail === "string") return payload.detail

  if (payload && typeof payload === "object") {
    const first = Object.values(payload).flat().find(Boolean)
    if (first) return String(first)
  }

  return fallback
}

async function parsePayload(response) {
  if (response.status === 204) return null
  const type = response.headers.get("content-type") || ""
  if (type.includes("application/json")) return response.json()
  const text = await response.text()
  return text ? { detail: text } : null
}

export function resetCsrfToken() {
  csrfToken = ""
}

export async function ensureCsrfToken() {
  if (csrfToken) return csrfToken

  const response = await fetch(apiUrl("/api/auth/csrf/"), {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
  })
  const payload = await parsePayload(response)

  if (!response.ok || !payload?.csrfToken) {
    throw new KakshyaApiError(
      detailMessage(payload, "Kakshya could not establish a secure session."),
      { status: response.status, payload },
    )
  }

  csrfToken = payload.csrfToken
  return csrfToken
}

export async function kakshyaRequest(path, {
  method = "GET",
  body,
  headers = {},
} = {}) {
  const upperMethod = method.toUpperCase()
  const unsafe = !["GET", "HEAD", "OPTIONS"].includes(upperMethod)
  const requestHeaders = {
    Accept: "application/json",
    ...headers,
  }

  if (body !== undefined) requestHeaders["Content-Type"] = "application/json"
  if (unsafe) requestHeaders["X-CSRFToken"] = await ensureCsrfToken()

  let response
  try {
    response = await fetch(apiUrl(path), {
      method: upperMethod,
      credentials: "include",
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new KakshyaApiError(
      "Kakshya could not reach the server. Check that the backend is running and try again.",
    )
  }

  const payload = await parsePayload(response)
  if (!response.ok) {
    throw new KakshyaApiError(
      detailMessage(payload, "Kakshya could not complete this request."),
      { status: response.status, payload },
    )
  }

  return payload
}
