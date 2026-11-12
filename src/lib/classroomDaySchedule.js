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

const dateIsScheduled = (rule, date, weekday) =>
  rule.enabled !== false
  && (rule.weekdays || []).includes(weekday)
  && (!rule.effective_from || date >= rule.effective_from)
  && (!rule.effective_until || date <= rule.effective_until)

export function scheduleForDate({ date, classroomId, routines = [], shifts = [] }) {
  const weekday = weekdayFor(date)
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
      const periods = change?.periods || (rule.periods || []).filter(
        (item) => (item.weekdays || []).includes(weekday),
      )
      return {
        id: actual?.id || 'routine-' + rule.id + '-' + date,
        kind: 'recurring',
        ruleId: rule.id,
        label: change?.label || actual?.label || rule.label,
        start: change?.start_time || rule.start_time,
        end: change?.end_time || rule.end_time,
        room: rule.room_name,
        periodCount: periods.length || (!rule.periods?.length && rule.teacher_id ? 1 : 0),
        status: skipped || actual?.status === 'cancelled' ? 'cancelled' : actual?.status || 'planned',
        changed: Boolean(change),
        skipped,
        skipReason: skippedEntry?.reason || '',
        dateChangesAvailable: Boolean(rule.date_changes_available),
      }
    })

  const oneTime = occurrences.filter((item) => !item.weekly_routine_id).map((item) => ({
    id: item.id,
    kind: 'one-time',
    shift: item,
    label: item.label,
    start: localTime(item.opens_at),
    end: localTime(item.closes_at),
    periodCount: (item.periods || []).length,
    status: item.status,
  }))

  return [...recurring, ...oneTime].sort((a, b) =>
    (a.start || '').localeCompare(b.start || '') || a.label.localeCompare(b.label))
}
