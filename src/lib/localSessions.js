const STORAGE_KEY = 'kakshya:class-sessions:v1'

function readStore() {
  if (typeof window === 'undefined') return {}

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeStore(store) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
}

export function getClassSessions(classId) {
  const store = readStore()
  const sessions = store[classId]
  return Array.isArray(sessions) ? sessions : []
}

export function getLatestClassSession(classId) {
  return getClassSessions(classId)[0] || null
}

export function saveClassSession(session) {
  if (!session?.classId) return session

  const store = readStore()
  const current = Array.isArray(store[session.classId]) ? store[session.classId] : []
  store[session.classId] = [session, ...current.filter((item) => item.id !== session.id)].slice(0, 20)
  writeStore(store)
  return session
}
