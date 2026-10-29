import { requestKakshya } from './authenticateApi'
import { notificationSeed } from '../data/notificationData'
import { getPreferences } from './localSettings'
import { getAuthSession } from './localAuth'
import { canStudentAccessClass, getTeachingClassIds } from './localMemberships'
import { hasTeachingAccess } from './localTeachingAccess'

let serverState = { userId: '', status: 'idle', error: '', items: [] }
let pending = null

function publishServer(state) {
  serverState = state
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT_NAME))
}

export function getNotificationLoadState() {
  const session = getAuthSession()
  if (session?.authSource !== 'django') return { status: 'idle', error: '' }
  if (session.userId !== serverState.userId || serverState.status === 'idle') {
    // An unverified initial notification fetch is not a confirmed empty list.
    return { status: 'loading', error: '' }
  }
  return { status: serverState.status, error: serverState.error }
}

export async function hydrateAccountNotifications() {
  const session = getAuthSession()
  if (session?.authSource !== 'django' || !session.userId) return { ok: true }
  const userId = session.userId
  if (pending?.userId === userId) return pending.promise
  const previous = serverState.userId === userId ? serverState.items : []
  publishServer({ userId, status: 'loading', error: '', items: previous })
  const promise = (async () => {
    try {
      const { response, payload } = await requestKakshya('/api/notifications/', { timeoutMs: 12000 })
      if (!response.ok || !Array.isArray(payload?.notifications)) {
        throw new Error(payload?.detail || 'Could not load classroom notifications.')
      }
      if (getAuthSession()?.userId === userId) {
        publishServer({ userId, status: 'ready', error: '', items: payload.notifications })
      }
      return { ok: true }
    } catch (error) {
      const message = error?.message || 'Could not reach the notification service.'
      if (getAuthSession()?.userId === userId) {
        publishServer({ userId, status: 'error', error: message, items: previous })
      }
      return { ok: false, error: message }
    } finally {
      if (pending?.userId === userId) pending = null
    }
  })()
  pending = { userId, promise }
  return promise
}

async function acknowledgeRealNotifications(ids) {
  if (!ids.length) return { ok: true }
  const session = getAuthSession()
  if (!session?.userId) return { ok: false, error: 'Sign in to manage notifications.' }
  try {
    const { response, payload } = await requestKakshya('/api/notifications/', {
      method: 'PATCH', csrf: true, body: { ids },
    })
    if (!response.ok || !Array.isArray(payload?.notifications)) {
      return { ok: false, error: payload?.detail || 'Read state could not be saved.' }
    }
    if (getAuthSession()?.userId === session.userId) {
      publishServer({ userId: session.userId, status: 'ready', error: '', items: payload.notifications })
    }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Could not save your notification status. Try again.' }
  }
}

const STORAGE_KEY = 'kakshya:notifications:v1'
const EVENT_NAME = 'kakshya:notifications-changed'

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
    if (!session.userId || serverState.userId !== session.userId) return []
    const prefs = getPreferences('account').notifications
    return serverState.items.filter((item) => matchesPreferences(item, prefs)).map((item) => ({
      ...item,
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
