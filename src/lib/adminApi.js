import { requestKakshya } from './authenticateApi'

function adminError(payload, fallback) {
  const detail = payload?.detail
  if (Array.isArray(detail)) return detail.join(' ')
  if (typeof detail === 'string' && detail.trim()) return detail
  return fallback
}

async function adminRequest(path, options, fallback) {
  const { response, payload } = await requestKakshya(path, options)
  if (!response.ok) {
    throw new Error(adminError(payload, fallback))
  }
  return payload
}

export function fetchAdminOverview() {
  return adminRequest(
    '/api/admin/overview/',
    undefined,
    'Kakshya could not load platform operations.',
  )
}

export function fetchAdminUsers({ query = '', status = 'all', teaching = 'all', order, page, limit } = {}) {
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  if (status !== 'all') params.set('status', status)
  if (order) params.set('order', order)
  if (page) params.set('page', page)
  if (limit) params.set('limit', limit)
  if (teaching !== 'all') params.set('teaching', teaching)
  const suffix = params.toString() ? '?' + params.toString() : ''

  return adminRequest(
    '/api/admin/users/' + suffix,
    undefined,
    'Kakshya could not load accounts.',
  )
}

export function updateAdminUser(userId, patch) {
  return adminRequest(
    '/api/admin/users/' + encodeURIComponent(userId) + '/',
    {
      method: 'PATCH',
      csrf: true,
      body: patch,
    },
    'Kakshya could not update this account.',
  )
}

export function fetchEmergencyBoardLessons(userId) {
  return adminRequest('/api/admin/users/' + encodeURIComponent(userId) + '/emergency-board-lessons/',
    { cache: 'no-store' }, 'Could not verify interrupted board lessons.')
}

export function recoverEmergencyBoardLesson(sessionId, reason) {
  return adminRequest('/api/admin/emergency-board-lessons/' + encodeURIComponent(sessionId) + '/recover/',
    { method: 'POST', csrf: true, body: { reason, acknowledge_last_checkpoint: true } },
    'Could not recover the acknowledged board checkpoint.')
}

export function fetchAdminTutor(id, filters = {}) {
  if (!id) throw new Error('Missing tutor ID.')
  const params = new URLSearchParams(filters)
  return adminRequest('/api/admin/tutors/' + encodeURIComponent(id) + '/' + (params.size ? '?' + params : ''),
    undefined, 'Could not load tutor details.')
}

export function fetchAdminClasses({ query = '', status = 'all', order, page, limit, org, tutor, directory, focus, sort, member, unstaffed, student, enrollment } = {}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries({ org, tutor, directory, focus, sort, member, unstaffed, student, enrollment })) {
    if (value != null) params.set(key, value)
  }
  if (status !== 'all') params.set('status', status)
  if (order) params.set('order', order)
  if (page) params.set('page', page)
  if (limit) params.set('limit', limit)
  if (query.trim()) params.set('q', query.trim())
  const suffix = params.toString() ? '?' + params.toString() : ''

  return adminRequest(
    '/api/admin/classes/' + suffix,
    undefined,
    'Kakshya could not load classrooms.',
  )
}

export function formatAdminBytes(value) {
  const bytes = Number(value) || 0
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB'
}


export function fetchAdminTeachingRequests({ status = 'pending', query = '', order = 'newest', page = 1, limit = 200 } = {}) {
  const params = new URLSearchParams({ status, order, page, limit })
  if (query.trim()) params.set('q', query.trim())
  return adminRequest(
    '/api/admin/teaching-requests/?' + params.toString(),
    undefined,
    'Kakshya could not load teaching requests.',
  )
}

export function resolveAdminTeachingRequest(requestId, status) {
  return adminRequest(
    '/api/admin/teaching-requests/' + encodeURIComponent(requestId) + '/',
    {
      method: 'PATCH',
      csrf: true,
      body: { status },
    },
    'Kakshya could not resolve this teaching request.',
  )
}

export function fetchAdminSupportCases({
  status = 'active', query = '', owner = 'all', order = 'newest', page = 1, limit = 200,
} = {}) {
  const params = new URLSearchParams({ status, owner, order, page, limit })
  if (query.trim()) params.set('q', query.trim())
  return adminRequest(
    '/api/admin/support-cases/?' + params.toString(),
    undefined,
    'Kakshya could not load support cases.',
  )
}

export function updateAdminSupportCase(caseId, patch) {
  return adminRequest(
    '/api/admin/support-cases/' + encodeURIComponent(caseId) + '/',
    {
      method: 'PATCH',
      csrf: true,
      body: patch,
    },
    'Kakshya could not update this support case.',
  )
}

export function fetchAdminAudit({ query = '', action = '', period = 'all', page, limit } = {}) {
  const params = new URLSearchParams()
  if (period !== 'all') params.set('period', period)
  if (page) params.set('page', page)
  if (limit) params.set('limit', limit)
  if (query.trim()) params.set('q', query.trim())
  if (action.trim()) params.set('action', action.trim())
  const suffix = params.toString() ? '?' + params.toString() : ''

  return adminRequest(
    '/api/admin/audit/' + suffix,
    undefined,
    'Kakshya could not load the audit log.',
  )
}

export function fetchAdminUser(userId) {
  return adminRequest(
    '/api/admin/users/' + encodeURIComponent(userId) + '/',
    undefined,
    'Kakshya could not load this account.',
  )
}

export function createManagedAccount(payload) {
  return adminRequest(
    '/api/admin/accounts/',
    {
      method: 'POST',
      csrf: true,
      body: payload,
    },
    'Kakshya could not create this account.',
  )
}

export function resetManagedPassword(userId, temporaryPassword = '') {
  return adminRequest(
    '/api/admin/accounts/' + encodeURIComponent(userId) + '/password/',
    {
      method: 'POST',
      csrf: true,
      body: temporaryPassword ? { temporary_password: temporaryPassword } : {},
    },
    'Kakshya could not reset this password.',
  )
}

// Human-reviewed institution onboarding. Requests do not activate access;
 // only the staff decision endpoint creates an institution + subscription.
export function fetchAdminInstitutionAccessRequests(status = 'pending') {
  return adminRequest(
    '/api/admin/institution-requests/?status=' + encodeURIComponent(status),
    undefined, 'Kakshya could not load institution applications.',
  )
}

export function reviewAdminInstitutionAccessRequest(requestId, action, values) {
  if (!['approve', 'decline'].includes(action)) {
    return Promise.reject(new Error('Choose a valid application decision.'))
  }
  return adminRequest(
    '/api/admin/institution-requests/' + encodeURIComponent(requestId) + '/' + action + '/',
    { method: 'POST', csrf: true, body: values },
    'Kakshya could not record the institution access decision.',
  )
}

export function fetchAdminInstitutions({ query = '', org } = {}) {
  const params = new URLSearchParams()
  if (org) params.set('org', org)
  if (query.trim()) params.set('q', query.trim())
  const suffix = params.toString() ? '?' + params.toString() : ''

  return adminRequest(
    '/api/admin/institutions/' + suffix,
    undefined,
    'Kakshya could not load institutions.',
  )
}

export function createAdminInstitution(payload) {
  return adminRequest(
    '/api/admin/institutions/',
    {
      method: 'POST',
      csrf: true,
      body: payload,
    },
    'Kakshya could not create this institution.',
  )
}

export function fetchInstitutionDetail(id, filters) {
  const query = filters ? '?' + new URLSearchParams(filters) : ''
  return adminRequest('/api/admin/institutions/' + encodeURIComponent(id) + '/' + query,
    undefined, 'Could not load institution details.')
}

export function updateAdminInstitution(institutionId, patch) {
  return adminRequest(
    '/api/admin/institutions/' + encodeURIComponent(institutionId) + '/',
    {
      method: 'PATCH',
      csrf: true,
      body: patch,
    },
    'Kakshya could not update this institution.',
  )
}

export function assignVerifiedInstitutionOwner(institutionId, values) {
  return adminRequest(
    '/api/admin/institutions/' + encodeURIComponent(institutionId) + '/owner/',
    { method: 'POST', csrf: true, body: values },
    'Kakshya could not assign an institution owner.',
  )
}

export function addInstitutionTeacher(institutionId, identifier) {
  return adminRequest(
    '/api/admin/institutions/' + encodeURIComponent(institutionId) + '/teachers/',
    {
      method: 'POST',
      csrf: true,
      body: { identifier },
    },
    'Kakshya could not add this teacher to the institution.',
  )
}

export function removeInstitutionTeacher(institutionId, membershipId) {
  return adminRequest(
    '/api/admin/institutions/' + encodeURIComponent(institutionId) + '/teachers/' + encodeURIComponent(membershipId) + '/',
    {
      method: 'DELETE',
      csrf: true,
    },
    'Kakshya could not remove this teacher from the institution.',
  )
}

export function fetchPlanDirectory(filters) {
  const params = new URLSearchParams({ ...filters, directory: 'plans' })
  return adminRequest('/api/admin/subscriptions/?' + params, undefined, 'Could not load subscriptions.')
}

export function fetchAdminSubscriptions({ targetType = '', org } = {}) {
  const params = new URLSearchParams()
  if (org) params.set('org', org)
  if (targetType) params.set('target_type', targetType)
  const suffix = params.toString() ? '?' + params.toString() : ''

  return adminRequest(
    '/api/admin/subscriptions/' + suffix,
    undefined,
    'Kakshya could not load subscriptions.',
  )
}

export function createAdminSubscription(payload) {
  return adminRequest(
    '/api/admin/subscriptions/',
    {
      method: 'POST',
      csrf: true,
      body: payload,
    },
    'Kakshya could not create this subscription.',
  )
}

export function updateAdminSubscription(subscriptionId, patch) {
  return adminRequest(
    '/api/admin/subscriptions/' + encodeURIComponent(subscriptionId) + '/',
    {
      method: 'PATCH',
      csrf: true,
      body: patch,
    },
    'Kakshya could not update this subscription.',
  )
}

export function moderateAdminClass(classId, operationalStatus, reason) {
  return adminRequest(
    '/api/admin/classes/' + encodeURIComponent(classId) + '/moderation/',
    {
      method: 'PATCH',
      csrf: true,
      body: {
        operational_status: operationalStatus,
        reason,
      },
    },
    'Kakshya could not update this class status.',
  )
}

export function fetchBilling(filters) {
  return adminRequest('/api/admin/billing/?' + new URLSearchParams(filters), undefined, 'Could not load invoices.')
}

export function recordBilling(body) {
  return adminRequest('/api/admin/billing/', { method: 'POST', csrf: true, body }, 'Could not update the ledger. Refresh to verify the record.')
}
