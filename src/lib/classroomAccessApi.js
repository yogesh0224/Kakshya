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
const routineRoot = (orgId) => orgRoot(orgId) + 'weekly-routines/'
export const loadWeeklyRoutines = (orgId) => personal(routineRoot(orgId))
export const createWeeklyRoutine = (orgId, values) => personal(routineRoot(orgId), {
  method: 'POST', csrf: true, body: values,
})
export const updateWeeklyRoutine = (orgId, routineId, values) => personal(
  routineRoot(orgId) + encodeURIComponent(routineId) + '/',
  { method: 'PATCH', csrf: true, body: values },
)
export const skipWeeklyRoutineDate = (orgId, routineId, localDate, reason = 'No class') => personal(
  routineRoot(orgId) + encodeURIComponent(routineId) + '/skip/',
  { method: 'POST', csrf: true, body: { local_date: localDate, reason } },
)
export const restoreWeeklyRoutineDate = (orgId, routineId, localDate) => personal(
  routineRoot(orgId) + encodeURIComponent(routineId) + '/skip/',
  { method: 'DELETE', csrf: true, body: { local_date: localDate } },
)
export const saveWeeklyDateChange = (orgId, routineId, values) => personal(
  routineRoot(orgId) + encodeURIComponent(routineId) + '/date-change/',
  { method: 'POST', csrf: true, body: values },
)
export const removeWeeklyDateChange = (orgId, routineId, localDate, revision) => personal(
  routineRoot(orgId) + encodeURIComponent(routineId) + '/date-change/',
  { method: 'DELETE', csrf: true, body: { local_date: localDate, revision } },
)
const roomRoot = (orgId) => orgRoot(orgId) + 'room-devices/'
export const loadRoomDevices = (orgId) => personal(roomRoot(orgId))
export const createRoomDevice = (orgId, name, classIds, pairingMode = 'legacy') => personal(roomRoot(orgId), {
  method: 'POST', csrf: true, body: { name, class_ids: classIds, pairing_mode: pairingMode },
})
export const approveBoardConnection = (orgId, roomId, code, requestId) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/connect/',
  { method: 'POST', csrf: true, body: requestId ? { code, request_id: requestId, confirm: true } : { code } },
)
export const issueRoomPairCode = (orgId, roomId) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/pair-code/',
  { method: 'POST', csrf: true, body: {} },
)
export const editRoomDevice = (orgId, roomId, name, classIds) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/',
  { method: 'PATCH', csrf: true, body: { name, class_ids: classIds } },
)
export const removeRoomDevice = (orgId, roomId) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/',
  { method: 'DELETE', csrf: true },
)
export const restoreRoomDevice = (orgId, roomId) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/restore/',
  { method: 'POST', csrf: true, body: {} },
)
export const launchRoomShift = (orgId, roomId, shiftId) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/shifts/' +
    encodeURIComponent(shiftId) + '/launch/',
  { method: 'POST', csrf: true, body: {} },
)
export const previewInstitutionDay = (orgId) => personal(
  orgRoot(orgId) + 'classroom-day/launch/',
)
export const launchInstitutionDay = (orgId) => personal(
  orgRoot(orgId) + 'classroom-day/launch/',
  { method: 'POST', csrf: true, body: {} },
)
export const updateRoomClasses = (orgId, roomId, classIds) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/assignments/',
  { method: 'POST', csrf: true, body: { class_ids: classIds } },
)
export const revokeRoomDevice = (orgId, roomId) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/revoke/',
  { method: 'POST', csrf: true, body: {} },
)
export const issueClassCredential = (orgId, classId) => personal(classRoot(orgId, classId) + 'access-credential/', {
  method: 'POST', csrf: true, body: {},
})
export const createClassShift = (orgId, classId, values) => personal(classRoot(orgId, classId) + 'class-shifts/', {
  method: 'POST', csrf: true, body: values,
})
export const updateClassShift = (orgId, classId, shiftId, values) => personal(
  classRoot(orgId, classId) + 'class-shifts/' + encodeURIComponent(shiftId) + '/',
  { method: 'PATCH', csrf: true, body: values },
)
export const cancelClassShift = (orgId, classId, shiftId, revision) => personal(
  classRoot(orgId, classId) + 'class-shifts/' + encodeURIComponent(shiftId) + '/',
  { method: 'DELETE', csrf: true, body: { revision } },
)
export const createClassPeriod = (orgId, classId, shiftId, values) => personal(
  classRoot(orgId, classId) + 'class-shifts/' + encodeURIComponent(shiftId) + '/periods/',
  { method: 'POST', csrf: true, body: values },
)
export const loadTeacherPinReadiness = (orgId, classId) => personal(
  classRoot(orgId, classId) + 'teacher-pin-status/',
)
const sharedPinRoot = (orgId) => orgRoot(orgId) + 'classroom-shared-pin/'
export const loadSharedPinStatus = (orgId) => personal(sharedPinRoot(orgId))
export const issueSharedPin = (orgId) => personal(sharedPinRoot(orgId), {
  method: 'POST', csrf: true, body: {},
})
export const revokeSharedPin = (orgId) => personal(sharedPinRoot(orgId), {
  method: 'DELETE', csrf: true, body: {},
})
export const startBoardTeacher = (shiftId, teacherId, pin) => board(
  '/api/classroom-access/shifts/' + encodeURIComponent(shiftId) + '/teaching/start/',
  { method: 'POST', body: { teacher_id: teacherId, pin } },
)
export const endBoardTeacher = (shiftId) => board(
  '/api/classroom-access/shifts/' + encodeURIComponent(shiftId) + '/teaching/end/',
  { method: 'POST', body: {} },
)
const boardMaterialRoot = (shiftId) =>
  '/api/classroom-access/shifts/' + encodeURIComponent(shiftId) + '/teaching/materials/'

// Restricted class-only cookie, never a personal account credential.
export const loadInterruptedBoardLessons = () => personal(
  '/api/classroom-access/teaching/recovery/',
)
export const finalizeInterruptedBoardLesson = (sessionId) => personal(
  '/api/classroom-access/teaching/recovery/' + encodeURIComponent(sessionId) + '/finish/',
  { method: 'POST', csrf: true, body: {} },
)

export const loadBoardTeachingMemory = (shiftId) => board(
  '/api/classroom-access/shifts/' + encodeURIComponent(shiftId) + '/teaching/memory/',
)
export const checkpointBoardTeachingMemory = (shiftId, snapshot, expectedRevision) => board(
  '/api/classroom-access/shifts/' + encodeURIComponent(shiftId) + '/teaching/memory/',
  { method: 'POST', body: { snapshot, expected_revision: expectedRevision } },
)
// Used only by the explicitly gated incremental checkpoint controller.
export const sendBoardCheckpointEnvelope = (shiftId, envelope) => board(
  '/api/classroom-access/shifts/' + encodeURIComponent(shiftId) + '/teaching/memory/',
  { method: 'POST', body: envelope },
)
export const finishBoardTeachingMemory = (shiftId, snapshot, expectedRevision) => board(
  '/api/classroom-access/shifts/' + encodeURIComponent(shiftId) + '/teaching/memory/finish/',
  { method: 'POST', body: { snapshot, expected_revision: expectedRevision } },
)

export const loadBoardTeacherMaterials = (shiftId, signal) => board(boardMaterialRoot(shiftId), { signal })

export async function loadBoardTeacherMaterialPreview(shiftId, resourceId) {
  const response = await board(
    boardMaterialRoot(shiftId) + encodeURIComponent(resourceId) + '/preview/',
  )
  if (!response.ok) return response
  const payload = response.data || {}
  if (!payload.resource_id || !payload.kind) {
    return { ok: false, error: 'The classroom document preview is invalid.' }
  }
  // Shape matches normalizeResourcePreview but intentionally carries no
  // personal API URLs or browser-stored private authentication.
  return {
    ok: true,
    preview: {
      resourceId: String(payload.resource_id),
      name: payload.name || 'Class material',
      kind: payload.kind,
      pageCount: Math.max(1, Number(payload.page_count || 1)),
      width: Number(payload.width || 0),
      height: Number(payload.height || 0),
      pages: Array.isArray(payload.pages) ? payload.pages : [],
      slides: Array.isArray(payload.slides) ? payload.slides : [],
      fileUrl: payload.file_url || '',
      sourceUrl: payload.source_url || '',
      rendered: payload.rendered === true,
    },
  }
}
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

async function board(path, { method = 'GET', body, retryCsrf = true, signal } = {}) {
  try {
    const headers = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (method !== 'GET') headers['X-CSRFToken'] = await csrf()
    const response = await fetch(url(path), {
      method, credentials: 'include', cache: 'no-store', headers,
      ...(signal ? { signal } : {}),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const data = await payloadOf(response)
    const csrfRejected = response.status === 403 && /csrf/i.test(reason(data, ''))
    if (csrfRejected && retryCsrf) {
      boardCsrf = ''
      return board(path, { method, body, retryCsrf: false, signal })
    }
    if (response.ok) return { ok: true, data }
    // Class-only boards are NOT personal Django accounts. A 401 on board
    // pairing/login must not be called an expired personal session.
    if (response.status === 401) return {
      ok: false, status: 401, kind: 'unauthorized',
      error: reason(data, 'Board sign-in or pairing code was rejected.'),
    }
    return {
      ok: false, status: response.status,
      ...classroomFailure(response.status, data, 'This board session is no longer available.'),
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
export const loadRoomBoardLobby = () => board('/api/classroom-access/rooms/lobby/')
export const sendRoomBoardHeartbeat = () => board('/api/classroom-access/rooms/heartbeat/', { method: 'POST', body: {} })
export const renewRoomBoardSession = () => board('/api/classroom-access/rooms/renew/', { method: 'POST', body: {} })
export async function pairRoomBoard(pairingCode) {
  const result = await board('/api/classroom-access/rooms/pair/', {
    method: 'POST', body: { pairing_code: pairingCode },
  })
  if (result.ok) clearAuthenticatedSession()
  return result
}
export const requestRoomShiftChallenge = (shiftId) => board(
  '/api/classroom-access/rooms/shifts/' + encodeURIComponent(shiftId) + '/activation-challenge/',
  { method: 'POST', body: {} },
)
export async function unpairRoomBoard() {
  const result = await board('/api/classroom-access/rooms/logout/', {
    method: 'POST', body: {},
  })
  boardCsrf = ''
  return result
}

export const requestShiftChallenge = (shiftId) => board(
  '/api/classroom-access/shifts/' + encodeURIComponent(shiftId) + '/activation-challenge/',
  { method: 'POST', body: {} },
)
export async function logoutClassBoard() {
  const result = await board('/api/classroom-access/logout/', { method: 'POST', body: {} })
  boardCsrf = ''
  return result
}
export const resolveManualShiftCode = (code) => personal(
  '/api/classroom-access/activation/manual-code/',
  { method: 'POST', csrf: true, body: { code } },
)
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
export function nepalClock24(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kathmandu', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(date)
}
export function nepalTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-NP', {
    timeZone: 'Asia/Kathmandu', hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(date)
}

export const startBoardConnection = () => board('/api/classroom-access/rooms/connect/start/', { method: 'POST', body: {} })
export const checkBoardConnection = (deviceToken) => board('/api/classroom-access/rooms/connect/status/', { method: 'POST', body: { device_token: deviceToken } })
export async function claimBoardConnection(deviceToken, roomId) {
  const result = await board('/api/classroom-access/rooms/connect/claim/', { method: 'POST', body: { device_token: deviceToken, room_id: roomId } })
  if (result.ok) { boardCsrf = ''; clearAuthenticatedSession() }
  return result
}

export const cancelBoardConnection = (deviceToken) => board('/api/classroom-access/rooms/connect/cancel/', { method: 'POST', body: { device_token: deviceToken } })
