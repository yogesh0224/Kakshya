import { notificationSeed } from '../data/notificationData'
import { getPreferences } from './localSettings'

const STORAGE_KEY = 'kakshya:notifications:v1'
const EVENT_NAME = 'kakshya:notifications-changed'

function readState() {
  if (typeof window === 'undefined') return { teacher: [], student: [] }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { teacher: [], student: [] }
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object'
      ? {
          teacher: Array.isArray(parsed.teacher) ? parsed.teacher : [],
          student: Array.isArray(parsed.student) ? parsed.student : [],
        }
      : { teacher: [], student: [] }
  } catch {
    return { teacher: [], student: [] }
  }
}

function writeState(state) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  window.dispatchEvent(new CustomEvent(EVENT_NAME))
}

export function getNotifications(role) {
  const seen = new Set(readState()[role] || [])
  const preferences = getPreferences(role).notifications

  return (notificationSeed[role] || [])
    .filter((notification) => {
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
  const next = new Set(state[role] || [])
  next.add(notificationId)
  writeState({ ...state, [role]: [...next] })
}

export function markAllNotificationsRead(role) {
  const state = readState()
  const ids = (notificationSeed[role] || []).map((item) => item.id)
  writeState({ ...state, [role]: ids })
}

export function subscribeToNotificationChanges(listener) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, listener)
  return () => window.removeEventListener(EVENT_NAME, listener)
}
