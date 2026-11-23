// Only the institution application endpoint uses these user-facing fallbacks.
// Preserve backend validation messages (especially email verification) for 4xx.
export function institutionAccessErrorMessage(status, payload) {
  if (status === 404) {
    return 'Institution applications are unavailable right now. Please retry or contact Kakshya support.'
  }
  if (status === 502 || status === 503 || status === 504) {
    return 'The institution service is temporarily unavailable. Please try again later.'
  }
  if (status >= 500) {
    return 'We couldn't complete your request right now. Please try again later.'
  }
  if (status === 401) {
    return 'Your session has expired. Please sign in again to continue.'
  }
  if (typeof payload?.detail === 'string' && payload.detail.trim()) {
    return payload.detail
  }
  if (Array.isArray(payload?.detail) && payload.detail.every((item) => typeof item === 'string')) {
    return payload.detail.join(' ')
  }
  return 'We could not complete the institution request. Please try again.'
}
