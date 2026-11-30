import { getAuthSession, getAuthRevision } from './localAuth'
import { recordClassroomTiming } from './classroomPerformance'

// Prevent duplicate concurrent GET work without caching completed/failed results.
// The user is part of the key, so switching accounts cannot reuse a request
// belonging to a different classroom membership.
const inFlight = new Map()
const allowed = new Set([
  'active-session-request', 'class-memories-request', 'class-materials-request',
])

export function coalesceClassroomRead(label, classId, read) {
  if (!allowed.has(label) || !classId || typeof read !== 'function') {
    return Promise.resolve({ ok: false, error: 'Invalid classroom read.' })
  }
  const userId = String(getAuthSession()?.userId || 'anonymous')
  const key = JSON.stringify([userId, getAuthRevision(), label, String(classId)])
  const existing = inFlight.get(key)
  if (existing) return existing
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const task = Promise.resolve().then(read).then(
    (result) => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
      recordClassroomTiming(label, now - started, result?.ok !== false)
      return result
    },
    (error) => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
      recordClassroomTiming(label, now - started, false)
      throw error
    },
  ).finally(() => {
    if (inFlight.get(key) === task) inFlight.delete(key)
  })
  inFlight.set(key, task)
  return task
}
