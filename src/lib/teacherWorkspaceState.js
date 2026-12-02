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
    && ['shift_id','class_id','institution_id','teacher_id'].every(k => typeof value[k] === 'string' && value[k].trim())
    && ['class_name','institution_name','shift_label','teacher_name','target_board'].every(k => typeof value[k] === 'string' && value[k].trim())
    && Number.isFinite(Date.parse(value.shift_start)) && Date.parse(value.shift_end) > Date.parse(value.shift_start)
    && Date.parse(value.expires_at) > now)
}
export function teachingWindowLabel(status) {
  return ({planned:'Scheduled',active:'Shift open',expired:'Ended',cancelled:'Cancelled',closed:'Closed'})[status] || 'Status unavailable'
}

// A successful HTTP status alone is not proof of this lesson's commit.
export function verifiedBoardRecoveryReceipt(value, sessionId) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  return typeof sessionId === 'string' && uuid.test(sessionId) &&
    value?.saved === true && value.session_id === sessionId &&
    typeof value.memory_id === 'string' && uuid.test(value.memory_id) &&
    typeof value.already_finalized === 'boolean'
}

export function verifiedShiftApprovalReceipt(value, preview, teacherId) {
  return Boolean(preview && teacherId && preview.teacher_id === teacherId &&
    value?.activated === true && value.teaching_unlocked === false && value.status === 'active' &&
    ['shift_id','class_id','institution_id','teacher_id'].every(key =>
      typeof preview[key] === 'string' && preview[key] && value[key] === preview[key]))
}
