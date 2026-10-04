import { notificationSeed } from '../data/notificationData'
import { getPreferences } from './localSettings'
import { getAuthSession } from './localAuth'
import { canStudentAccessClass } from './localMemberships'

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
  if (role !== 'student') return role
  const session = getAuthSession()
  return session?.role === 'student' && session.userId ? 'student:' + session.userId : 'student'
}

function writeState(state) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  window.dispatchEvent(new CustomEvent(EVENT_NAME))
}

export function getNotifications(role) {
  const scope = notificationScope(role)
  const state = readState()
  const session = role === 'student' ? getAuthSession() : null
  const legacySeen =
    role === 'student' &&
    session?.userId === 'student-aarav' &&
    !state[scope]
      ? state.student || []
      : []
  const seen = new Set(state[scope] || legacySeen)
  const preferences = getPreferences(role).notifications

  return (notificationSeed[role] || [])
    .filter((notification) => {
      if (
        role === 'student' &&
        notification.classId &&
        (!session?.userId || !canStudentAccessClass(session.userId, notification.classId))
      ) {
        return false
      }
      if (['class', 'live'].includes(notification.kind)) return preferences.classReminders
      if (notification.kind === 'assignment') return preferences.assignmentUpdates
      if (notification.kind === 'resource') return preferences.resourceUpdates
      return true
    })
    .map((notification) => ({
      ...notification,
      unread: notification.unread && !seen.has(notification.id),
    }))
}

export function getUnreadNotificationCount(role) {
  return getNotifications(role).filter((item) => item.unread).length
}

export function markNotificationRead(role, notificationId) {
  const state = readState()
  const scope = notificationScope(role)
  const next = new Set(state[scope] || [])
  next.add(notificationId)
  writeState({ ...state, [scope]: [...next] })
}

export function markAllNotificationsRead(role) {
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
