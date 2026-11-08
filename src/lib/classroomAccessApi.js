import { requestKakshya } from './authenticateApi'
import { clearAuthenticatedSession } from './localAuth'
import { classroomFailure } from './classroomAccessStatus'

// This API is intentionally split: coordinator/teacher requests use a normal
// Django personal session; class-only lobby requests use a separate restricted
// HttpOnly cookie. Never read/construct that class cookie in JavaScript.
const base = (import.meta.env?.VITE_API_URL || '').replace(/\/+$/, '')
const url = (path) => `${base}${path}`
let boardCsrf = ''

function reason(payload, fallback) {
  if (typeof payload?.detail === 'string') return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.join(' ')
  return fallback
}

async function payloadOf(response) {
  try { return await response.json() } catch { return null }
}

async function personal(path, options = {}) {
  try {
    const { response, payload } = await requestKakshya(path, {
      timeoutMs: 15000, ...options,
    })
    return response.ok ? { ok: true, data: payload } : {
      ok: false, status: response.status,
      ...classroomFailure(response.status, payload, 'The request could not be completed.'),
    }
  } catch {
    return { ok: false, error: 'Cannot reach the Kakshya server. Check your connection.' }
  }
}

const orgRoot = (id) => '/api/institutions/' + encodeURIComponent(id) + '/'
const classRoot = (orgId, classId) => orgRoot(orgId) + 'classes/' + encodeURIComponent(classId) + '/'
export async function loadClassShifts(orgId, classId) {
  // A disabled feature should not generate a known 404 on each visit.
  // This read-only preflight works without classroom migrations, and remains
  // available to normal authenticated accounts while the feature is off.
  const capability = await personal('/api/classroom-access/status/')
  if (capability.ok && capability.data?.coordinator_setup_enabled === false) {
    return {
      ok: false, kind: 'disabled',
      error: 'Classroom access is turned off on this server.',
    }
  }
  // Compatibility: old Django branches may lack this new status endpoint.
  // Query the real coordinator API rather than treating every 404 as "off".
  if (!capability.ok && capability.status !== 404) return capability
  return personal(classRoot(orgId, classId) + 'class-shifts/')
}
export const issueClassCredential = (orgId, classId) => personal(classRoot(orgId, classId) + 'access-credential/', {
  method: 'POST', csrf: true, body: {},
})
export const createClassShift = (orgId, classId, values) => personal(classRoot(orgId, classId) + 'class-shifts/', {
  method: 'POST', csrf: true, body: values,
})
export const createClassPeriod = (orgId, classId, shiftId, values) => personal(
  classRoot(orgId, classId) + 'class-shifts/' + encodeURIComponent(shiftId) + '/periods/',
  { method: 'POST', csrf: true, body: values },
)
export const issueDailyTeacherPin = (orgId, teacherId, day) => personal(
  orgRoot(orgId) + 'classroom-pins/' + encodeURIComponent(teacherId) + '/',
  { method: 'POST', csrf: true, body: { local_date: day } },
)
export const revokeDailyTeacherPin = (orgId, teacherId, day) => personal(
  orgRoot(orgId) + 'classroom-pins/' + encodeURIComponent(teacherId) + '/',
  { method: 'DELETE', csrf: true, body: { local_date: day } },
)

async function csrf() {
  if (boardCsrf) return boardCsrf
  const response = await fetch(url('/api/classroom-access/csrf/'), {
    method: 'GET', credentials: 'include',
    cache: 'no-store', headers: { Accept: 'application/json' },
  })
  const data = await payloadOf(response)
  if (!response.ok || !data?.csrfToken) {
    throw new Error(classroomFailure(response.status, data, 'Could not establish a secure board session.').error)
  }
  boardCsrf = data.csrfToken
  return boardCsrf
}

async function board(path, { method = 'GET', body, retryCsrf = true } = {}) {
  try {
    const headers = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (method !== 'GET') headers['X-CSRFToken'] = await csrf()
    const response = await fetch(url(path), {
      method, credentials: 'include', cache: 'no-store', headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const data = await payloadOf(response)
    const csrfRejected = response.status === 403 && /csrf/i.test(reason(data, ''))
    if (csrfRejected && retryCsrf) {
      boardCsrf = ''
      return board(path, { method, body, retryCsrf: false })
    }
    return response.ok ? { ok: true, data } : {
      ok: false, status: response.status,
      ...classroomFailure(response.status, data, 'This class session is no longer available.'),
    }
  } catch (error) {
    return { ok: false, error: error?.message || 'Cannot reach the classroom service.' }
  }
}

export async function loginClassBoard(values) {
  const result = await board('/api/classroom-access/login/', { method: 'POST', body: values })
  // Backend destroys any previous personal Django login on this browser.
  // Clear the personal client projection as well, to avoid stale user data.
  if (result.ok) clearAuthenticatedSession()
  return result
}
export const loadBoardLobby = () => board('/api/classroom-access/lobby/')
export const requestShiftChallenge = (shiftId) => board(
  '/api/classroom-access/shifts/' + encodeURIComponent(shiftId) + '/activation-challenge/',
  { method: 'POST', body: {} },
)
export async function logoutClassBoard() {
  const result = await board('/api/classroom-access/logout/', { method: 'POST', body: {} })
  boardCsrf = ''
  return result
}
export const previewShiftChallenge = (challenge) => personal('/api/classroom-access/activation/preview/', {
  method: 'POST', csrf: true, body: { challenge },
})
export const approveShiftChallenge = (challenge) => personal('/api/classroom-access/activation/approve/', {
  method: 'POST', csrf: true, body: { challenge, confirm: true },
})

// Presentation helpers: all scheduled times in this v1 coordinator UI are
// explicitly Nepal local time. The backend stores fully offset-aware values.
export const nepalDate = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kathmandu' })
export const nepalIso = (date, time) => `${date}T${time}:00+05:45`
export function nepalTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-NP', {
    timeZone: 'Asia/Kathmandu', hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(date)
}
