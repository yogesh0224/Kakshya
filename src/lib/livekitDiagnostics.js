// This module only returns safe, human-readable metadata. JWTs, API secrets and
// full WebSocket URLs must never appear in screenshots, logs or support reports.
export function safeLiveKitHost(url) {
  try {
    return new URL(url).hostname || 'unknown host'
  } catch {
    return 'unknown host'
  }
}

export function safeMediaError(error) {
  const raw = typeof error?.message === 'string' ? error.message : 'Unknown error'
  const detail = raw
    .replace(/\b(?:eyJ[A-Za-z0-9_-]+\.){2}[A-Za-z0-9_-]+\b/g, '[redacted token]')
    .replace(/([?&](?:access_token|token|api_key|secret)=)[^\s&#]+/gi, '$1[redacted]')
    .replace(/\b(?:wss?|https?):\/\/[^\s]+/gi, '[redacted URL]')
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 220)
  const code = typeof error?.code === 'number' || typeof error?.code === 'string'
    ? String(error.code).slice(0, 20).replace(/[^\w-]/g, '')
    : ''
  const reason = typeof error?.reason === 'number' || typeof error?.reason === 'string'
    ? String(error.reason).slice(0, 20).replace(/[^\w-]/g, '')
    : ''
  const suffix = [code && 'code ' + code, reason && 'reason ' + reason]
    .filter(Boolean).join(', ')
  return detail + (suffix ? ' (' + suffix + ')' : '')
}

export function mediaConnectionError(error, stage, url) {
  if (stage === 'token') {
    return 'Could not obtain the Kakshya room token from Django: ' + safeMediaError(error)
  }
  return 'LiveKit room connection failed at ' + safeLiveKitHost(url) +
    ': ' + safeMediaError(error) +
    '. If this token passes the LiveKit Connection Tester, inspect the browser WebSocket handshake. Never share a token.'
}
