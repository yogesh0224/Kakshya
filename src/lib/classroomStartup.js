import { hydrateClassrooms } from './classroomsApi'
import { requestKakshya } from './authenticateApi'
import { getAuthSession } from './localAuth'

const listeners = new Set()
let state = { status: 'idle', error: '', userId: '' }
let pending = null
let pendingUserId = ''
let prefetchedDirectory = null

function publish(next) {
  state = next
  listeners.forEach((listener) => listener())
}

export function getClassroomLoadState() {
  return state
}

export function subscribeToClassroomLoad(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// A slow classroom endpoint must never hold the entire React router hostage.
// Only launch after /auth/me has verified identity, and reuse the same request
// during React StrictMode's effect replay or rapid navigation.
// Reuse the first classes request across React development effect replays.
// No class data becomes visible until Django has verified the account.
export function prefetchClassroomDirectory(userId) {
  if (!userId) return null
  if (prefetchedDirectory?.userId === userId) return prefetchedDirectory.request

  const request = requestKakshya('/api/classes/', { timeoutMs: 15000 })
    .catch(() => ({
      response: { ok: false, status: 0 },
      payload: { detail: 'Kakshya could not reach your classrooms. Please retry.' },
    }))
  prefetchedDirectory = { userId, request }
  return request
}

export function refreshClassroomDirectory(prefetchedRequest = null) {
  const session = getAuthSession()
  if (session?.authSource !== 'django' || !session.userId) {
    publish({ status: 'idle', error: '', userId: '' })
    return Promise.resolve({ ok: true, classes: [] })
  }
  if (pending && pendingUserId === session.userId) return pending

  const userId = session.userId
  publish({ status: 'loading', error: '', userId })
  pendingUserId = userId
  const request = prefetchedRequest || requestKakshya('/api/classes/', { timeoutMs: 15000 })
  if (prefetchedDirectory?.request === request) prefetchedDirectory = null
  const task = hydrateClassrooms(request)
    .then((result) => {
      if (getAuthSession()?.userId === userId) {
        publish({
          status: result.ok ? 'ready' : 'error',
          error: result.ok ? '' : (result.error || 'Could not update your class list.'),
          userId,
        })
      }
      return result
    })
    .catch(() => {
      if (getAuthSession()?.userId === userId) {
        publish({ status: 'error', error: 'Cannot reach the classroom service. Your cached classes are kept.', userId })
      }
      return { ok: false, error: 'Cannot reach the classroom service.' }
    })
    .finally(() => {
      if (pending === task) {
        pending = null
        pendingUserId = ''
      }
    })
  pending = task
  return task
}

export function discardPrefetchedClassroomDirectory() {
  prefetchedDirectory = null
}

export function resetClassroomLoadState() {
  prefetchedDirectory = null
  publish({ status: 'idle', error: '', userId: '' })
}
