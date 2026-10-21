// Client-side guidance only: Django remains authoritative for account and token checks.
export function validateEmail(value) {
  const email = String(value || '').trim()
  if (!email) return 'Enter your email address.'
  // Avoid relying only on browser-native validation for keyboard or test clients.
  if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) return 'Enter a valid email address.'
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
