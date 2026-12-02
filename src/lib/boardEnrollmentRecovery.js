// Non-secret advisory reload fence. Never persist the device proof, the
// displayed six digits, session token, personal identity, or authorization.
// Only the original in-memory proof or a server-verified room cookie can pair.
const KEY = 'kakshya:board-enrollment-recovery:v1'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function normalize(value) {
  if (!value || !['waiting', 'claim'].includes(value.phase) ||
      typeof value.requestId !== 'string' || !uuid.test(value.requestId) || !Number.isFinite(value.expiresAt) ||
      value.expiresAt <= 0 || (value.phase === 'claim' && (typeof value.roomId !== 'string' || !uuid.test(value.roomId)))) return null
  return { phase: value.phase, requestId: value.requestId, expiresAt: value.expiresAt,
    roomId: value.phase === 'claim' ? value.roomId : '' }
}

export function readBoardEnrollmentMarker(storage) {
  try { return normalize(JSON.parse((storage ?? globalThis.localStorage).getItem(KEY))) }
  catch { return null }
}

export function writeBoardEnrollmentMarker(request, roomId = '', storage) {
  const marker = normalize({ phase: roomId ? 'claim' : 'waiting',
    requestId: request?.request_id, expiresAt: Date.parse(request?.expires_at), roomId })
  if (!marker) return false
  try {
    const target = storage ?? globalThis.localStorage
    const previous = readBoardEnrollmentMarker(target)
    if (previous && (previous.requestId !== marker.requestId || previous.phase === 'claim' &&
        (marker.phase !== 'claim' || previous.roomId !== marker.roomId))) return false
    target.setItem(KEY, JSON.stringify(marker))
    return true
  } catch { return false }
}

export function clearBoardEnrollmentMarker(requestId, storage) {
  try {
    const target = storage ?? globalThis.localStorage
    if (readBoardEnrollmentMarker(target)?.requestId !== requestId) return false
    target.removeItem(KEY)
    return true
  } catch { return false }
}

export function recoveryMayReset(marker, { now = Date.now(), roomDenied = false, coordinatorConfirmed = false } = {}) {
  return Boolean(marker && now >= marker.expiresAt &&
    (marker.phase === 'waiting' || marker.phase === 'claim' && roomDenied && coordinatorConfirmed))
}
