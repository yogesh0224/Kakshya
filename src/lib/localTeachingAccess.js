import { getOwnedClassIds } from './localMemberships'
import { getAuthSession } from './localAuth'
import { normalizeTeachingMode } from './teachingSessionMode'

const STORAGE_KEY = 'kakshya:teaching-access:v2'
const LEGACY_STORAGE_KEY = 'kakshya:teaching-access:v1'
const EVENT_NAME = 'kakshya:teaching-access-changed'
const TEAM_ISSUER = 'kakshya-team'

const seedAccess = [
  {
    userId: 'teacher-suresh',
    status: 'approved',
    teacherProfile: {
      id: 'teacher-profile-suresh',
      status: 'verified',
      createdBy: TEAM_ISSUER,
    },
    issuedBy: TEAM_ISSUER,
    plan: 'pilot',
    subscription: {
      status: 'active',
      plan: 'pilot',
      startedAt: '2026-09-01T08:00:00.000Z',
    },
    approvedAt: '2026-09-01T08:00:00.000Z',
    createdAt: '2026-09-01T08:00:00.000Z',
  },
]

function readJson(key) {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function writeStore(items) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  window.dispatchEvent(new Event(EVENT_NAME))
}

function migrateLegacyStore() {
  const legacy = readJson(LEGACY_STORAGE_KEY) || []
  const migrated = []

  legacy.forEach((item) => {
    if (item.userId === 'teacher-suresh') return

    if (item.status === 'requested' || item.application) {
      migrated.push({
        userId: item.userId,
        status: 'requested',
        teacherProfile: {
          status: 'pending',
          createdBy: null,
        },
        issuedBy: null,
        plan: null,
        subscription: { status: 'none', plan: null },
        requestedAt: item.requestedAt || item.createdAt || new Date().toISOString(),
        createdAt: item.createdAt || new Date().toISOString(),
        application: item.application || null,
        migrationNote: 'Teaching access must be re-issued by the Kakshya team.',
      })
    }
  })

  const initial = [...seedAccess, ...migrated.filter((item) => item.userId !== 'teacher-suresh')]
  writeStore(initial)
  return initial
}

function readStore() {
  const current = readJson(STORAGE_KEY)
  if (current) return current
  return migrateLegacyStore()
}

function isTeamIssued(access) {
  return access?.issuedBy === TEAM_ISSUER && access?.teacherProfile?.status === 'verified'
}

function isTrialExpired(access) {
  if (access?.status !== 'trial' || !access?.trialEndsAt) return false
  return new Date(access.trialEndsAt).getTime() < Date.now()
}

function isSubscriptionActive(access) {
  return access?.subscription?.status === 'active'
}

function serverTeachingAccess(userId, storedAccess = null) {
  const session = getAuthSession()
  if (
    !userId ||
    session?.authSource !== 'django' ||
    session.userId !== userId ||
    !session.teachingEnabled
  ) {
    return null
  }

  return {
    ...(storedAccess || {}),
    userId,
    status: 'approved',
    teacherProfile: {
      ...(storedAccess?.teacherProfile || {}),
      id: storedAccess?.teacherProfile?.id || 'server-teacher-' + userId,
      status: 'verified',
      createdBy: TEAM_ISSUER,
    },
    issuedBy: TEAM_ISSUER,
    plan: storedAccess?.plan || 'server',
    subscription: {
      ...(storedAccess?.subscription || {}),
      status: 'active',
      plan: storedAccess?.subscription?.plan || 'server',
    },
  }
}

export function cacheServerTeachingAccess(payload) {
  const session = getAuthSession()
  if (!session?.userId || session.authSource !== 'django') return null

  const status = payload?.status || 'none'
  const application = payload?.application
    ? {
        teachingContext: payload.application.teaching_context || '',
        subjects: payload.application.subjects || '',
        studentCount: payload.application.student_count || '',
        phone: payload.application.phone || '',
        note: payload.application.note || '',
      }
    : null

  const access = {
    userId: session.userId,
    status,
    teacherProfile: {
      status: status === 'approved' ? 'verified' : status === 'requested' ? 'pending' : 'none',
      createdBy: status === 'approved' ? 'kakshya-server' : null,
    },
    issuedBy: status === 'approved' ? 'kakshya-server' : null,
    plan: status === 'approved' ? 'server' : null,
    subscription: {
      status: status === 'approved' && payload?.teachingEnabled ? 'active' : 'none',
      plan: status === 'approved' ? 'server' : null,
    },
    requestedAt: payload?.requestedAt || null,
    resolvedAt: payload?.resolvedAt || null,
    application,
    serverBacked: true,
  }

  const current = readStore()
  writeStore([access, ...current.filter((item) => item.userId !== session.userId)])
  return access
}


export function getTeachingAccess(userId) {
  if (!userId) {
    return {
      userId: '',
      status: 'none',
      plan: null,
      subscription: { status: 'none', plan: null },
    }
  }

  const storedAccess = readStore().find((item) => item.userId === userId) || null
  const serverAccess = serverTeachingAccess(userId, storedAccess)
  if (serverAccess) return serverAccess

  return storedAccess || {
    userId,
    status: 'none',
    teacherProfile: { status: 'none', createdBy: null },
    issuedBy: null,
    plan: null,
    subscription: { status: 'none', plan: null },
  }
}

export function hasTeachingAccess(userId) {
  const access = getTeachingAccess(userId)
  if (!isTeamIssued(access)) return false

  if (access.status === 'trial') {
    return !isTrialExpired(access) && access.subscription?.status === 'trialing'
  }

  if (access.status === 'approved') {
    return isSubscriptionActive(access)
  }

  return false
}

export function canCreateClass(userId) {
  const session = getAuthSession()
  // Django is authoritative for managed versus independent teaching scope.
  if (session?.authSource === 'django' && session.userId === userId &&
      !session.canCreatePersonalClass) return false
  const access = getTeachingAccess(userId)
  if (!hasTeachingAccess(userId)) return false

  if (access.status === 'approved') return true
  if (access.status !== 'trial') return false

  const maxClasses = Number(access.limits?.classes || 1)
  return getOwnedClassIds(userId).length < maxClasses
}

export function canStartTeachingSession(userId) {
  const access = getTeachingAccess(userId)
  if (!hasTeachingAccess(userId)) return false

  if (access.status === 'approved') return isSubscriptionActive(access)
  if (access.status !== 'trial') return false

  const used = Number(access.usage?.liveSessionsStarted || 0)
  const max = Number(access.limits?.liveSessions || 2)
  return used < max
}

export function canEnterTeachingSession(userId, classId) {
  const access = getTeachingAccess(userId)
  if (!hasTeachingAccess(userId) || !classId) return false

  const active = access.activeSession
  if (!active || active.classId !== classId || !active.expiresAt) return false
  return new Date(active.expiresAt).getTime() > Date.now()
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

  if (isTeamIssued(existing) && ['trial', 'approved'].includes(existing.status)) {
    return { ok: true, access: existing, alreadyEnabled: true }
  }

  const access = {
    userId,
    status: 'requested',
    teacherProfile: {
      status: 'pending',
      createdBy: null,
    },
    issuedBy: null,
    plan: null,
    subscription: {
      status: 'none',
      plan: null,
    },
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

// Team-side prototype helpers. These are intentionally not exposed in learner UI.
export function grantTeachingTrial(userId, {
  days = 14,
  maxClasses = 1,
  maxLiveSessions = 2,
} = {}) {
  if (!userId) return { ok: false, error: 'User is required.' }

  const now = new Date()
  const current = readStore()
  const existing = current.find((item) => item.userId === userId)
  const access = {
    ...existing,
    userId,
    status: 'trial',
    teacherProfile: {
      id: existing?.teacherProfile?.id || 'teacher-profile-' + userId,
      status: 'verified',
      createdBy: TEAM_ISSUER,
      verifiedAt: now.toISOString(),
    },
    issuedBy: TEAM_ISSUER,
    plan: 'free_trial',
    subscription: {
      status: 'trialing',
      plan: 'free_trial',
      startedAt: now.toISOString(),
    },
    trialStartedAt: now.toISOString(),
    trialEndsAt: new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString(),
    limits: {
      classes: maxClasses,
      liveSessions: maxLiveSessions,
    },
    usage: {
      liveSessionsStarted: Number(existing?.usage?.liveSessionsStarted || 0),
    },
    createdAt: existing?.createdAt || now.toISOString(),
  }

  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return { ok: true, access }
}

export function activateTeachingSubscription(userId, {
  plan = 'starter',
} = {}) {
  if (!userId) return { ok: false, error: 'User is required.' }

  const now = new Date()
  const current = readStore()
  const existing = current.find((item) => item.userId === userId)
  const access = {
    ...existing,
    userId,
    status: 'approved',
    teacherProfile: {
      id: existing?.teacherProfile?.id || 'teacher-profile-' + userId,
      status: 'verified',
      createdBy: TEAM_ISSUER,
      verifiedAt: existing?.teacherProfile?.verifiedAt || now.toISOString(),
    },
    issuedBy: TEAM_ISSUER,
    plan,
    subscription: {
      status: 'active',
      plan,
      startedAt: existing?.subscription?.startedAt || now.toISOString(),
      activatedAt: now.toISOString(),
    },
    approvedAt: now.toISOString(),
    createdAt: existing?.createdAt || now.toISOString(),
  }

  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return { ok: true, access }
}

export function setTeachingSubscriptionStatus(userId, status) {
  const allowed = ['active', 'past_due', 'canceled', 'paused']
  if (!allowed.includes(status)) return { ok: false, error: 'Unsupported subscription status.' }

  const current = readStore()
  const existing = current.find((item) => item.userId === userId)
  if (!existing || !isTeamIssued(existing)) return { ok: false, error: 'Teacher profile not found.' }

  const access = {
    ...existing,
    subscription: {
      ...(existing.subscription || {}),
      status,
      updatedAt: new Date().toISOString(),
    },
  }

  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return { ok: true, access }
}

export function recordTeachingSessionStarted(
  userId,
  classId,
  teachingMode = 'online',
  serverSession = null,
) {
  const current = readStore()
  const stored = current.find((item) => item.userId === userId)
  const existing = serverTeachingAccess(userId, stored) || stored
  if (!existing || !classId || !canStartTeachingSession(userId)) {
    return { ok: false, error: 'Teaching session is not available for this account.' }
  }

  const now = new Date()
  const activeSession = serverSession?.id
    ? {
        id: String(serverSession.id),
        classId,
        teachingMode: normalizeTeachingMode(serverSession.teachingMode || teachingMode),
        startedAt: serverSession.startedAt || now.toISOString(),
        expiresAt: new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString(),
        serverBacked: true,
      }
    : {
        id: 'live-' + classId + '-' + now.getTime(),
        classId,
        teachingMode: normalizeTeachingMode(teachingMode),
        startedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString(),
      }

  const access = {
    ...existing,
    activeSession,
    usage:
      existing.status === 'trial'
        ? {
            ...(existing.usage || {}),
            liveSessionsStarted: Number(existing.usage?.liveSessionsStarted || 0) + 1,
          }
        : existing.usage,
  }

  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return { ok: true, access }
}

export function endTeachingSession(userId, classId) {
  const current = readStore()
  const stored = current.find((item) => item.userId === userId)
  const existing = serverTeachingAccess(userId, stored) || stored
  if (!existing) return { ok: false, error: 'Teacher profile not found.' }

  if (classId && existing.activeSession?.classId !== classId) {
    return { ok: true, access: existing }
  }

  const access = {
    ...existing,
    activeSession: null,
  }

  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return { ok: true, access }
}

export function suspendTeachingAccess(userId) {
  if (!userId) return { ok: false, error: 'User is required.' }

  const current = readStore()
  const existing = current.find((item) => item.userId === userId)
  if (!existing || !isTeamIssued(existing)) return { ok: false, error: 'Teacher profile not found.' }

  const access = {
    ...existing,
    status: 'suspended',
    subscription: {
      ...(existing.subscription || {}),
      status: 'paused',
    },
    suspendedAt: new Date().toISOString(),
  }

  writeStore([access, ...current.filter((item) => item.userId !== userId)])
  return { ok: true, access }
}

export function getTeachingAccessStatusLabel(access) {
  const value = access?.status || 'none'
  if (value === 'requested') return 'Team review pending'
  if (value === 'trial') {
    if (isTrialExpired(access)) return 'Trial ended'
    return 'Verified teaching trial'
  }
  if (value === 'approved') {
    return isSubscriptionActive(access) ? 'Teacher subscription active' : 'Subscription inactive'
  }
  if (value === 'suspended') return 'Teaching paused'
  return 'Learning account'
}

export function subscribeToTeachingAccess(callback) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, callback)
  return () => window.removeEventListener(EVENT_NAME, callback)
}
