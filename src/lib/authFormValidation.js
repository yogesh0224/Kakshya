// Client-side guidance only: Django remains authoritative for account and token checks.
export function validateEmail(value) {
  const email = String(value || '').trim()
  if (!email) return 'Enter your email address.'
  // Avoid relying only on browser-native validation for keyboard or test clients.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.'
  return ''
}

export function validateLogin({ identifier, password }) {
  if (!String(identifier || '').trim()) return 'Enter your email or username.'
  if (!password) return 'Enter your password.'
  return ''
}

export function validateRegistration({ name, email, password }) {
  if (!String(name || '').trim()) return 'Enter your full name.'
  const emailError = validateEmail(email)
  if (emailError) return emailError
  if (String(password || '').length < 8) return 'Use at least 8 characters for your password.'
  return ''
}

export function validatePasswordPair({ password, confirm }) {
  if (String(password || '').length < 8) return 'Use at least 8 characters for your password.'
  if (password !== confirm) return 'Passwords do not match.'
  return ''
}


// Treat a fragment as one proof; never combine half of it with a legacy query.
export function readPasswordResetProof({ search = '', hash = '' }) {
  const fragment = new URLSearchParams(hash.replace(/^#/, ''))
  const query = new URLSearchParams(search)
  const params = fragment.has('uid') || fragment.has('token') ? fragment : query
  return { uid: params.get('uid') || '', token: params.get('token') || '' }
}

export function scrubPasswordResetUrl(href) {
  const url = new URL(href)
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''))
  const hasFragmentProof = fragment.has('uid') || fragment.has('token')
  if (!hasFragmentProof && !url.searchParams.has('uid') && !url.searchParams.has('token')) return null
  url.searchParams.delete('uid')
  url.searchParams.delete('token')
  if (hasFragmentProof) {
    fragment.delete('uid')
    fragment.delete('token')
    url.hash = fragment.toString()
  }
  return url.pathname + url.search + url.hash
}
