// Read-only date projection for the coordinator schedule.
// A weekly routine repeats even before its date-specific ClassShift row exists.
const weekdayFor = (date) => {
  const value = new Date(date + 'T00:00:00Z')
  return Number.isFinite(value.getTime()) ? (value.getUTCDay() + 6) % 7 : -1
}

const localTime = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kathmandu', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(date)
    : ''
}

const normalizePeriods = (periods) => periods
  .map((period) => ({
    subject: period.subject || 'Teaching period',
    teacher: period.teacher_name || '',
    start: period.start_time || localTime(period.scheduled_start_at),
    end: period.end_time || localTime(period.scheduled_end_at),
    status: period.status || '',
    teacherId: String(period.teacher_id || ''),
  }))
  .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))

const teacherNames = (teachers) => new Map(
  teachers.map((teacher) => [
    String(teacher.id),
    teacher.name || teacher.display_name || teacher.username || '',
  ]),
)

const withTeacherNames = (periods, names, fromRule = [], preferCurrent = false) => {
  const known = new Map([
    ...fromRule.map((item) => [String(item.teacher_id), item.teacher_name || '']),
    ...names,
  ])
  return normalizePeriods(periods).map((item) => ({
    ...item,
    teacher: (preferCurrent && names.get(item.teacherId)) || item.teacher || known.get(item.teacherId) || '',
  }))
}

const dateIsScheduled = (rule, date, weekday) =>
  rule.enabled !== false
  && (rule.weekdays || []).includes(weekday)
  && (!rule.effective_from || date >= rule.effective_from)
  && (!rule.effective_until || date <= rule.effective_until)

export function scheduleForDate({
  date, classroomId, routines = [], shifts = [], teachers = [],
}) {
  const weekday = weekdayFor(date)
  const names = teacherNames(teachers)
  if (weekday < 0 || !classroomId) return []

  const occurrences = shifts.filter((item) => item.local_date === date && (!item.classroom_id || item.classroom_id === classroomId))
  const recordedIds = new Set(occurrences.map(item => item.weekly_routine_id).filter(Boolean))
  const recurring = routines
    .filter((rule) => rule.class_id === classroomId && (recordedIds.has(rule.id) || dateIsScheduled(rule, date, weekday)))
    .map((rule) => {
      const actual = occurrences.find((item) => item.weekly_routine_id === rule.id)
      const change = (rule.date_overrides || []).find((item) => item.local_date === date)
      const skippedEntry = (rule.skipped_dates || []).find(
        (item) => item.local_date === date,
      )
      const skipped = Boolean(skippedEntry)
      const templatePeriods = change?.periods || (rule.periods || []).filter(
        (item) => (item.weekdays || []).includes(weekday),
      )
      const recurringPeriods = templatePeriods.length
        ? withTeacherNames(templatePeriods, names, rule.periods, true)
        : !rule.periods?.length && rule.teacher_id
          ? normalizePeriods([{
            start_time: change?.start_time || rule.start_time,
            end_time: change?.end_time || rule.end_time,
            subject: rule.subject || rule.label,
            teacher_name: rule.teacher_name || '',
            teacher_id: rule.teacher_id,
          }]) : []
      // A dated record contains the committed teaching plan; do not
      // overwrite it with a later edit to the recurring template.
      const committedPeriods = actual
        ? withTeacherNames(Array.isArray(actual.periods) ? actual.periods : [], new Map())
        : null
      const lessonPeriods = committedPeriods || recurringPeriods
      const scheduledRoom = !actual || (actual.status === 'planned' && dateIsScheduled(rule, date, weekday))
      return {
        id: actual?.id || 'routine-' + rule.id + '-' + date,
        kind: 'recurring',
        ruleId: rule.id,
        label: actual ? (actual.label || 'Recorded shift') : (change?.label || rule.label),
        start: actual ? localTime(actual.opens_at) : (change?.start_time || rule.start_time),
        end: actual ? localTime(actual.closes_at) : (change?.end_time || rule.end_time),
        room: scheduledRoom ? (rule.room_name || '') : '',
        roomSource: scheduledRoom && rule.room_name ? 'scheduled' : 'unknown',
        recorded: Boolean(actual),
        periodCount: lessonPeriods.length,
        lessonPeriods,
        status: actual?.status || (skipped ? 'cancelled' : 'planned'),
        changed: Boolean(change),
        skipped: skipped && (!actual || actual.status === 'cancelled'),
        skipReason: skippedEntry?.reason || '',
        dateChangesAvailable: dateIsScheduled(rule, date, weekday) && Boolean(rule.date_changes_available),
      }
    })

  const unmatched = occurrences.filter(item => item.weekly_routine_id && !recurring.some(row => row.id === item.id))
    .map(item => {
      const lessonPeriods = withTeacherNames(item.periods || [], new Map())
      return { id: item.id, kind: 'recurring', ruleId: item.weekly_routine_id,
        label: item.label || 'Recorded shift', start: localTime(item.opens_at), end: localTime(item.closes_at),
        room: '', roomSource: 'unknown', recorded: true, periodCount: lessonPeriods.length, lessonPeriods,
        status: item.status, changed: false, skipped: false, dateChangesAvailable: false, ruleUnavailable: true }
    })
  const oneTime = occurrences.filter((item) => !item.weekly_routine_id).map((item) => {
    const lessonPeriods = withTeacherNames(item.periods || [], new Map())
    return {
      id: item.id,
      kind: 'one-time',
      recorded: true, roomSource: 'unknown',
      shift: item,
      label: item.label,
      start: localTime(item.opens_at),
      end: localTime(item.closes_at),
      periodCount: lessonPeriods.length,
      lessonPeriods,
      status: item.status,
    }
  })

  return [...recurring, ...unmatched, ...oneTime].sort((a, b) =>
    (a.start || '').localeCompare(b.start || '') || a.label.localeCompare(b.label))
}

// A board opening can cover several lessons. Its status never proves teaching.
export function lessonStatusLabel(lesson, isPast) {
  if (!lesson.owner.recorded) return isPast ? 'No lesson record' : 'Planned'
  switch (lesson.status) {
    case 'active': return 'In progress'
    case 'completed': return 'Completed'
    case 'interrupted': return 'Interrupted'
    case 'cancelled': return 'Cancelled'
    case 'finalizing': return 'Finishing'
    default: return isPast ? 'No completion recorded' : 'Scheduled'
  }
}
