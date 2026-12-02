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
  return Boolean(validBoardPairRequestId(requestId) && orgId && roomId && userId &&
    value?.status === 'approved' && value.request_id === requestId &&
    value.institution_id === orgId && value.room_id === roomId && value.approved_by_id === userId &&
    value.paired === false && typeof value.room_name === 'string' && value.room_name.trim() &&
    Number.isFinite(Date.parse(value.expires_at)))
}
