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
