import { hydrateAuthentication, requestKakshya } from './authenticateApi'
import { getAuthSession } from './localAuth'
import { cacheServerTeachingAccess } from './localTeachingAccess'

function accessError(payload, fallback) {
  const detail = payload?.detail
  if (Array.isArray(detail)) return detail.join(' ')
  if (typeof detail === 'string' && detail.trim()) return detail
  return fallback
}

function normalizeServerTeachingAccess(payload) {
  return {
    ...(payload?.limits ? {
      limits: payload.limits,
      canStartFree: payload.can_start_free === true,
      extensionStatus: payload.extension_status || '',
    } : {}),
    status: payload?.status || 'none',
    teachingEnabled: Boolean(payload?.teaching_enabled),
    requestId: payload?.request_id || null,
    requestedAt: payload?.requested_at || null,
    resolvedAt: payload?.resolved_at || null,
    application: payload?.application || null,
  }
}

async function persistAccessPayload(payload) {
  const access = normalizeServerTeachingAccess(payload)
  cacheServerTeachingAccess(access)

  const session = getAuthSession()
  if (session?.authSource === 'django' && session.teachingEnabled !== access.teachingEnabled) {
    await hydrateAuthentication()
  }

  return access
}

export async function fetchServerTeachingAccess() {
  const requestedBy = getAuthSession()?.userId
  const { response, payload } = await requestKakshya('/api/auth/teaching-access/')
  if (!requestedBy || getAuthSession()?.userId !== requestedBy) {
    throw new Error('Your account changed during the eligibility check. Please retry.')
  }
  if (!response.ok) {
    throw new Error(accessError(payload, 'Kakshya could not load your teaching access status.'))
  }
  return persistAccessPayload(payload)
}

export async function submitServerTeachingAccess({
  action,
  teachingContext,
  subjects,
  studentCount = '',
  phone = '',
  note = '',
}) {
  const requestedBy = getAuthSession()?.userId
  const { response, payload } = await requestKakshya('/api/auth/teaching-access/', {
    method: 'POST',
    csrf: true,
    body: {
      ...(action ? { action } : {}),
      teaching_context: teachingContext,
      subjects,
      student_count: studentCount,
      phone,
      note,
    },
  })

  if (!requestedBy || getAuthSession()?.userId !== requestedBy) {
    throw new Error('Your account changed while sending the request. Please check your current account.')
  }
  if (!response.ok) {
    throw new Error(accessError(payload, 'Kakshya could not send your teaching request.'))
  }

  return persistAccessPayload(payload)
}

export { normalizeServerTeachingAccess }
