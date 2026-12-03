import { hydrateClassrooms } from './classroomsApi'
import { requestKakshya } from './authenticateApi'
import { getAuthSession } from './localAuth'

const listeners = new Set()
let state = { status: 'idle', error: '', userId: '' }
let pending = null
let pendingUserId = ''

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
export function refreshClassroomDirectory(prefetchedRequest = null) {
  const session = getAuthSession()
  if (session?.authSource !== 'django' || !session.userId || session.mustChangePassword) {
    publish({ status: 'idle', error: '', userId: '' })
    return Promise.resolve({ ok: true, classes: [] })
  }
  if (pending && pendingUserId === session.userId) return pending

  const userId = session.userId
  publish({ status: 'loading', error: '', userId })
  pendingUserId = userId
  const request = prefetchedRequest || requestKakshya('/api/classes/', { timeoutMs: 15000 })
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

export function resetClassroomLoadState() {
  publish({ status: 'idle', error: '', userId: '' })
}
