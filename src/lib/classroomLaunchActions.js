// Server-day-preview driven actions: an auto-prepared or already prepared
// class must not ask the coordinator to launch it again.
export function canLaunchFromDay(item) {
  return Boolean(item?.shift_id && item?.room_id &&
    item.auto_prepare === false && item.already_launched === false)
}

export function requiresManualRoomChoice(shift, dayPlan) {
  return shift?.status === 'planned' && Boolean(dayPlan?.skipped?.some((item) =>
    item.shift_id && String(item.shift_id) === String(shift.id) &&
    /multiple rooms/i.test(String(item.reason || ''))))
}
