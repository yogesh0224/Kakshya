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
