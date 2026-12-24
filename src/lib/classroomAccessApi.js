import { requestKakshya } from './authenticateApi'
import { clearAuthenticatedSession, getAuthRevision } from './localAuth'
import { classroomFailure } from './classroomAccessStatus'
import { normalizeBoardMaterialPreview } from './boardMaterialPreview'
import { withBoardRequestDeadline, BOARD_SAVE_TIMEOUT_MS } from './boardRequestDeadline'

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

async function payloadOf(response, assertActive) {
  if (response.status === 204) return null
  try {
    const payload = await response.json()
    assertActive()
    if (response.ok && payload == null) throw new Error('Missing board receipt')
    return payload
  } catch (error) {
    assertActive()
    // A malformed success cannot confirm a write. A non-JSON error
    // may provide an HTTP status but never qualifies for CSRF retry.
    if (!response.ok && error instanceof SyntaxError) return null
    throw error
  }
}

async function personal(path, options = {}) {
  const write = options.method && options.method !== 'GET'
  try {
    const { response, payload } = await requestKakshya(path, {
      timeoutMs: 15000, expectedAuthRevision: getAuthRevision(), ...options,
    })
    return response.ok ? { ok: true, data: payload } : {
      ok: false, status: response.status,
      ...classroomFailure(response.status, payload, 'The request could not be completed.'),
      ...(write && response.status >= 500 ? { uncertain: true, error: 'The request was not confirmed. Check current state before retrying.' } : {}),
    }
  } catch (error) {
    return { ok: false, uncertain: Boolean(write), error: error?.name === 'AuthRevisionChanged'
      ? 'Account verification changed. Check current records before retrying.'
      : write ? 'The request was not confirmed. It may have completed. Check current state before retrying.'
        : 'Cannot reach the Kakshya server. Check your connection.' }
  }
}

const orgRoot = (id) => '/api/institutions/' + encodeURIComponent(id) + '/'
const classRoot = (orgId, classId) => orgRoot(orgId) + 'classes/' + encodeURIComponent(classId) + '/'
export async function loadClassShifts(orgId, classId) {
  const expectedAuthRevision = getAuthRevision()
  // A disabled feature should not generate a known 404 on each visit.
  // This read-only preflight works without classroom migrations, and remains
  // available to normal authenticated accounts while the feature is off.
  const capability = await personal('/api/classroom-access/status/', { expectedAuthRevision })
  if (capability.ok && capability.data?.coordinator_setup_enabled === false) {
    return {
      ok: false, kind: 'disabled',
      error: 'Classroom access is turned off on this server.',
    }
  }
  // Compatibility: old Django branches may lack this new status endpoint.
  // Query the real coordinator API rather than treating every 404 as "off".
  if (!capability.ok && capability.status !== 404) return capability
  return personal(classRoot(orgId, classId) + 'class-shifts/', { expectedAuthRevision })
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
export const loadRoomDevices = (orgId, expectedAuthRevision = getAuthRevision()) => personal(roomRoot(orgId), { expectedAuthRevision })
export const createRoomDevice = (orgId, name, classIds, pairingMode = 'legacy') => personal(roomRoot(orgId), {
  method: 'POST', csrf: true, body: { name, class_ids: classIds, pairing_mode: pairingMode },
})
export const approveBoardConnection = (orgId, roomId, code, requestId, expectedAuthRevision = getAuthRevision()) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/connect/',
  { method: 'POST', csrf: true, expectedAuthRevision, body: requestId ? { code, request_id: requestId, confirm: true } : { code } },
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
export const launchRoomShift = (orgId, roomId, shiftId, expected = {}, expectedAuthRevision = getAuthRevision()) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/shifts/' +
    encodeURIComponent(shiftId) + '/launch/',
  { method: 'POST', csrf: true, body: expected, expectedAuthRevision },
)
export const prepareImmediateClass = (orgId, roomId, classId, body, expectedAuthRevision = getAuthRevision()) => personal(
  roomRoot(orgId) + encodeURIComponent(roomId) + '/classes/' + encodeURIComponent(classId) + '/start-now/',
  { method: 'POST', csrf: true, body, expectedAuthRevision },
)
export const previewInstitutionDay = (orgId) => personal(
  orgRoot(orgId) + 'classroom-day/launch/',
)
export const launchInstitutionDay = (orgId, expectedDate = nepalDate()) => personal(
  orgRoot(orgId) + 'classroom-day/launch/',
  { method: 'POST', csrf: true, body: { expected_date: expectedDate } },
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
const deskRoot = (shiftId, independent) =>
  '/api/classroom-access/' + (independent ? 'independent/' : 'shifts/') + encodeURIComponent(shiftId) + '/teaching/'
const boardMaterialRoot = (shiftId, independent) => deskRoot(shiftId, independent) + 'materials/'

export const manageBoardPin = (classId, method = 'GET', id) => personal(
  '/api/classes/' + encodeURIComponent(classId) + '/board-pin/',
  { method, csrf: method !== 'GET', body: method === 'GET' ? undefined : { id } },
)
export const getPortableTeacherPin = (rotate = false) => personal(
  "/api/classroom-access/teacher-daily-pin/", { method: "POST", csrf: true, body: { rotate } },
)
export async function loadPersonalRoutine() {
  const result = await personal('/api/classroom-access/personal-routine/')
  if (!result.ok && result.status >= 500 && import.meta.env?.DEV) {
    return { ...result, error: 'The local backend could not load your routine. Check pending classroom_access migrations and Django logs, then retry.' }
  }
  return result
}
export const savePersonalRoutine = (data, id) => personal('/api/classroom-access/personal-routine/' + (id ? encodeURIComponent(id) + '/' : ''), { method: id ? 'PUT' : 'POST', csrf: true, body: data })
export const deletePersonalRoutine = id => personal('/api/classroom-access/personal-routine/' + encodeURIComponent(id) + '/', { method: 'DELETE', csrf: true })
export async function independentBoard(pin, classCode, options = {}) {
  const result = await board('/api/classroom-access/independent/claim/',
    pin ? { method: 'POST', body: { pin, ...(classCode ? { class_code: classCode } : {}), ...options } } : {})
  if (pin && result.ok && result.data?.id) {
    boardCsrf = ''
    clearAuthenticatedSession()
  }
  return result
}

// Restricted class-only cookie, never a personal account credential.
export const loadInterruptedBoardLessons = () => personal(
  '/api/classroom-access/teaching/recovery/',
)
export const finalizeInterruptedBoardLesson = (sessionId) => personal(
  '/api/classroom-access/teaching/recovery/' + encodeURIComponent(sessionId) + '/finish/',
  { method: 'POST', csrf: true, body: {} },
)

export const loadBoardTeachingMemory = (shiftId, independent) => board(
  deskRoot(shiftId, independent) + 'memory/',
)
export const checkpointBoardTeachingMemory = (shiftId, snapshot, expectedRevision, expectedSessionId, independent) => board(
  deskRoot(shiftId, independent) + 'memory/',
  { method: 'POST', body: { snapshot, expected_revision: expectedRevision, expected_session_id: expectedSessionId }, timeoutMs: BOARD_SAVE_TIMEOUT_MS },
)
export const finishBoardTeachingMemory = (shiftId, snapshot, expectedRevision, expectedSessionId, independent) => board(
  deskRoot(shiftId, independent) + 'memory/finish/',
  { method: 'POST', body: { snapshot, expected_revision: expectedRevision, expected_session_id: expectedSessionId }, timeoutMs: BOARD_SAVE_TIMEOUT_MS },
)

export const confirmBoardFinish = (marker) => board(
  '/api/classroom-access/shifts/' + encodeURIComponent(marker.shiftId) + '/teaching/memory/finish-status/',
  { method: 'POST', body: { session_id: marker.sessionId, base_revision: marker.revision, finish_attempt_id: marker.attemptId } },
)

export const loadBoardTeacherMaterials = (shiftId, signal, independent) => board(boardMaterialRoot(shiftId, independent), { signal })

export async function loadBoardTeacherMaterialPreview(shift, resourceId) {
  const response = await board(
    boardMaterialRoot(shift.id, shift.independent) + encodeURIComponent(resourceId) + '/preview/',
  )
  if (!response.ok) return response
  const preview = normalizeBoardMaterialPreview(response.data, shift, resourceId)
  return preview ? { ok: true, preview } :
    { ok: false, error: 'The classroom document preview could not be verified for this teaching turn.' }
}
export const issueDailyTeacherPin = (orgId, teacherId, day) => personal(
  orgRoot(orgId) + 'classroom-pins/' + encodeURIComponent(teacherId) + '/',
  { method: 'POST', csrf: true, body: { local_date: day } },
)
export const revokeDailyTeacherPin = (orgId, teacherId, day) => personal(
  orgRoot(orgId) + 'classroom-pins/' + encodeURIComponent(teacherId) + '/',
  { method: 'DELETE', csrf: true, body: { local_date: day } },
)

async function csrf({ signal, assertActive }, independent) {
  assertActive()
  if (boardCsrf) return boardCsrf
  const response = await fetch(url(independent ? '/api/auth/csrf/' : '/api/classroom-access/csrf/'), {
    method: 'GET', credentials: 'include',
    cache: 'no-store', headers: { Accept: 'application/json' }, signal,
  })
  const data = await payloadOf(response, assertActive)
  assertActive()
  if (!response.ok || !data?.csrfToken) throw new Error('Could not establish a secure board session.')
  boardCsrf = data.csrfToken
  return boardCsrf
}

async function board(path, { method = 'GET', body, retryCsrf = true, signal, timeoutMs, readOnly = false } = {}) {
  const write = method !== 'GET' && !readOnly
  return withBoardRequestDeadline(async (context) => {
    const { assertActive } = context
    const headers = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    for (let attempt = 0; attempt < (retryCsrf ? 2 : 1); attempt++) {
      if (method !== 'GET') headers['X-CSRFToken'] = await csrf(context, path.startsWith('/api/classroom-access/independent/'))
      // Never dispatch a queued write after cancellation or a CSRF timeout.
      assertActive()
      context.markDispatched()
      const response = await fetch(url(path), {
        method, credentials: 'include', cache: 'no-store', headers,
        signal: context.signal,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      const data = await payloadOf(response, assertActive)
      assertActive()
      const csrfRejected = response.status === 403 && /csrf/i.test(reason(data, ''))
      if (csrfRejected && retryCsrf && attempt === 0) {
        context.markRejected()
        boardCsrf = ''
        continue
      }
      if (response.ok) return { ok: true, data }
      if (response.status === 401) return {
        ok: false, status: 401, kind: 'unauthorized',
        error: reason(data, 'Board sign-in or pairing code was rejected.'),
      }
      if (write && response.status >= 500) return {
        ok: false, status: response.status, kind: 'unavailable', uncertain: true,
        error: 'The classroom request was not confirmed. Check the current state before retrying.',
      }
      return {
        ok: false, status: response.status,
        ...classroomFailure(response.status, data, 'This board session is no longer available.'),
      }
    }
  }, { signal, timeoutMs, write })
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
export const previewShiftChallenge = (challenge, expectedAuthRevision = getAuthRevision()) => personal('/api/classroom-access/activation/preview/', {
  method: 'POST', csrf: true, expectedAuthRevision, body: { challenge },
})
export const approveShiftChallenge = (challenge, expectedAuthRevision = getAuthRevision()) => personal('/api/classroom-access/activation/approve/', {
  method: 'POST', csrf: true, expectedAuthRevision, body: { challenge, confirm: true },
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
export const checkBoardConnection = (deviceToken, signal) => board('/api/classroom-access/rooms/connect/status/', { method: 'POST', body: { device_token: deviceToken }, readOnly: true, signal })
export async function claimBoardConnection(deviceToken, roomId) {
  const result = await board('/api/classroom-access/rooms/connect/claim/', { method: 'POST', body: { device_token: deviceToken, room_id: roomId } })
  if (result.ok) { boardCsrf = ''; clearAuthenticatedSession() }
  return result
}

export const cancelBoardConnection = (deviceToken) => board('/api/classroom-access/rooms/connect/cancel/', { method: 'POST', body: { device_token: deviceToken } })
