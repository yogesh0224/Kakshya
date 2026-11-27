// Interpret the server's coordinator-only readiness diagnostics.
// These are navigation hints, not permission checks or authorization decisions.
export function classroomSetupRepair(item = {}) {
  const reason = String(item.reason || '').toLowerCase()
  if (/inactive|unavailable/.test(reason)) return 'class'
  if (/teacher|eligible|teaching access/.test(reason)) return 'teachers'
  if (/multiple rooms/.test(reason)) return item.routine_id ? 'schedule' : 'choose-room'
  if (/pair|board/.test(reason)) return 'pair'
  if (/assign.*room|room.*assign|active room/.test(reason)) return 'assign-room'
  if (/timetable|conflict|period|date/.test(reason)) return 'schedule'
  return 'class'
}
