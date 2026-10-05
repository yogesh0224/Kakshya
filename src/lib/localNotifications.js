import { notificationSeed } from '../data/notificationData'
import { getPreferences } from './localSettings'
import { getAuthSession } from './localAuth'
import { canStudentAccessClass, getTeachingClassIds } from './localMemberships'
import { hasTeachingAccess } from './localTeachingAccess'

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
  const state = readState()
  const scope = notificationScope(role)
  const next = new Set(state[scope] || [])
  next.add(notificationId)
  writeState({ ...state, [scope]: [...next] })
}

export function markAllNotificationsRead(role = 'account') {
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
