import { requestKakshya } from './authenticateApi'
import { notificationSeed } from '../data/notificationData'
import { getPreferences } from './localSettings'
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from './localAuth'
import { canStudentAccessClass, getTeachingClassIds } from './localMemberships'
import { hasTeachingAccess } from './localTeachingAccess'

// Passive workspace navigation may reuse a very recent successful feed.
// Never use this as a classroom permission grant or for explicit refresh.
export const NOTIFICATION_NAV_FRESH_MS = 10000
const emptyServerState = () => ({ userId: '', revision: -1, status: 'idle', error: '', items: [], verifiedAt: null })
let serverState = emptyServerState()
let pending = null
let mutation = null

function publishServer(state) {
  serverState = state
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT_NAME))
}

function currentScope() {
  const session = getAuthSession()
  return session?.authSource === 'django' && session.userId
    ? { userId: session.userId, revision: getAuthRevision() } : null
}

function sameScope(left, right) {
  return Boolean(left && right && left.userId === right.userId && left.revision === right.revision)
}

function current(scope) {
  return sameScope(scope, currentScope())
}

function clock() {
  return performance.now()
}

function superseded() {
  return { ok: false, error: 'Notification verification changed. Refresh your notifications.' }
}

export function getNotificationLoadState() {
  const scope = currentScope()
  if (!scope) return { status: 'idle', error: '' }
  if (!sameScope(scope, serverState) || serverState.status === 'idle') {
    // An unverified initial notification fetch is not a confirmed empty list.
    return { status: 'loading', error: '' }
  }
  return { status: serverState.status, error: serverState.error }
}

export async function hydrateAccountNotifications({ passive = false } = {}) {
  const scope = currentScope()
  if (!scope) return { ok: true }
  // A PATCH returns a freshly authorized feed too. Do not race it with a GET.
  if (sameScope(scope, mutation)) return mutation.promise
  if (sameScope(scope, pending)) return pending.promise
  const age = serverState.verifiedAt === null ? Infinity : clock() - serverState.verifiedAt
  if (passive && sameScope(scope, serverState) && serverState.status === 'ready' &&
      age >= 0 && age < NOTIFICATION_NAV_FRESH_MS) {
    return { ok: true, reused: true }
  }
  const previous = sameScope(scope, serverState) ? serverState.items : []
  const ticket = { ...scope, promise: null }
  const started = clock()
  pending = ticket
  ticket.promise = Promise.resolve().then(async () => {
    try {
      if (pending !== ticket || !current(scope)) return superseded()
      const { response, payload } = await requestKakshya('/api/notifications/', {
        timeoutMs: 12000, expectedAuthRevision: scope.revision,
      })
      if (pending !== ticket || !current(scope)) return superseded()
      if (!response.ok || !Array.isArray(payload?.notifications)) {
        throw new Error(payload?.detail || 'Could not load classroom notifications.')
      }
      publishServer({ ...scope, status: 'ready', error: '', items: payload.notifications, verifiedAt: started })
      return { ok: true }
    } catch (error) {
      if (pending !== ticket || !current(scope)) return superseded()
      const message = error?.message || 'Could not reach the notification service.'
      // Failed permission checks must not keep stale feed content visible.
      publishServer({ ...scope, status: 'error', error: message, items: [], verifiedAt: null })
      return { ok: false, error: message }
    } finally {
      if (pending === ticket) pending = null
    }
  })
  publishServer({ ...scope, status: 'loading', error: '', items: previous, verifiedAt: null })
  return ticket.promise
}

async function acknowledgeRealNotifications(ids) {
  if (!ids.length) return { ok: true }
  const scope = currentScope()
  if (!scope) return { ok: false, error: 'Sign in to manage notifications.' }
  if (sameScope(scope, mutation)) return { ok: false, error: 'Wait for the current read receipt to finish.' }

  // Invalidate any older GET: it cannot undo a successful read receipt.
  pending = null
  const ticket = { ...scope, promise: null }
  const started = clock()
  mutation = ticket
  ticket.promise = Promise.resolve().then(async () => {
    try {
      if (mutation !== ticket || !current(scope)) return superseded()
      const { response, payload } = await requestKakshya('/api/notifications/', {
        method: 'PATCH', csrf: true, body: { ids }, expectedAuthRevision: scope.revision,
      })
      if (mutation !== ticket || !current(scope)) return superseded()
      if (!response.ok || !Array.isArray(payload?.notifications)) {
        throw new Error(payload?.detail || 'Read state could not be saved.')
      }
      publishServer({ ...scope, status: 'ready', error: '', items: payload.notifications, verifiedAt: started })
      return { ok: true }
    } catch (error) {
      if (mutation !== ticket || !current(scope)) return superseded()
      const message = error?.message || 'Could not save your notification status. Refresh before retrying.'
      publishServer({ ...scope, status: 'error', error: message, items: [], verifiedAt: null })
      return { ok: false, error: message }
    } finally {
      if (mutation === ticket) mutation = null
    }
  })
  return ticket.promise
}

const STORAGE_KEY = 'kakshya:notifications:v1'
const EVENT_NAME = 'kakshya:notifications-changed'

// Reset memory and in-flight ownership even for a same-account re-login.
subscribeToAuthChanges(() => {
  pending = null
  mutation = null
  publishServer(emptyServerState())
})

function readState() {
  if (typeof window === 'undefined') return { teacher: [], student: [] }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { teacher: [], student: [] }
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : { teacher: [], student: [] }
  } catch {
    return { teacher: [], student: [] }
  }
}

function notificationScope(role) {
  const session = getAuthSession()
  if (role === 'account') return session?.userId ? 'account:' + session.userId : 'account'
  if (role === 'student') return session?.userId ? 'student:' + session.userId : 'student'
  return role
}

function writeState(state) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  window.dispatchEvent(new CustomEvent(EVENT_NAME))
}

function matchesPreferences(notification, preferences) {
  if (['class', 'live'].includes(notification.kind)) return preferences.classReminders
  if (notification.kind === 'assignment') return preferences.assignmentUpdates
  if (notification.kind === 'resource') return preferences.resourceUpdates
  return true
}

export function getNotifications(role = 'account') {
  const scope = notificationScope(role)
  const state = readState()
  const session = getAuthSession()
  if (role === 'account' && session?.authSource === 'django') {
    if (!sameScope(currentScope(), serverState)) return []
    const prefs = getPreferences('account').notifications
    return serverState.items.filter((item) => matchesPreferences(item, prefs)).map((item) => ({
      ...item,
      createdAt: item.time,
      time: item.time ? new Date(item.time).toLocaleString() : '',
    }))
  }
  const seen = new Set(state[scope] || [])
  const preferences = getPreferences(role === 'account' ? 'account' : role).notifications

  if (role === 'account') {
    if (!session?.userId) return []

    const teaching = hasTeachingAccess(session.userId) && getTeachingClassIds(session.userId).length
      ? notificationSeed.teacher
      : []

    const learning = notificationSeed.student.filter(
      (notification) =>
        !notification.classId || canStudentAccessClass(session.userId, notification.classId),
    )

    return [...teaching, ...learning]
      .filter((notification) => matchesPreferences(notification, preferences))
      .map((notification) => ({
        ...notification,
        unread: notification.unread && !seen.has(notification.id),
      }))
  }

  const legacySeen =
    role === 'student' &&
    session?.userId === 'student-aarav' &&
    !state[scope]
      ? state.student || []
      : []
  const roleSeen = new Set(state[scope] || legacySeen)

  return (notificationSeed[role] || [])
    .filter((notification) => {
      if (
        role === 'student' &&
        notification.classId &&
        (!session?.userId || !canStudentAccessClass(session.userId, notification.classId))
      ) {
        return false
      }
      return matchesPreferences(notification, preferences)
    })
    .map((notification) => ({
      ...notification,
      unread: notification.unread && !roleSeen.has(notification.id),
    }))
}

export function getUnreadNotificationCount(role = 'account') {
  return getNotifications(role).filter((item) => item.unread).length
}

export function markNotificationRead(role = 'account', notificationId) {
  if (role === 'account' && getAuthSession()?.authSource === 'django') {
    return acknowledgeRealNotifications([notificationId])
  }
  const state = readState()
  const scope = notificationScope(role)
  const next = new Set(state[scope] || [])
  next.add(notificationId)
  writeState({ ...state, [scope]: [...next] })
}

export function markAllNotificationsRead(role = 'account') {
  if (role === 'account' && getAuthSession()?.authSource === 'django') {
    return acknowledgeRealNotifications(getNotifications(role).filter((item) => item.unread).map((item) => item.id))
  }
  const state = readState()
  const scope = notificationScope(role)
  const ids = getNotifications(role).map((item) => item.id)
  writeState({ ...state, [scope]: ids })
}

export function subscribeToNotificationChanges(listener) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, listener)
  return () => window.removeEventListener(EVENT_NAME, listener)
}
