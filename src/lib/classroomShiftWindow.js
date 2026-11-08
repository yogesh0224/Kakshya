// Matches the backend shift activation window: from 15 minutes before
// opening until closing. The board lists only shifts on the institution-local day.
export function shiftQrAvailability(shift, nowMs = Date.now()) {
  if (!shift || shift.status !== 'planned') return 'unavailable'
  const start = Date.parse(shift.opens_at)
  const end = Date.parse(shift.closes_at)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 'unavailable'
  if (nowMs < start - 15 * 60 * 1000) return 'early'
  if (nowMs >= end) return 'ended'
  return 'ready'
}
