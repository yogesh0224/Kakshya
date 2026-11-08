// Keep intentionally disabled classroom endpoints distinct from missing URLs,
// nonexistent class records and ordinary authorization errors. DRF returns 404
// when a feature flag is off; status alone cannot explain what went wrong.
export function classroomFailure(status, payload, fallback = 'Classroom request failed.') {
  const detail = typeof payload?.detail === 'string' ? payload.detail.trim()
    : Array.isArray(payload?.detail) ? payload.detail.join(' ') : ''
  if (status === 404) {
    if (/\b(?:classroom|institution classroom)\b.*\b(?:not enabled|disabled)\b/i.test(detail)) {
      return { kind: 'disabled', error: 'Classroom setup is turned off in this backend.' }
    }
    return {
      kind: 'not_found',
      error: 'Classroom setup was not found. Check the selected class and that Django is running the matching branch.',
    }
  }
  if (status === 403) {
    return { kind: 'forbidden', error: detail || 'You do not have permission to manage this classroom.' }
  }
  if (status === 401) {
    return { kind: 'unauthorized', error: 'Your personal session expired. Sign in again.' }
  }
  return { kind: 'error', error: detail || fallback }
}
