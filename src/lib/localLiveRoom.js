const STORAGE_PREFIX = 'kakshya:live-room:v1:'
const EVENT_NAME = 'kakshya:live-room-state'

function storageKey(classId) {
  return STORAGE_PREFIX + classId
}

export function getLiveRoomState(classId) {
  if (typeof window === 'undefined' || !classId) return null

  try {
    const raw = window.localStorage.getItem(storageKey(classId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function publishLiveRoomState(classId, state) {
  if (typeof window === 'undefined' || !classId) return null

  const next = {
    ...state,
    classId,
    status: state?.status || 'live',
    updatedAt: new Date().toISOString(),
  }

  window.localStorage.setItem(storageKey(classId), JSON.stringify(next))
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { classId, state: next } }))
  return next
}

export function endLiveRoom(classId) {
  const current = getLiveRoomState(classId) || {}
  return publishLiveRoomState(classId, {
    ...current,
    status: 'ended',
    endedAt: new Date().toISOString(),
  })
}

export function subscribeToLiveRoomState(classId, callback) {
  if (typeof window === 'undefined' || !classId || typeof callback !== 'function') {
    return () => undefined
  }

  function handleLocal(event) {
    if (event.detail?.classId !== classId) return
    callback(event.detail.state)
  }

  function handleStorage(event) {
    if (event.key !== storageKey(classId)) return
    try {
      callback(event.newValue ? JSON.parse(event.newValue) : null)
    } catch {
      callback(null)
    }
  }

  window.addEventListener(EVENT_NAME, handleLocal)
  window.addEventListener('storage', handleStorage)

  return () => {
    window.removeEventListener(EVENT_NAME, handleLocal)
    window.removeEventListener('storage', handleStorage)
  }
}
