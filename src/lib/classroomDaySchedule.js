// Read-only date projection for the coordinator schedule.
// A weekly routine repeats even before its date-specific ClassShift row exists.
const weekdayFor = (date) => {
  const value = new Date(date + 'T00:00:00Z')
  return Number.isFinite(value.getTime()) ? (value.getUTCDay() + 6) % 7 : -1
}

const localTime = (value) => {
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

  const occurrences = shifts.filter((item) => item.local_date === date)
  const recurring = routines
    .filter((rule) => rule.class_id === classroomId && dateIsScheduled(rule, date, weekday))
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
      const committedPeriods = Array.isArray(actual?.periods) && actual.periods.length
        ? withTeacherNames(actual.periods, names, rule.periods)
        : null
      const lessonPeriods = committedPeriods || recurringPeriods
      return {
        id: actual?.id || 'routine-' + rule.id + '-' + date,
        kind: 'recurring',
        ruleId: rule.id,
        label: actual?.label || change?.label || rule.label,
        start: actual?.opens_at ? localTime(actual.opens_at)
          : change?.start_time || rule.start_time,
        end: actual?.closes_at ? localTime(actual.closes_at)
          : change?.end_time || rule.end_time,
        room: rule.room_name,
        periodCount: lessonPeriods.length,
        lessonPeriods,
        status: skipped || actual?.status === 'cancelled' ? 'cancelled' : actual?.status || 'planned',
        changed: Boolean(change),
        skipped,
        skipReason: skippedEntry?.reason || '',
        dateChangesAvailable: Boolean(rule.date_changes_available),
      }
    })

  const oneTime = occurrences.filter((item) => !item.weekly_routine_id).map((item) => {
    const lessonPeriods = withTeacherNames(item.periods || [], names)
    return {
      id: item.id,
      kind: 'one-time',
      shift: item,
      label: item.label,
      start: localTime(item.opens_at),
      end: localTime(item.closes_at),
      periodCount: lessonPeriods.length,
      lessonPeriods,
      status: item.status,
    }
  })

  return [...recurring, ...oneTime].sort((a, b) =>
    (a.start || '').localeCompare(b.start || '') || a.label.localeCompare(b.label))
}
