// A coordinator should see unresolved work first. Automatic and already
// prepared shifts are still available in an expanded schedule, never discarded.
export function classifyCoordinatorDayPlan(dayPlan = {}) {
  const ready = Array.isArray(dayPlan?.ready) ? dayPlan.ready : []
  const skipped = Array.isArray(dayPlan?.skipped) ? dayPlan.skipped : []
  return {
    needsSetup: skipped,
    needsLaunch: ready.filter((item) => !item.auto_prepare && !item.already_launched),
    scheduledOrPrepared: ready.filter((item) => item.auto_prepare || item.already_launched),
  }
}

// The launch preview is not a complete timetable: it includes planned shifts.
// A malformed or wrong-day response must never become a verified empty plan.
export function verifiedCoordinatorDayPlan(payload, expectedDate) {
  if (payload?.local_date !== expectedDate || !Array.isArray(payload.ready) || !Array.isArray(payload.skipped)) return null
  const valid = (row) => row && typeof row.class_id === 'string' && typeof row.class_name === 'string'
  if (!payload.ready.every(valid) || !payload.skipped.every(valid)) return null
  return { ready: payload.ready, skipped: payload.skipped, localDate: payload.local_date, loading: false, error: '' }
}

export function coordinatorRepairSection(item) {
  return ['rooms', 'teachers', 'schedule'].includes(item?.repair_section) ? item.repair_section : 'schedule'
}
