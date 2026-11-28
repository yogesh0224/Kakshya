// These are presentation checks, not replacements for the server's authorization.
export function verifiedTeacherWorkspace(value, orgId, date) {
  return Boolean(value && value.id === orgId && value.local_date === date
    && typeof value.display_name === 'string' && Array.isArray(value.classes)
    && value.classes.every(c => c && typeof c.id === 'string' && typeof c.name === 'string')
    && Array.isArray(value.shifts) && value.shifts.every(s => s && typeof s.id === 'string'
      && typeof s.classroom_id === 'string' && value.classes.some(c => c.id === s.classroom_id))
    && ['issued','not_issued'].includes(value.pin_status))
}
export function verifiedDailyPin(value,date) {
  return value?.local_date === date && typeof value.pin === 'string' && /^[0-9]{4}$/.test(value.pin) ? value.pin : ''
}
export function approvalPreviewValid(value, now = Date.now()) {
  return Boolean(value && value.confirmation_required === true
    && typeof value.board_transfer === 'boolean'
    && ['class_name','institution_name','shift_label','teacher_name','target_board'].every(k => typeof value[k] === 'string' && value[k].trim())
    && Number.isFinite(Date.parse(value.shift_start)) && Date.parse(value.shift_end) > Date.parse(value.shift_start)
    && Date.parse(value.expires_at) > now)
}
export function teachingWindowLabel(status) {
  return ({planned:'Scheduled',active:'Shift open',expired:'Ended',cancelled:'Cancelled',closed:'Closed'})[status] || 'Status unavailable'
}
