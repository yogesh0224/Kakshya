import { requestKakshya } from './authenticateApi'

function supportError(payload, fallback) {
  const detail = payload?.detail
  if (Array.isArray(detail)) return detail.join(' ')
  if (typeof detail === 'string' && detail.trim()) return detail
  return fallback
}

async function supportRequest(path, options, fallback) {
  const { response, payload } = await requestKakshya(path, options)
  if (!response.ok) {
    throw new Error(supportError(payload, fallback))
  }
  return payload
}

export function fetchSupportCases() {
  return supportRequest(
    '/api/support/cases/',
    undefined,
    'Kakshya could not load your support cases.',
  )
}

export function createSupportCase({ category, subject, message, classroomId = '' }) {
  return supportRequest(
    '/api/support/cases/',
    {
      method: 'POST',
      csrf: true,
      body: {
        category,
        subject,
        message,
        ...(classroomId ? { classroom_id: classroomId } : {}),
      },
    },
    'Kakshya could not send your support request.',
  )
}
