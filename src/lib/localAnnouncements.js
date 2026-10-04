const STORAGE_KEY = 'kakshya:class-announcements:v1'
const EVENT_NAME = 'kakshya:class-announcements-changed'

function readAnnouncements() {
  if (typeof window === 'undefined') return []

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function writeAnnouncements(items) {
  if (typeof window === 'undefined') return

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  window.dispatchEvent(new Event(EVENT_NAME))
}

function toViewModel(item) {
  if (!item) return null

  return {
    ...item,
    posted: item.posted || 'Posted just now',
  }
}

export function getLatestClassAnnouncement(classId) {
  const item = readAnnouncements().find((announcement) => announcement.classId === classId)
  return toViewModel(item)
}

export function saveClassAnnouncement(classId, text) {
  const cleanText = text.trim()
  if (!cleanText) return null

  const current = readAnnouncements().filter((item) => item.classId !== classId)
  const item = {
    id: 'announcement-' + classId + '-' + Date.now(),
    classId,
    text: cleanText,
    createdAt: new Date().toISOString(),
    posted: 'Posted just now',
  }

  writeAnnouncements([item, ...current])
  return toViewModel(item)
}

export function subscribeToAnnouncementChanges(callback) {
  if (typeof window === 'undefined') return () => {}

  const onStorage = (event) => {
    if (event.key === STORAGE_KEY) callback()
  }

  window.addEventListener(EVENT_NAME, callback)
  window.addEventListener('storage', onStorage)

  return () => {
    window.removeEventListener(EVENT_NAME, callback)
    window.removeEventListener('storage', onStorage)
  }
}
