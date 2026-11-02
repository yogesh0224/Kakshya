// Only a confirmed classroom directory may grant a Django student access.
// A stale local membership or a delayed fetch must never produce a blank page
// or display another student's cached classroom.
export function studentClassAccessState({
  isDjango = false,
  directoryStatus = 'idle',
  directoryUserId = '',
  sessionUserId = '',
  canLearn = false,
  classFound = false,
  operationalStatus = '',
  probeStatus = 'idle',
} = {}) {
  if (isDjango) {
    if (directoryUserId !== sessionUserId ||
        directoryStatus === 'idle' || directoryStatus === 'loading') return 'loading'
    if (directoryStatus === 'error') return 'unavailable'
  }

  // A current denial must take precedence over an older confirmed cache.
  // The user can request a fresh check with Retry.
  if (isDjango && ['missing', 'denied', 'archived', 'paused', 'unavailable'].includes(probeStatus)) {
    return probeStatus
  }

  if (canLearn && classFound) {
    if (operationalStatus === 'archived') return 'archived'
    if (operationalStatus && operationalStatus !== 'active') return 'paused'
    return 'ready'
  }

  if (!isDjango) return classFound ? 'denied' : 'missing'

  // When an ID is absent from /api/classes/, the authenticated detail
  // endpoint distinguishes a nonexistent class (404) from no access (403).
  if (['missing', 'denied', 'archived', 'paused', 'unavailable'].includes(probeStatus)) {
    return probeStatus
  }
  return 'loading'
}


// Class-detail is a scoped authenticated GET. A 200 response alone does not
// establish student access: require the requested ID, role and active status.
// No browser-local fixture may upgrade a rejected response to an allow.
export function classifyStudentClassDetail(response, payload, classId) {
  if (response?.status === 404) return 'missing'
  if (response?.status === 401 || response?.status === 403) return 'denied'
  if (!response?.ok) return 'unavailable'
  if (!classId || String(payload?.id || '') !== String(classId)) return 'unavailable'
  if (payload.membership_role !== 'student') return 'denied'
  if (payload.operational_status === 'archived') return 'archived'
  if (payload.operational_status !== 'active') {
    return payload.operational_status ? 'paused' : 'unavailable'
  }
  return 'ready'
}
