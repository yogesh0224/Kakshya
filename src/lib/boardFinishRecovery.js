// Only non-secret correlation metadata crosses a browser restart.
// No ink, teacher ID, PIN, cookie, access token, material or snapshot.
const KEY = 'kakshya:board-finish-recovery:v1'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const attempt = /^[0-9a-f]{32}$/

function normalize(value) {
  if (!value || typeof value.shiftId !== 'string' || !uuid.test(value.shiftId) ||
      typeof value.sessionId !== 'string' || !uuid.test(value.sessionId) ||
      typeof value.attemptId !== 'string' || !attempt.test(value.attemptId) ||
      !Number.isSafeInteger(value.revision) || value.revision < 0 || value.revision >= Number.MAX_SAFE_INTEGER) return null
  return { shiftId: value.shiftId, sessionId: value.sessionId, revision: value.revision, attemptId: value.attemptId }
}

export function readBoardFinishMarker(storage) {
  try { return normalize(JSON.parse((storage ?? globalThis.localStorage).getItem(KEY))) }
  catch { return null }
}

export function createBoardFinishMarker(shiftId, sessionId, revision, random = globalThis.crypto) {
  try {
    const bytes = random.getRandomValues(new Uint8Array(16))
    const attemptId = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    return normalize({ shiftId, sessionId, revision, attemptId })
  } catch { return null }
}

export function writeBoardFinishMarker(value, storage) {
  const marker = normalize(value)
  if (!marker) return false
  try {
    const target = storage ?? globalThis.localStorage
    const raw = target.getItem(KEY)
    if (raw !== null && JSON.stringify(readBoardFinishMarker(target)) !== JSON.stringify(marker)) return false
    target.setItem(KEY, JSON.stringify(marker))
    return JSON.stringify(readBoardFinishMarker(target)) === JSON.stringify(marker)
  } catch { return false }
}

export function clearBoardFinishMarker(value, storage) {
  const marker = normalize(value)
  if (!marker) return false
  try {
    const target = storage ?? globalThis.localStorage
    if (target.getItem(KEY) === null) return true
    if (JSON.stringify(readBoardFinishMarker(target)) !== JSON.stringify(marker)) return false
    target.removeItem(KEY)
    return target.getItem(KEY) === null
  } catch { return false }
}

export function verifiedFinishAttemptReceipt(data, marker) {
  return Boolean(normalize(marker) && data?.saved === true && data.ended === true &&
    data.session_id === marker.sessionId && data.finish_attempt_id === marker.attemptId &&
    typeof data.memory_id === 'string' && uuid.test(data.memory_id))
}
