import { requestKakshya } from './authenticateApi'
import { getAuthSession } from './localAuth'
import {
  replaceServerClasses,
  upsertServerClass,
} from './localClasses'
import {
  removeServerJoinRequest,
  removeServerMembership,
  replaceServerClassMemberships,
  replaceServerJoinRequestsForClass,
  replaceServerMembershipsForUser,
  upsertServerMembership,
} from './localMemberships'

function apiError(payload, fallback) {
  if (typeof payload?.detail === 'string' && payload.detail.trim()) return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.join(' ')
  if (payload && typeof payload === 'object') {
    const first = Object.values(payload).flat().find((value) => typeof value === 'string')
    if (first) return first
  }
  return fallback
}

function inferIcon(subject = '') {
  const value = String(subject).toLowerCase()
  if (value.includes('web')) return 'code'
  if (value.includes('c programming')) return 'terminal'
  if (value.includes('data structures')) return 'nodes'
  if (value.includes('database')) return 'database'
  return 'laptop'
}

function uiRole(role, isCreator = false) {
  if (role === 'teacher') return isCreator ? 'owner' : 'teacher'
  return role || null
}

export function normalizeServerClass(payload) {
  if (!payload?.id) return null
  const scheduleComplete = Boolean(payload.schedule_days && payload.schedule_time)
  const membershipRole = uiRole(payload.membership_role, payload.is_creator)

  return {
    id: String(payload.id),
    title: payload.name || 'Untitled class',
    name: payload.name || 'Untitled class',
    context:
      payload.institution ||
      (membershipRole === 'student' && payload.teacher_name
        ? 'With ' + payload.teacher_name
        : 'Kakshya class'),
    institution: payload.institution || '',
    organizationId: payload.organization_id || null,
    organizationName: payload.organization_name || '',
    ownershipScope: payload.organization_id ? 'institution' : 'personal',
    subject: payload.subject || 'No subject selected',
    students: Number(payload.student_count || 0),
    joinCode: payload.class_code || '',
    classCode: payload.class_code || '',
    icon: inferIcon(payload.subject),
    state: scheduleComplete ? 'upcoming' : 'noSchedule',
    operationalStatus: payload.operational_status || 'active',
    archived: payload.operational_status === 'archived',
    nextLabel: scheduleComplete
      ? payload.schedule_days + ' · ' + payload.schedule_time
      : undefined,
    nextTopic: payload.subject || 'Class ready',
    ownerName: payload.teacher_name || 'Teacher',
    membershipRole,
    serverBacked: true,
    createdAt: payload.created_at || '',
  }
}

export async function hydrateClassrooms(prefetchedRequest = null) {
  const session = getAuthSession()
  if (!session?.userId || session.authSource !== 'django') {
    return { ok: true, classes: [] }
  }

  try {
    const { response, payload } = await (prefetchedRequest || requestKakshya('/api/classes/', { timeoutMs: 15000 }))
    if (!response.ok || !Array.isArray(payload)) {
      // An outage is not an empty classroom. Never erase cached teaching and
      // learning membership data just because a request timed out or got 5xx.
      if ([401, 403].includes(response.status) && getAuthSession()?.userId === session.userId) {
        replaceServerClasses([])
        replaceServerMembershipsForUser({
          userId: session.userId, userName: session.name, classrooms: [],
        })
      }
      return {
        ok: false,
        error: apiError(payload, 'Kakshya could not load your classes.'),
      }
    }

    if (getAuthSession()?.userId !== session.userId) {
      return { ok: false, error: 'Your account changed while loading classes.' }
    }
    const classes = payload.map(normalizeServerClass).filter(Boolean)
    replaceServerClasses(classes)
    replaceServerMembershipsForUser({
      userId: session.userId,
      userName: session.name,
      classrooms: payload,
    })
    return { ok: true, classes }
  } catch {
    // Preserve last confirmed classes on transient network failures.
    return {
      ok: false,
      error: 'Kakshya could not reach the classroom service. Your previously loaded classes are kept.',
    }
  }
}

export async function createClass({
  name,
  subject = '',
  institution = '',
  scheduleDays = '',
  scheduleTime = '',
}) {
  try {
    const { response, payload } = await requestKakshya('/api/classes/', {
      method: 'POST',
      csrf: true,
      body: {
        name,
        subject,
        institution,
        schedule_days: scheduleDays,
        schedule_time: scheduleTime,
      },
    })

    if (!response.ok) {
      return {
        ok: false,
        error: apiError(payload, 'Kakshya could not create this class.'),
      }
    }

    const classItem = normalizeServerClass(payload)
    upsertServerClass(classItem)
    const session = getAuthSession()
    if (session?.userId) {
      upsertServerMembership({
        classId: classItem.id,
        currentUserId: session.userId,
        isCreator: true,
        membership: {
          id: 'server-current-' + classItem.id + '-' + session.userId,
          user_id: session.userId,
          name: session.name,
          role: 'teacher',
          joined_at: payload.created_at,
        },
      })
    }

    return { ok: true, classItem }
  } catch {
    return {
      ok: false,
      error: 'Kakshya could not reach the classroom service.',
    }
  }
}

export async function lookupClassByCode(code) {
  try {
    const normalized = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
    const { response, payload } = await requestKakshya(
      '/api/classes/lookup/?code=' + encodeURIComponent(normalized),
    )
    if (!response.ok) {
      return {
        ok: false,
        notFound: response.status === 404,
        error: apiError(payload, 'We could not find an active class with that code.'),
      }
    }

    const classItem = normalizeServerClass(payload)
    return { ok: true, classItem, payload }
  } catch {
    return {
      ok: false,
      error: 'Kakshya could not reach the classroom service.',
    }
  }
}

export async function requestServerClassJoin({ classId, method = 'Class code', retryDeclined = false }) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/join-requests/',
      {
        method: 'POST',
        csrf: true,
        body: { method, retry_declined: retryDeclined },
      },
    )

    if (!response.ok) {
      return {
        ok: false,
        requestStatus: payload?.request_status || '',
        error: apiError(payload, 'Kakshya could not send this join request.'),
      }
    }

    return {
      ok: true,
      alreadyEnrolled: Boolean(payload?.already_enrolled),
      membershipRole: uiRole(payload?.membership_role),
      alreadyRequested: Boolean(payload?.already_requested),
      request: payload,
    }
  } catch {
    return {
      ok: false,
      error: 'Kakshya could not reach the classroom service.',
    }
  }
}

// A learner's own unresolved requests, never the teacher approval queue.
// This endpoint does not establish class membership.
export async function fetchMyClassJoinRequests() {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/join-requests/mine/',
      { timeoutMs: 12000 },
    )
    if (!response.ok || !Array.isArray(payload)) {
      return { ok: false, error: apiError(payload, 'Could not check your class requests.') }
    }
    return {
      ok: true,
      requests: payload
        .filter((item) => item?.class_id && ['pending', 'declined', 'paused', 'approved'].includes(item.status))
        .map((item) => ({
          classId: String(item.class_id),
          title: item.name || 'Untitled class',
          subject: item.subject || '',
          status: item.status,
          classCode: item.class_code || null,
          operationalStatus: item.operational_status || 'active',
          requestedAt: item.requested_at || null,
        })),
    }
  } catch {
    return { ok: false, error: 'Could not reach the classroom service to check class requests.' }
  }
}

export async function fetchMyClassJoinStatus(classId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + encodeURIComponent(classId) + '/join-requests/mine/',
      { timeoutMs: 12000 },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not check your join request.') }
    }
    return {
      ok: true,
      status: payload?.status || 'none',
      membershipRole: uiRole(payload?.membership_role),
    }
  } catch {
    return { ok: false, error: 'Could not reach the classroom service to check approval.' }
  }
}

export async function fetchClassMemberships(classId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/memberships/',
    )
    if (!response.ok || !Array.isArray(payload)) {
      return { ok: false, error: apiError(payload, 'Could not load the class roster.') }
    }

    replaceServerClassMemberships(classId, payload)
    return { ok: true, memberships: payload }
  } catch {
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
}

export async function addClassMembership(classId, { email, role = 'student' }) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/memberships/',
      {
        method: 'POST',
        csrf: true,
        body: { email, role },
      },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not add this learner.') }
    }

    upsertServerMembership({ classId, membership: payload })
    return { ok: true, membership: payload }
  } catch {
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
}

export async function removeClassMembership(classId, membershipId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/memberships/' + membershipId + '/',
      { method: 'DELETE', csrf: true },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not remove this learner.') }
    }

    removeServerMembership(classId, membershipId)
    return { ok: true }
  } catch {
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
}

export async function fetchClassJoinRequests(classId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/join-requests/',
    )
    if (!response.ok || !Array.isArray(payload)) {
      return { ok: false, error: apiError(payload, 'Could not load join requests.') }
    }

    replaceServerJoinRequestsForClass(classId, payload)
    return { ok: true, requests: payload }
  } catch {
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
}

export async function hydrateClassAccess(classId) {
  const [memberships, requests] = await Promise.all([
    fetchClassMemberships(classId),
    fetchClassJoinRequests(classId),
  ])
  return { ok: memberships.ok && requests.ok, memberships, requests }
}

export async function approveClassJoinRequest(classId, requestId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/join-requests/' + requestId + '/approve/',
      { method: 'POST', csrf: true, body: {} },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not approve this request.') }
    }

    upsertServerMembership({ classId, membership: payload })
    removeServerJoinRequest(classId, requestId)
    return { ok: true, membership: payload }
  } catch {
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
}

export async function declineClassJoinRequest(classId, requestId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/join-requests/' + requestId + '/decline/',
      { method: 'POST', csrf: true, body: {} },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not decline this request.') }
    }

    removeServerJoinRequest(classId, requestId)
    return { ok: true }
  } catch {
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
}
