import { requestKakshya } from './authenticateApi'

function explain(payload, fallback) {
  if (typeof payload?.detail === 'string') return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.join(' ')
  return fallback
}

async function liveRequest(sessionId, suffix, options = {}) {
  const { response, payload } = await requestKakshya(
    '/api/teaching-sessions/' + encodeURIComponent(sessionId) + '/' + suffix + '/',
    options,
  )
  if (!response.ok) {
    throw new Error(explain(payload, 'Class communication is unavailable (' + response.status + ').'))
  }
  return payload
}

export async function getMediaStatus() {
  const { response, payload } = await requestKakshya('/api/teaching/media/status/')
  if (!response.ok) return { available: false }
  return payload
}

export function joinClassMedia(sessionId) {
  return liveRequest(sessionId, 'media-token', { method: 'POST', csrf: true })
}

export function getClassConversation(sessionId) {
  return liveRequest(sessionId, 'communication')
}

export function sendClassAction(sessionId, body) {
  return liveRequest(sessionId, 'communication', {
    method: 'POST',
    csrf: true,
    body,
  })
}
