import { applyDocumentSettings, clearPrivateProfile, saveProfile } from './localSettings.js'
import { clearPrivateResourceCaches } from './offlineResourceCache.js'

const ACCOUNTS_KEY = 'kakshya:auth-accounts:v2'
const LEGACY_ACCOUNTS_KEY = 'kakshya:auth-accounts:v1'
const SESSION_KEY = 'kakshya:auth-session:v2'
const LEGACY_SESSION_KEY = 'kakshya:auth-session:v1'
const RESET_KEY = 'kakshya:auth-reset:v2'
const EVENT_NAME = 'kakshya:auth-changed'
const SERVER_SESSION_CACHE_KEYS = [
  'kakshya:server-classes:v1',
  'kakshya:server-class-memberships:v1',
  'kakshya:server-class-join-requests:v1',
  'kakshya:server-class-resources:v1',
  'kakshya:server-class-resources:v2',
  'kakshya:server-class-memories:v1',
]

// The old sample identities were once created with known passwords in
// localStorage. These are not real Kakshya accounts and must never be
// provisioned automatically on a teacher's or student's browser.
const SAMPLE_ACCOUNT_IDENTITIES = [
  ['teacher-suresh', 'suresh', 'Suresh Adhikari'],
  ['student-aarav', 'aarav', 'Aarav Shrestha'],
  ['student-sagar', 'sagar.bista', 'Sagar Bista'],
  ['student-anita', 'anita.lama', 'Anita Lama'],
]

function isUnchangedSampleAccount(account) {
  return SAMPLE_ACCOUNT_IDENTITIES.some(([id, username, name]) => (
    account?.id === id && account.username === username &&
    account.name === name && account.password === 'Kakshya123'
  ))
}

function readJson(key, fallback) {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key, value) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(key, JSON.stringify(value))
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase()
}

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '')
}

function normalizeLegacyAccount(item) {
  if (!item) return null
  return {
    ...item,
    active: item.active !== false,
    legacyRole: item.legacyRole || item.role || null,
    role: undefined,
  }
}

function migrateLegacyAccounts() {
  const legacy = readJson(LEGACY_ACCOUNTS_KEY, null)
  if (!Array.isArray(legacy)) return null
  return legacy.map(normalizeLegacyAccount).filter(Boolean)
}

// Legacy browser accounts are retained as read-only migration metadata.
// Passwords from older browser-only builds are removed, while classroom drafts
// and other account fields remain intact.
function stripLegacyPasswords(accounts) {
  return accounts.filter((item) => item && typeof item === 'object')
    .map(({ password: _discardedPassword, ...account }) => account)
}

function scrubLegacyBrowserCredentials() {
  if (typeof window === 'undefined') return
  for (const key of [ACCOUNTS_KEY, LEGACY_ACCOUNTS_KEY]) {
    const stored = readJson(key, null)
    if (!Array.isArray(stored)) continue
    const cleaned = stripLegacyPasswords(stored.filter((item) => !isUnchangedSampleAccount(item)))
    if (cleaned.length === stored.length && stored.every((item) => item && !Object.prototype.hasOwnProperty.call(item, 'password'))) continue
    try {
      if (cleaned.length) writeJson(key, cleaned)
      else window.localStorage.removeItem(key)
    } catch {
      // Storage may be blocked; never use stored accounts for authentication.
    }
  }
  try {
    window.localStorage.removeItem(RESET_KEY)
  } catch {
    // Old browser reset requests were not server-authorized.
  }
}

scrubLegacyBrowserCredentials()

// Older builds stored the full teacher/student profile and role flags in
// localStorage. Keep only a non-secret hint for the /api/auth/me/ round trip.
function scrubOldBrowserSession() {
  if (typeof window === 'undefined') return
  const stored = readJson(SESSION_KEY, null)
  const valid = stored?.authSource === 'django' &&
    typeof stored.userId === 'string' && Boolean(stored.userId)
  try {
    if (valid) {
      writeJson(SESSION_KEY, { userId: stored.userId, authSource: 'django' })
    } else {
      window.localStorage.removeItem(SESSION_KEY)
    }
    window.localStorage.removeItem(LEGACY_SESSION_KEY)
  } catch {
    // Failure to scrub does not turn storage into a trusted login.
  }
}

scrubOldBrowserSession()

function getAccounts() {
  // Also scrub legacy data written after module initialization (other tabs or
  // restored browser storage), without treating it as a valid login source.
  scrubLegacyBrowserCredentials()
  const stored = readJson(ACCOUNTS_KEY, null)
  const accounts = Array.isArray(stored) ? stored : (migrateLegacyAccounts() || [])
  return stripLegacyPasswords(accounts.filter((item) => !isUnchangedSampleAccount(item)))
}

const LEGACY_AUTH_DISABLED = 'Use Kakshya sign-in or account recovery. Browser-only accounts are no longer supported.'
function legacyAuthUnavailable() {
  return { ok: false, error: LEGACY_AUTH_DISABLED }
}

let verifiedSession = null
// Monotonic in-memory fence; never restore it from browser storage.
let authRevision = 0

export function getAuthRevision() { return authRevision }

function clearServerSessionCaches() {
  if (typeof window === 'undefined') return
  SERVER_SESSION_CACHE_KEYS.forEach((key) => window.localStorage.removeItem(key))
}

// Local storage is only a reload hint. It cannot grant access to any route;
// a new tab must first validate the HttpOnly session cookie against Django.
export function getSessionHint() {
  const stored = readJson(SESSION_KEY, null)
  return stored?.authSource === 'django' && typeof stored.userId === 'string' && stored.userId
    ? { userId: stored.userId, authSource: 'django' }
    : null
}

function publishSession(session) {
  authRevision += 1
  verifiedSession = session || null
  clearPrivateProfile()
  if (typeof window === 'undefined') return verifiedSession
  if (session) {
    writeJson(SESSION_KEY, { userId: session.userId, authSource: 'django' })
  } else {
    window.localStorage.removeItem(SESSION_KEY)
  }
  window.localStorage.removeItem(LEGACY_SESSION_KEY)
  if (session) saveProfile('account', {
    name: session.name, email: session.email, phone: session.phone,
    institution: session.institution, emailVerified: session.emailVerified,
  })
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { session: verifiedSession } }))
  return verifiedSession
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== SESSION_KEY) return
    // Even an anonymous bootstrap /me request must not survive another tab's change.
    if (!verifiedSession) { authRevision += 1; return }
    const hint = getSessionHint()
    if (hint?.userId === verifiedSession.userId) return
    // A logout or account switch in another tab must revoke this tab's UI.
    authRevision += 1
    verifiedSession = null
    clearPrivateProfile()
    clearServerSessionCaches()
    void clearPrivateResourceCaches()
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { session: null } }))
  })
}

export function getAuthSession() {
  return verifiedSession
}

export function acceptServerIdentity(user) {
  if (!user?.id) return null

  const previousUserId = verifiedSession?.userId || getSessionHint()?.userId
  if (previousUserId && String(previousUserId) !== String(user.id)) {
    void clearPrivateResourceCaches()
    clearServerSessionCaches()
  }
  const session = {
    id: 'django-session:' + user.id,
    userId: String(user.id),
    name: String(user.name || '').trim() || user.email || user.username || 'Kakshya user',
    email: String(user.email || ''),
    emailVerified: user.email_verified === true,
    pendingEmail: String(user.pending_email || ''),
    phone: String(user.phone || ''),
    institution: String(user.institution || ''),
    username: String(user.username || ''),
    teachingEnabled: Boolean(user.teaching_enabled),
    canCreatePersonalClass: user.can_create_personal_class != null
      ? Boolean(user.can_create_personal_class)
      : Boolean(user.teaching_enabled),
    isStaff: Boolean(user.is_staff),
    isSuperuser: Boolean(user.is_superuser),
    isActive: user.is_active !== false,
    mustChangePassword: Boolean(user.must_change_password),
    authSource: 'django',
    createdAt: new Date().toISOString(),
  }

  publishSession(session)
  applyDocumentSettings('account')
  return session
}

export function clearAuthenticatedSession() {
  verifiedSession = null
  void clearPrivateResourceCaches()
  clearServerSessionCaches()
  publishSession(null)
  applyDocumentSettings('account')
}

export function getAccount(accountId) {
  return getAccounts().find((item) => item.id === accountId) || null
}

export function isAuthenticated() {
  return Boolean(getAuthSession())
}

// Compatibility exports cannot authenticate, register or grant local access.
export function loginAccount() { return legacyAuthUnavailable() }
export function registerAccount() { return legacyAuthUnavailable() }
export function login() { return legacyAuthUnavailable() }
export function registerTeacher() { return legacyAuthUnavailable() }
export function loginStudent() { return legacyAuthUnavailable() }

export function getStudentAccounts() {
  return getAccounts().filter((item) => item.legacyRole === 'student' || item.provisionedByTeacher)
}

export function getStudentAccount(accountId) {
  return getStudentAccounts().find((item) => item.id === accountId) || null
}

// Managed accounts and password resets must be performed through Django.
export function provisionStudentAccount() { return legacyAuthUnavailable() }
export function resetStudentCredentialPassword() { return legacyAuthUnavailable() }
export function setStudentAccountActive() { return legacyAuthUnavailable() }
export function updateCurrentAccountProfile() { return legacyAuthUnavailable() }

export function logout() {
  clearAuthenticatedSession()
}

export function requestPasswordReset() { return legacyAuthUnavailable() }
export function getPendingPasswordReset() { return null }
export function resetPassword() { return legacyAuthUnavailable() }

export function subscribeToAuthChanges(listener) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, listener)
  return () => window.removeEventListener(EVENT_NAME, listener)
}

// Compatibility export only: no shared passwords in the browser bundle.
export const demoCredentials = {}
