import { getOwnedClassIds, getTeachingClassIds } from './localMemberships'

const STORAGE_KEY = 'kakshya:teaching-access:v1'
const EVENT_NAME = 'kakshya:teaching-access-changed'

const seedAccess = [
  {
    userId: 'teacher-suresh',
    status: 'approved',
    plan: 'pilot',
    source: 'seed',
    approvedAt: '2026-09-01T08:00:00.000Z',
    createdAt: '2026-09-01T08:00:00.000Z',
  },
]

function readStore() {
  if (typeof window === 'undefined') return []

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seedAccess))
      return seedAccess
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeStore(items) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  window.dispatchEvent(new Event(EVENT_NAME))
}

function migrateExistingTeacher(userId) {
  if (!userId) return null
  const teachingClassIds = getTeachingClassIds(userId)
  if (!teachingClassIds.length) return null

  const access = {
    userId,
    status: 'approved',
    plan: 'legacy-pilot',
    source: 'membership-migration',
    approvedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  }

  const current = readStore()
  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return access
}

export function getTeachingAccess(userId) {
  if (!userId) return { userId: '', status: 'none', plan: null }

  const current = readStore().find((item) => item.userId === userId)
  if (current) return current

  return migrateExistingTeacher(userId) || {
    userId,
    status: 'none',
    plan: null,
  }
}

function isTrialExpired(access) {
  if (access?.status !== 'trial' || !access?.trialEndsAt) return false
  return new Date(access.trialEndsAt).getTime() < Date.now()
}

export function hasTeachingAccess(userId) {
  const access = getTeachingAccess(userId)
  if (access.status === 'approved') return true
  if (access.status === 'trial') return !isTrialExpired(access)
  return false
}

export function canCreateClass(userId) {
  const access = getTeachingAccess(userId)
  if (access.status === 'approved') return true
  if (access.status !== 'trial' || isTrialExpired(access)) return false

  const maxClasses = Number(access.limits?.classes || 1)
  return getOwnedClassIds(userId).length < maxClasses
}

export function requestTeachingAccess({
  userId,
  name,
  email = '',
  teachingContext = '',
  subjects = '',
  studentCount = '',
  phone = '',
  note = '',
}) {
  if (!userId) return { ok: false, error: 'Sign in before requesting teaching access.' }
  if (!String(teachingContext).trim() || !String(subjects).trim()) {
    return { ok: false, error: 'Tell us how and what you plan to teach.' }
  }

  const current = readStore()
  const existing = current.find((item) => item.userId === userId)

  if (existing && ['trial', 'approved'].includes(existing.status)) {
    return { ok: true, access: existing, alreadyEnabled: true }
  }

  const access = {
    userId,
    status: 'requested',
    plan: null,
    source: 'application',
    requestedAt: new Date().toISOString(),
    createdAt: existing?.createdAt || new Date().toISOString(),
    application: {
      name: String(name || '').trim(),
      email: String(email || '').trim(),
      phone: String(phone || '').trim(),
      teachingContext: String(teachingContext || '').trim(),
      subjects: String(subjects || '').trim(),
      studentCount: String(studentCount || '').trim(),
      note: String(note || '').trim(),
    },
  }

  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return { ok: true, access }
}

export function grantTeachingTrial(userId, {
  days = 14,
  maxClasses = 1,
  maxLiveSessions = 3,
} = {}) {
  if (!userId) return { ok: false, error: 'User is required.' }

  const now = new Date()
  const trialEndsAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString()
  const current = readStore()
  const existing = current.find((item) => item.userId === userId)

  const access = {
    ...existing,
    userId,
    status: 'trial',
    plan: 'free_trial',
    source: existing?.source || 'team-review',
    trialStartedAt: now.toISOString(),
    trialEndsAt,
    limits: {
      classes: maxClasses,
      liveSessions: maxLiveSessions,
    },
    createdAt: existing?.createdAt || now.toISOString(),
  }

  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return { ok: true, access }
}

export function approveTeachingAccess(userId, { plan = 'starter' } = {}) {
  if (!userId) return { ok: false, error: 'User is required.' }

  const current = readStore()
  const existing = current.find((item) => item.userId === userId)
  const access = {
    ...existing,
    userId,
    status: 'approved',
    plan,
    approvedAt: new Date().toISOString(),
    createdAt: existing?.createdAt || new Date().toISOString(),
  }

  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return { ok: true, access }
}

export function suspendTeachingAccess(userId) {
  if (!userId) return { ok: false, error: 'User is required.' }

  const current = readStore()
  const existing = current.find((item) => item.userId === userId)
  const access = {
    ...existing,
    userId,
    status: 'suspended',
    suspendedAt: new Date().toISOString(),
    createdAt: existing?.createdAt || new Date().toISOString(),
  }

  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return { ok: true, access }
}

export function getTeachingAccessStatusLabel(access) {
  const value = access?.status || 'none'
  if (value === 'requested') return 'Under review'
  if (value === 'trial') return isTrialExpired(access) ? 'Trial ended' : 'Teaching trial'
  if (value === 'approved') return 'Teaching enabled'
  if (value === 'suspended') return 'Teaching paused'
  return 'Not enabled'
}

export function subscribeToTeachingAccess(callback) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, callback)
  return () => window.removeEventListener(EVENT_NAME, callback)
}
