import { requestKakshya } from './authenticateApi'
import { getAuthRevision } from './localAuth'
import { institutionAccessErrorMessage } from './institutionAccessError'
import { normalizeServerMemory } from './teachingApi'
import { normalizeResourcePreview } from './resourcePreviewApi'

function message(payload, fallback) {
  if (typeof payload?.detail === 'string') return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.join(' ')
  return fallback
}

let pendingDirectory

async function read(path, options = {}) {
  // A read started before a write must never satisfy a post-write refresh.
  if (options.method && options.method !== 'GET') pendingDirectory = undefined
  try {
    const { response, payload } = await requestKakshya(path, {
      timeoutMs: 15000, ...options, expectedAuthRevision: options.expectedAuthRevision ?? getAuthRevision(),
    })
    return response.ok ? { ok: true, data: payload } : {
      ok: false,
      status: response.status,
      error: path === '/api/institution-access/requests/'
        ? institutionAccessErrorMessage(response.status, payload)
        : message(payload, 'The institution service could not complete this request.'),
    }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') {
      return { ok: false, error: 'Account verification changed. Refresh current records before retrying; a request already sent may have completed.' }
    }
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
      return { ok: false, error: 'The institution request timed out. Please retry. If it keeps happening, check the backend logs.' }
    }
    if (error instanceof TypeError) {
      return { ok: false, error: 'Could not reach the institution API. Check your connection and retry.' }
    }
    return { ok: false, error: 'The institution request could not be completed. Please retry.' }
  }
}

const root = '/api/institutions/'
const route = (id, suffix = '') => root + encodeURIComponent(id) + '/' + suffix

// The shell and institution page mount together. Share only the in-flight
// request for this login, never settled data or errors.
export function listInstitutions(expectedAuthRevision = getAuthRevision()) {
  if (pendingDirectory && pendingDirectory.revision === expectedAuthRevision) return pendingDirectory.promise
  const promise = read(root, { expectedAuthRevision }).finally(() => {
    if (pendingDirectory?.promise === promise) pendingDirectory = undefined
  })
  pendingDirectory = { revision: expectedAuthRevision, promise }
  return promise
}

export const listMyInstitutionAccessRequests = () => read('/api/institution-access/requests/')
export const requestInstitutionAccess = (values) => read('/api/institution-access/requests/', {
  method: 'POST', csrf: true, body: values,
})
export const createInstitution = (name) => read(root, {
  method: 'POST', csrf: true, body: { name },
})
export const getInstitutionOverview = (id) => read(route(id))
export const getInstitutionTeacherWorkspace = (id) => read(route(id, 'teacher-workspace/'))
export const getMyInstitutionPinStatus = (id) => read(route(id, 'my-classroom-pin/'))
export const issueMyInstitutionPin = (id, rotate = false) => read(
  route(id, 'my-classroom-pin/'),
  { method: 'POST', csrf: true, body: { rotate } },
)
export const revealMyInstitutionPin = (id) => read(
  route(id, 'my-classroom-pin/reveal/'),
  { method: 'POST', csrf: true, body: {} },
)
export const inviteExistingInstitutionAccount = (id, values) => read(route(id, 'invite/'), {
  method: 'POST', csrf: true, body: values,
})
export const answerInstitutionInvitation = (invitationId, action) => read(
  root + 'invitations/' + encodeURIComponent(invitationId) + '/' +
    (action === 'accept' ? 'accept' : 'decline') + '/',
  { method: 'POST', csrf: true },
)
export const createInstitutionAccount = (id, values) => read(route(id, 'members/'), {
  method: 'POST', csrf: true, body: values,
})
export const deactivateInstitutionAccount = (id, membershipId) => read(
  route(id, 'members/' + encodeURIComponent(membershipId) + '/'),
  { method: 'DELETE', csrf: true },
)
export const createInstitutionClass = (id, values) => read(route(id, 'classes/'), {
  method: 'POST', csrf: true, body: values,
})
export const assignInstitutionMember = (id, classId, membershipId) => read(
  route(id, 'classes/' + encodeURIComponent(classId) + '/assignments/'),
  { method: 'POST', csrf: true, body: { membership_id: membershipId } },
)
export const unassignInstitutionMember = (id, classId, membershipId) => read(
  route(id, 'classes/' + encodeURIComponent(classId) + '/assignments/' +
    encodeURIComponent(membershipId) + '/'),
  { method: 'DELETE', csrf: true },
)
export const getInstitutionLesson = (id, memoryId) => read(
  route(id, 'memories/' + encodeURIComponent(memoryId) + '/'),
)

export async function getInstitutionMemoryReplay(id, memoryId) {
  const result = await read(route(id, 'memories/' + encodeURIComponent(memoryId) + '/replay/'))
  if (!result.ok) return result
  const memory = normalizeServerMemory(result.data)
  if (!memory) return { ok: false, error: 'The saved teaching record could not be loaded.' }
  return {
    ok: true, memory, classId: String(result.data.classroom_id),
    className: result.data.class_name || 'Class',
    subject: result.data.subject || '',
    teacherName: result.data.teacher_name || 'Teacher',
  }
}

export async function fetchInstitutionResourcePreview(id, memoryId, resourceId) {
  const result = await read(route(id, 'memories/' + encodeURIComponent(memoryId) +
    '/resources/' + encodeURIComponent(resourceId) + '/preview/'))
  if (!result.ok) return result
  const preview = normalizeResourcePreview(result.data)
  return preview ? { ok: true, preview } :
    { ok: false, error: 'The teaching material preview is not available.' }
}

export const changeAcademics = (id, body) => read(route(id, 'academics/'), {
  timeoutMs: body.new?.length ? 150000 : 30000,
  method: 'POST', csrf: true, body,
})
