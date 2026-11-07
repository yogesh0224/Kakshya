import { applyDocumentSettings, saveProfile } from './localSettings.js'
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

function getAccounts() {
  const stored = readJson(ACCOUNTS_KEY, null)
  const accounts = Array.isArray(stored) ? stored : (migrateLegacyAccounts() || [])
  const retained = accounts.filter((item) => !isUnchangedSampleAccount(item))

  if (typeof window !== 'undefined') {
    if (retained.length !== accounts.length) {
      // Remove only unchanged synthetic fixture accounts. Preserve any
      // independently created or edited local account records.
      if (retained.length) writeJson(ACCOUNTS_KEY, retained)
      else window.localStorage.removeItem(ACCOUNTS_KEY)
    } else if (!Array.isArray(stored) && retained.length) {
      writeJson(ACCOUNTS_KEY, retained)
    }
  }

  return retained
}

function persistAccounts(accounts) {
  writeJson(ACCOUNTS_KEY, accounts)
}

// An old browser may retain the known synthetic accounts even if no screen
// asks for the legacy account list. Remove only unchanged sample identities
// at module initialization, leaving custom browser records untouched.
function pruneOldSampleAccounts() {
  const existing = readJson(ACCOUNTS_KEY, null)
  if (!Array.isArray(existing) || typeof window === 'undefined') return
  const retained = existing.filter((item) => !isUnchangedSampleAccount(item))
  if (retained.length === existing.length) return
  try {
    if (retained.length) writeJson(ACCOUNTS_KEY, retained)
    else window.localStorage.removeItem(ACCOUNTS_KEY)
  } catch {
    // Continue without blocking normal Django sign-in.
  }
}

pruneOldSampleAccounts()

function createSession(account, mode = 'account') {
  return {
    id: 'session-' + Date.now(),
    userId: account.id,
    name: account.name,
    email: account.email || '',
    username: account.username || '',
    mode,
    createdAt: new Date().toISOString(),
  }
}

function clearServerSessionCaches() {
  if (typeof window === 'undefined') return
  SERVER_SESSION_CACHE_KEYS.forEach((key) => window.localStorage.removeItem(key))
}

function publishSession(session) {
  if (typeof window === 'undefined') return session

  if (session) {
    writeJson(SESSION_KEY, session)
  } else {
    window.localStorage.removeItem(SESSION_KEY)
    window.localStorage.removeItem(LEGACY_SESSION_KEY)
  }

  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { session } }))
  return session
}

function migrateLegacySession() {
  const legacy = readJson(LEGACY_SESSION_KEY, null)
  if (!legacy?.userId) return null
  const account = getAccounts().find((item) => item.id === legacy.userId)
  if (!account) return null
  const session = createSession(account, legacy.mode || 'account')
  writeJson(SESSION_KEY, session)
  return session
}

export function getAuthSession() {
  const session = readJson(SESSION_KEY, null) || migrateLegacySession()
  return session && typeof session === 'object' ? session : null
}

export function acceptServerIdentity(user) {
  if (!user?.id) return null

  const previousUserId = getAuthSession()?.userId
  if (previousUserId && String(previousUserId) !== String(user.id)) {
    void clearPrivateResourceCaches()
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
  saveProfile('account', {
    name: session.name,
    email: session.email,
    phone: session.phone,
    institution: session.institution,
    emailVerified: session.emailVerified,
  })
  applyDocumentSettings('account')
  return session
}

export function clearAuthenticatedSession() {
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

export function loginAccount({ identifier, email, password }) {
  const value = String(identifier || email || '').trim().toLowerCase()
  const account = getAccounts().find((item) =>
    [normalizeEmail(item.email), normalizeUsername(item.username)].filter(Boolean).includes(value),
  )

  if (!account || account.password !== password) {
    return { ok: false, error: 'Email, username or password is incorrect.' }
  }

  if (account.active === false) {
    return { ok: false, error: 'This account is inactive.' }
  }

  const session = createSession(account)
  publishSession(session)
  saveProfile('account', {
    name: account.name,
    email: account.email || '',
    emailVerified: Boolean(account.email) && account.emailVerified !== false,
  })
  applyDocumentSettings('account')
  return { ok: true, session, account }
}

export function registerAccount({ name, email, password }) {
  const normalizedEmail = normalizeEmail(email)
  if (!name?.trim() || !normalizedEmail || !password) {
    return { ok: false, error: 'Complete all required fields.' }
  }

  const accounts = getAccounts()
  if (accounts.some((item) => normalizeEmail(item.email) === normalizedEmail)) {
    return { ok: false, error: 'An account already exists for this email.' }
  }

  const account = {
    id: 'user-' + Date.now(),
    name: name.trim(),
    email: normalizedEmail,
    emailVerified: false,
    username: '',
    password,
    active: true,
    createdAt: new Date().toISOString(),
  }

  persistAccounts([...accounts, account])

  const session = createSession(account)
  publishSession(session)
  saveProfile('account', { name: account.name, email: account.email, emailVerified: false })
  applyDocumentSettings('account')
  return { ok: true, session, account }
}

// Compatibility wrappers while old screens are migrated.
export function login({ email, password }) {
  return loginAccount({ email, password })
}

export function registerTeacher(args) {
  return registerAccount(args)
}

export function loginStudent({ identifier, email, password }) {
  return loginAccount({ identifier: identifier || email, password })
}

function usernameBaseFromName(name) {
  const parts = String(name || '')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  if (!parts.length) return 'learner'
  if (parts.length === 1) return parts[0]
  return (parts[0] + '.' + parts[parts.length - 1]).slice(0, 24)
}

function uniqueUsername(name, accounts) {
  const base = usernameBaseFromName(name)
  let candidate = base
  let suffix = 2
  while (accounts.some((item) => normalizeUsername(item.username) === candidate)) {
    candidate = base + suffix
    suffix += 1
  }
  return candidate
}

function generateTemporaryPassword() {
  const chunk = Math.random().toString(36).slice(2, 6).toUpperCase()
  const digits = String(Math.floor(100 + Math.random() * 900))
  return 'Kakshya@' + chunk + digits
}

export function getStudentAccounts() {
  return getAccounts().filter((item) => item.legacyRole === 'student' || item.provisionedByTeacher)
}

export function getStudentAccount(accountId) {
  return getStudentAccounts().find((item) => item.id === accountId) || null
}

export function provisionStudentAccount({ name, contact = '', managedByClassId = '' }) {
  const cleanName = String(name || '').trim()
  if (!cleanName) return { ok: false, error: 'Enter the learner name.' }

  const accounts = getAccounts()
  const username = uniqueUsername(cleanName, accounts)
  const password = generateTemporaryPassword()
  const account = {
    id: 'user-' + Date.now(),
    name: cleanName,
    username,
    email: normalizeEmail(contact.includes('@') ? contact : ''),
    contact: String(contact || '').trim(),
    password,
    active: true,
    provisionedByTeacher: true,
    managedByClassId: String(managedByClassId || ''),
    legacyRole: 'student',
    createdAt: new Date().toISOString(),
    credentialUpdatedAt: new Date().toISOString(),
  }

  persistAccounts([...accounts, account])
  return { ok: true, account, credentials: { username, password } }
}

export function resetStudentCredentialPassword(accountId) {
  const accounts = getAccounts()
  const index = accounts.findIndex((item) => item.id === accountId)
  if (index < 0) return { ok: false, error: 'Account not found.' }

  const password = generateTemporaryPassword()
  const next = [...accounts]
  next[index] = { ...next[index], password, credentialUpdatedAt: new Date().toISOString() }
  persistAccounts(next)
  return { ok: true, account: next[index], credentials: { username: next[index].username, password } }
}

export function setStudentAccountActive(accountId, active) {
  const accounts = getAccounts()
  const index = accounts.findIndex((item) => item.id === accountId)
  if (index < 0) return { ok: false, error: 'Account not found.' }

  const next = [...accounts]
  next[index] = { ...next[index], active: Boolean(active) }
  persistAccounts(next)
  return { ok: true, account: next[index] }
}

export function updateCurrentAccountProfile({ name, email }) {
  const session = getAuthSession()
  if (!session?.userId) return { ok: false, error: 'No active account session.' }

  const cleanName = String(name || '').trim()
  const cleanEmail = normalizeEmail(email)

  if (!cleanName) return { ok: false, error: 'Enter your name.' }

  const accounts = getAccounts()
  const index = accounts.findIndex((item) => item.id === session.userId)
  if (index < 0) return { ok: false, error: 'Account not found.' }

  if (
    cleanEmail &&
    accounts.some((item, itemIndex) => itemIndex !== index && normalizeEmail(item.email) === cleanEmail)
  ) {
    return { ok: false, error: 'Another account already uses this email.' }
  }

  const emailChanged = normalizeEmail(accounts[index].email) !== cleanEmail
  const next = [...accounts]
  const emailVerified = cleanEmail
    ? !emailChanged && getUserEmailVerification(accounts[index])
    : false

  next[index] = {
    ...next[index],
    name: cleanName,
    email: cleanEmail,
    emailVerified,
  }
  persistAccounts(next)

  const profilePatch = {
    name: cleanName,
    email: cleanEmail,
    emailVerified,
  }

  saveProfile('account', profilePatch)

  const nextSession = {
    ...session,
    name: cleanName,
    email: cleanEmail,
  }
  publishSession(nextSession)
  applyDocumentSettings('account')

  return { ok: true, account: next[index], session: nextSession, emailChanged }
}

function getUserEmailVerification(account) {
  return account?.emailVerified !== false && Boolean(account?.email)
}

export function logout() {
  clearServerSessionCaches()
  publishSession(null)
  applyDocumentSettings('account')
}

export function requestPasswordReset({ email }) {
  const normalizedEmail = normalizeEmail(email)
  const account = getAccounts().find((item) => normalizeEmail(item.email) === normalizedEmail)

  if (account) {
    writeJson(RESET_KEY, { email: normalizedEmail, requestedAt: new Date().toISOString() })
  } else if (typeof window !== 'undefined') {
    window.localStorage.removeItem(RESET_KEY)
  }

  return { ok: true, accountFound: Boolean(account) }
}

export function getPendingPasswordReset() {
  return readJson(RESET_KEY, null)
}

export function resetPassword({ password }) {
  const pending = getPendingPasswordReset()
  if (!pending) return { ok: false, error: 'This reset session has expired. Request a new reset.' }

  const accounts = getAccounts()
  const index = accounts.findIndex((item) => normalizeEmail(item.email) === normalizeEmail(pending.email))
  if (index < 0) return { ok: false, error: 'This account could not be found.' }

  const next = [...accounts]
  next[index] = { ...next[index], password }
  persistAccounts(next)
  if (typeof window !== 'undefined') window.localStorage.removeItem(RESET_KEY)
  return { ok: true, email: pending.email }
}

export function subscribeToAuthChanges(listener) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, listener)
  return () => window.removeEventListener(EVENT_NAME, listener)
}

export const demoCredentials = {
  account: { email: 'suresh@example.com', password: 'Kakshya123' },
  learner: { username: 'aarav', email: 'aarav@example.com', password: 'Kakshya123' },
  teacher: { email: 'suresh@example.com', password: 'Kakshya123' },
  student: { username: 'aarav', email: 'aarav@example.com', password: 'Kakshya123' },
}
