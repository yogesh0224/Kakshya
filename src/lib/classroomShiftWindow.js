// Recurring auto-prepared lessons show their QR exactly ten minutes early.
// Explicitly coordinator-launched one-off shifts retain the legacy 15-minute
// activation window. Both still require a personally approved QR.
export function shiftQrAvailability(shift, nowMs = Date.now()) {
  if (!shift || shift.status !== 'planned') return 'unavailable'
  const start = Date.parse(shift.opens_at)
  const end = Date.parse(shift.closes_at)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 'unavailable'
  const readyAt = shift.auto_prepare === true && shift.auto_ready_at
    ? Date.parse(shift.auto_ready_at)
    : start - (shift.auto_prepare === true ? 10 : 15) * 60 * 1000
  if (!Number.isFinite(readyAt)) return 'unavailable'
  if (nowMs < readyAt) return 'early'
  if (nowMs >= end) return 'ended'
  return 'ready'
}
