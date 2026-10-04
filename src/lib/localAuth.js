import { saveProfile } from './localSettings'

const ACCOUNTS_KEY = 'kakshya:auth-accounts:v1'
const SESSION_KEY = 'kakshya:auth-session:v1'
const RESET_KEY = 'kakshya:auth-reset:v1'
const EVENT_NAME = 'kakshya:auth-changed'

const seedAccounts = [
  {
    id: 'teacher-suresh',
    role: 'teacher',
    name: 'Suresh Adhikari',
    email: 'suresh@example.com',
    password: 'Kakshya123',
  },
  {
    id: 'student-aarav',
    role: 'student',
    name: 'Aarav Shrestha',
    username: 'aarav',
    email: 'aarav@example.com',
    password: 'Kakshya123',
    active: true,
    provisionedByTeacher: true,
    createdAt: '2026-09-20T10:00:00.000Z',
  },
  {
    id: 'student-sagar',
    role: 'student',
    name: 'Sagar Bista',
    username: 'sagar.bista',
    email: '',
    password: 'Kakshya123',
    active: true,
    provisionedByTeacher: true,
    createdAt: '2026-09-29T09:00:00.000Z',
  },
  {
    id: 'student-anita',
    role: 'student',
    name: 'Anita Lama',
    username: 'anita.lama',
    email: '',
    password: 'Kakshya123',
    active: true,
    provisionedByTeacher: true,
    createdAt: '2026-09-29T09:30:00.000Z',
  },
]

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

function getAccounts() {
  const stored = readJson(ACCOUNTS_KEY, null)
  if (!Array.isArray(stored)) {
    writeJson(ACCOUNTS_KEY, seedAccounts)
    return seedAccounts
  }

  const storedById = new Map(stored.map((item) => [item.id, item]))
  const mergedSeeds = seedAccounts.map((seed) => ({
    ...seed,
    ...(storedById.get(seed.id) || {}),
  }))
  const custom = stored.filter((item) => !seedAccounts.some((seed) => seed.id === item.id))
  const merged = [...mergedSeeds, ...custom]

  if (JSON.stringify(merged) !== JSON.stringify(stored)) {
    writeJson(ACCOUNTS_KEY, merged)
  }

  return merged
}

function persistAccounts(accounts) {
  writeJson(ACCOUNTS_KEY, accounts)
}

function publishSession(session) {
  if (typeof window === 'undefined') return session

  if (session) {
    writeJson(SESSION_KEY, session)
  } else {
    window.localStorage.removeItem(SESSION_KEY)
  }

  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { session } }))
  return session
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase()
}

function normalizeUsername(value) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '')
}

function usernameBaseFromName(name) {
  const parts = String(name || '')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  if (!parts.length) return 'student'
  if (parts.length === 1) return parts[0]
  return (parts[0] + '.' + parts[parts.length - 1]).slice(0, 24)
}

function uniqueStudentUsername(name, accounts) {
  const base = usernameBaseFromName(name)
  let candidate = base
  let suffix = 2

  while (accounts.some((item) => item.role === 'student' && normalizeUsername(item.username) === candidate)) {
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

function createSession(account, mode = 'account') {
  return {
    id: 'session-' + Date.now(),
    userId: account.id,
    role: account.role,
    name: account.name,
    email: account.email || '',
    mode,
    username: account.username || '',
    createdAt: new Date().toISOString(),
  }
}

export function getAuthSession() {
  const session = readJson(SESSION_KEY, null)
  return session && typeof session === 'object' ? session : null
}

export function isAuthenticated(role) {
  const session = getAuthSession()
  return Boolean(session && (!role || session.role === role))
}

export function login({ role, email, password }) {
  const normalizedEmail = normalizeEmail(email)
  const account = getAccounts().find(
    (item) => item.role === role && normalizeEmail(item.email) === normalizedEmail,
  )

  if (!account || account.password !== password) {
    return { ok: false, error: 'Email or password is incorrect.' }
  }

  const session = createSession(account)
  saveProfile(role, {
    name: account.name,
    email: account.email,
    emailVerified: true,
  })
  publishSession(session)
  return { ok: true, session }
}

export function registerTeacher({ name, email, password }) {
  const normalizedEmail = normalizeEmail(email)
  if (!name?.trim() || !normalizedEmail || !password) {
    return { ok: false, error: 'Complete all required fields.' }
  }

  const accounts = getAccounts()
  if (accounts.some((item) => normalizeEmail(item.email) === normalizedEmail)) {
    return { ok: false, error: 'An account already exists for this email.' }
  }

  const account = {
    id: 'teacher-' + Date.now(),
    role: 'teacher',
    name: name.trim(),
    email: normalizedEmail,
    password,
  }

  persistAccounts([...accounts, account])
  saveProfile('teacher', {
    name: account.name,
    email: account.email,
    emailVerified: true,
  })

  const session = createSession(account)
  publishSession(session)
  return { ok: true, session }
}

export function loginStudent({ identifier, email, password }) {
  const value = String(identifier || email || '').trim().toLowerCase()
  const account = getAccounts().find(
    (item) =>
      item.role === 'student' &&
      [normalizeEmail(item.email), String(item.username || '').trim().toLowerCase()].includes(value),
  )

  if (!account || account.password !== password) {
    return { ok: false, error: 'Username or password is incorrect.' }
  }

  if (account.active === false) {
    return { ok: false, error: 'This student account is inactive. Ask your teacher to restore access.' }
  }

  const session = createSession(account)
  saveProfile('student', {
    name: account.name,
    email: account.email,
    emailVerified: Boolean(account.email),
  })
  publishSession(session)
  return { ok: true, session }
}

export function getStudentAccounts() {
  return getAccounts().filter((item) => item.role === 'student')
}

export function getStudentAccount(accountId) {
  return getStudentAccounts().find((item) => item.id === accountId) || null
}

export function provisionStudentAccount({ name, contact = '' }) {
  const cleanName = String(name || '').trim()
  if (!cleanName) return { ok: false, error: 'Enter the student name.' }

  const accounts = getAccounts()
  const username = uniqueStudentUsername(cleanName, accounts)
  const password = generateTemporaryPassword()
  const account = {
    id: 'student-' + Date.now(),
    role: 'student',
    name: cleanName,
    username,
    email: normalizeEmail(contact.includes('@') ? contact : ''),
    contact: String(contact || '').trim(),
    password,
    active: true,
    provisionedByTeacher: true,
    createdAt: new Date().toISOString(),
    credentialUpdatedAt: new Date().toISOString(),
  }

  persistAccounts([...accounts, account])
  return { ok: true, account, credentials: { username, password } }
}

export function resetStudentCredentialPassword(accountId) {
  const accounts = getAccounts()
  const index = accounts.findIndex((item) => item.id === accountId && item.role === 'student')
  if (index < 0) return { ok: false, error: 'Student account not found.' }

  const password = generateTemporaryPassword()
  const next = [...accounts]
  next[index] = {
    ...next[index],
    password,
    credentialUpdatedAt: new Date().toISOString(),
  }
  persistAccounts(next)
  return { ok: true, account: next[index], credentials: { username: next[index].username, password } }
}

export function setStudentAccountActive(accountId, active) {
  const accounts = getAccounts()
  const index = accounts.findIndex((item) => item.id === accountId && item.role === 'student')
  if (index < 0) return { ok: false, error: 'Student account not found.' }

  const next = [...accounts]
  next[index] = { ...next[index], active: Boolean(active) }
  persistAccounts(next)
  return { ok: true, account: next[index] }
}

export function createStudentJoinSession(name) {
  const cleanName = String(name || '').trim()
  if (!cleanName) return { ok: false, error: 'Enter your name to continue.' }

  const account = {
    id: 'student-guest-' + cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now(),
    role: 'student',
    name: cleanName,
    email: '',
  }

  saveProfile('student', { name: cleanName })
  const session = createSession(account, 'class-join')
  publishSession(session)
  return { ok: true, session }
}

export function logout() {
  publishSession(null)
}

export function requestPasswordReset({ role, email }) {
  const normalizedEmail = normalizeEmail(email)
  const account = getAccounts().find(
    (item) => item.role === role && normalizeEmail(item.email) === normalizedEmail,
  )

  if (account) {
    writeJson(RESET_KEY, {
      role,
      email: normalizedEmail,
      requestedAt: new Date().toISOString(),
    })
  } else if (typeof window !== 'undefined') {
    window.localStorage.removeItem(RESET_KEY)
  }

  return {
    ok: true,
    accountFound: Boolean(account),
  }
}

export function getPendingPasswordReset() {
  return readJson(RESET_KEY, null)
}

export function resetPassword({ password }) {
  const pending = getPendingPasswordReset()
  if (!pending) return { ok: false, error: 'This reset session has expired. Request a new reset.' }

  const accounts = getAccounts()
  const index = accounts.findIndex(
    (item) => item.role === pending.role && normalizeEmail(item.email) === normalizeEmail(pending.email),
  )

  if (index < 0) return { ok: false, error: 'This account could not be found.' }

  const next = [...accounts]
  next[index] = { ...next[index], password }
  persistAccounts(next)

  if (typeof window !== 'undefined') window.localStorage.removeItem(RESET_KEY)
  return { ok: true, role: pending.role, email: pending.email }
}

export function subscribeToAuthChanges(listener) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, listener)
  return () => window.removeEventListener(EVENT_NAME, listener)
}

export const demoCredentials = {
  teacher: { email: 'suresh@example.com', password: 'Kakshya123' },
  student: { username: 'aarav', email: 'aarav@example.com', password: 'Kakshya123' },
}
