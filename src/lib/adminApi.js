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

export function fetchAdminUsers({ query = '', status = 'all', teaching = 'all' } = {}) {
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  if (status !== 'all') params.set('status', status)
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

export function fetchAdminClasses({ query = '' } = {}) {
  const params = new URLSearchParams()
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


export function fetchAdminTeachingRequests({ status = 'pending' } = {}) {
  const params = new URLSearchParams()
  if (status !== 'all') params.set('status', status)
  const suffix = params.toString() ? '?' + params.toString() : ''

  return adminRequest(
    '/api/admin/teaching-requests/' + suffix,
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

export function fetchAdminSupportCases({ status = 'active', query = '' } = {}) {
  const params = new URLSearchParams()
  if (status !== 'all') params.set('status', status)
  if (query.trim()) params.set('q', query.trim())
  const suffix = params.toString() ? '?' + params.toString() : ''

  return adminRequest(
    '/api/admin/support-cases/' + suffix,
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

export function fetchAdminAudit({ query = '', action = '' } = {}) {
  const params = new URLSearchParams()
  if (query.trim()) params.set('q', query.trim())
  if (action.trim()) params.set('action', action.trim())
  const suffix = params.toString() ? '?' + params.toString() : ''

  return adminRequest(
    '/api/admin/audit/' + suffix,
    undefined,
    'Kakshya could not load the audit log.',
  )
}

