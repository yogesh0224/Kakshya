const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export const validBoardPairRequestId = (value) => typeof value === 'string' && requestIdPattern.test(value)

// Only the public request selector goes in the URL. The board's code and
// private device token remain in memory on the board, not in the QR.
export function boardPairApprovalUrl(requestId, origin) {
  if (!validBoardPairRequestId(requestId)) return ''
  try {
    const url = new URL('/classroom/pair', origin)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return ''
    url.searchParams.set('request', requestId)
    return url.toString()
  } catch { return '' }
}


// A room cookie must be verified by the lobby, not inferred from a 2xx
// claim body. The response itself still has to name the intended room.
export function verifiedBoardConnectionReceipt(payload, roomId) {
  return Boolean(typeof roomId === 'string' && roomId &&
    payload?.room_id === roomId && Number.isFinite(Date.parse(payload.expires_at)))
}

// Approval is distinct from the later physical board claim.
export function verifiedBoardApprovalReceipt(value, { requestId, orgId, roomId, userId }) {
  return Boolean(validBoardPairRequestId(value?.request_id) && (requestId === undefined || value.request_id === requestId) && orgId && roomId && userId &&
    value?.status === 'approved' &&
    value.institution_id === orgId && value.room_id === roomId && value.approved_by_id === userId &&
    value.paired === false && typeof value.room_name === 'string' && value.room_name.trim() &&
    Number.isFinite(Date.parse(value.expires_at)))
}

export function verifiedBoardEnrollmentRequest(value, now = Date.now()) {
  return Boolean(validBoardPairRequestId(value?.request_id) && typeof value.code === 'string' && /^[0-9]{6}$/.test(value.code) &&
    typeof value.device_token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value.device_token) &&
    Date.parse(value.expires_at) > now)
}

export function verifiedBoardEnrollmentStatus(value, request, now = Date.now()) {
  if (!request || value?.request_id !== request.request_id ||
      Date.parse(value.expires_at) !== Date.parse(request.expires_at) ||
      !(Date.parse(value.expires_at) > now)) return false
  if (value.status === 'waiting') return true
  return value.status === 'approved' && ['room_id', 'institution_id', 'room_name', 'institution_name'].every(
    key => typeof value[key] === 'string' && value[key].trim())
}
