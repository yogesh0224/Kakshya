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

// Only a unique, explicit manual target from the verified current preview is actionable.
export function manualOpeningTarget(plan, item, date) {
  if (plan?.loading || plan?.error || plan?.localDate !== date ||
      typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
  if (!uuid(item?.shift_id) || !uuid(item.room_id) || !uuid(item.class_id) ||
      item.auto_prepare !== false || item.already_launched !== false ||
      !Number.isSafeInteger(item.revision) || item.revision < 0 ||
      !Number.isSafeInteger(item.room_generation) || item.room_generation < 1) return null
  const rows = Array.isArray(plan.ready) ? plan.ready.filter(row => row?.shift_id === item.shift_id) : []
  if (rows.length !== 1 || rows[0] !== item ||
      !Array.isArray(plan.skipped) || plan.skipped.some(row => row?.shift_id === item.shift_id)) return null
  return { expected_date: date, expected_revision: item.revision, expected_generation: item.room_generation }
}

export function verifiedManualOpeningReceipt(payload, item, target) {
  return Boolean(target && payload?.launch_ready === true &&
    payload.shift_id === item.shift_id && payload.room_id === item.room_id &&
    payload.local_date === target.expected_date && payload.revision === target.expected_revision &&
    payload.room_generation === target.expected_generation)
}
