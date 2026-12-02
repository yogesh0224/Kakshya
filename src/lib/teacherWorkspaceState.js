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

const agendaStatuses = ['scheduled', 'active', 'interrupted', 'finalizing', 'completed', 'cancelled']
const agendaShiftStatuses = ['planned', 'active', 'closing', 'closed', 'cancelled', 'recovery']
const nonempty = value => typeof value === 'string' && value.trim().length > 0
const localDay = time => Number.isFinite(Date.parse(time)) ? new Date(Date.parse(time) + 345 * 60000).toISOString().slice(0, 10) : ''

export function verifiedTeacherAgenda(value, orgId, date, teacherId) {
  if (!teacherId || !verifiedTeacherWorkspace(value, orgId, date) || value.teacher_id !== teacherId ||
      !Array.isArray(value.agenda) || new Set(value.agenda.map(row => row?.id)).size !== value.agenda.length) return false
  return value.agenda.every(row => {
    if (!row || !nonempty(row.id) || row.teacher_id !== teacherId || row.local_date !== date ||
        !nonempty(row.label) || !nonempty(row.subject) || !agendaStatuses.includes(row.status) ||
        localDay(row.scheduled_start_at) !== date || localDay(row.scheduled_end_at) !== date ||
        Date.parse(row.scheduled_end_at) <= Date.parse(row.scheduled_start_at) ||
        !Number.isFinite(Date.parse(row.effective_start_at)) || !(Date.parse(row.effective_end_at) > Date.parse(row.effective_start_at))) return false
    const klass = value.classes.find(c => c.id === row.classroom_id)
    if (!klass) return false
    const knownRoom = ['scheduled', 'bound'].includes(row.room_source) &&
      nonempty(row.room_id) && nonempty(row.room_name) && Array.isArray(klass.rooms) &&
      klass.rooms.some(room => room?.id === row.room_id && room.name === row.room_name)
    if (!knownRoom && !(row.room_source === 'unknown' && row.room_id === null && row.room_name === null)) return false
    if (row.source === 'projected') return row.shift_id === null && nonempty(row.routine_id) &&
      row.shift_status === null && row.status === 'scheduled' && row.room_source !== 'bound'
    return row.source === 'recorded' && nonempty(row.shift_id) &&
      (row.routine_id === null || nonempty(row.routine_id)) && agendaShiftStatuses.includes(row.shift_status) &&
      (row.shift_status !== 'cancelled' || row.status === 'cancelled')
  })
}

export function teacherAgendaStatus(row) {
  if (row.source === 'projected') return 'Scheduled · not yet recorded'
  if (row.shift_status === 'cancelled' || row.status === 'cancelled') return 'Cancelled'
  if (row.status === 'completed') return 'Completed'
  if (row.shift_status === 'recovery' || row.status === 'interrupted') return 'Recovery required'
  if (row.shift_status === 'closing' || row.status === 'finalizing') return 'Finishing'
  if (row.shift_status === 'closed') return 'Shift closed'
  return row.status === 'active' ? 'Teaching in progress' : 'Scheduled · recorded'
}
