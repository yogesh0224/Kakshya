// A teacher class link is trusted only after the current Django account's
// classroom list has been confirmed. An unknown ID is never a demo-class ID.
export function teacherClassAccessState({
  isDjango = false,
  directoryStatus = 'idle',
  directoryUserId = '',
  sessionUserId = '',
  canManage = false,
  classFound = false,
  operationalStatus = '',
  probeStatus = 'idle',
} = {}) {
  if (isDjango) {
    if (directoryUserId !== sessionUserId || directoryStatus === 'idle' || directoryStatus === 'loading') {
      return 'loading'
    }
    if (directoryStatus === 'error') return 'unavailable'
  }

  if (classFound && canManage) {
    if (operationalStatus === 'archived') return 'archived'
    if (operationalStatus && operationalStatus !== 'active') return 'paused'
    return 'ready'
  }

  if (!isDjango) return classFound ? 'denied' : 'missing'
  if (canManage) return 'missing'

  // GET /api/classes/:id/ differentiates 404 from 403 and can tell us that
  // an old bookmarked teacher class is now archived.
  if (['missing', 'denied', 'paused', 'archived', 'unavailable'].includes(probeStatus)) {
    return probeStatus
  }
  return 'loading'
}


// Detail probes recover teacher deep links when an earlier /api/classes/
// response was fetched before the teacher was assigned or created the class.
// A bare HTTP 200 is not enough: verify identity, role and active state.
export function classifyTeacherClassDetail(response, payload, classId) {
  if (response?.status === 404) return 'missing'
  if (response?.status === 401 || response?.status === 403) return 'denied'
  if (!response?.ok) return 'unavailable'
  if (!classId || String(payload?.id || '') !== String(classId)) return 'unavailable'
  if (payload.membership_role !== 'teacher') return 'denied'
  if (payload.operational_status === 'archived') return 'archived'
  if (payload.operational_status !== 'active') {
    return payload.operational_status ? 'paused' : 'unavailable'
  }
  return 'ready'
}
