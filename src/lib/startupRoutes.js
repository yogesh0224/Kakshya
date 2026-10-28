// Public pages never require Django verification. Join and managed-password pages do.
const PUBLIC_PATHS = new Set([
  '/', '/auth', '/auth/login', '/auth/register',
  '/auth/teacher/login', '/auth/teacher/register', '/auth/student/login',
  '/auth/forgot-password', '/auth/reset-password',
])

export function isPublicStartupPath(pathname) {
  const canonical = pathname === '/' ? pathname : pathname.replace(/\/+$/, '')
  return PUBLIC_PATHS.has(canonical)
}
