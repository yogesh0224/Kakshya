const nepalDate = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kathmandu' })

export const WEEK_DAYS = [
  { name: 'Sunday', short: 'Sun', index: 6 },
  { name: 'Monday', short: 'Mon', index: 0 },
  { name: 'Tuesday', short: 'Tue', index: 1 },
  { name: 'Wednesday', short: 'Wed', index: 2 },
  { name: 'Thursday', short: 'Thu', index: 3 },
  { name: 'Friday', short: 'Fri', index: 4 },
  { name: 'Saturday', short: 'Sat', index: 5 },
]
export const SCHOOL_DAYS = [6, 0, 1, 2, 3, 4]
export const isoDate = (date) => new Date(date).toISOString().slice(0, 10)
export const validIsoDay = (day) => /^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))
  && !Number.isNaN(Date.parse(day + 'T00:00:00Z'))
  && isoDate(day + 'T00:00:00Z') === day

export const weekdayOf = (day) => validIsoDay(day)
  ? (new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7 : -1

export const addDays = (day, offset) => {
  if (!validIsoDay(day)) return ''
  const d = new Date(day + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + offset)
  return isoDate(d)
}
// The week starts on Sunday; backend weekday storage remains Monday=0 … Sunday=6.
export const weekStart = (day) => addDays(day, -(new Date(day + 'T00:00:00Z').getUTCDay()))
export const weekDates = (day) => {
  if (!validIsoDay(day)) return []
  const start = weekStart(day)
  return WEEK_DAYS.map((_, i) => addDays(start, i))
}
export const shortDate = (day, options = { day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' })
    .format(new Date(day + 'T00:00:00Z'))

export const clockMinutes = (value) => {
  if (!/^\d{2}:\d{2}$/.test(String(value || ''))) return NaN
  const [h, m] = value.split(':').map(Number)
  return h >= 0 && h <= 23 && m >= 0 && m <= 59 ? h * 60 + m : NaN
}
export const clockString = (minutes) =>
  [Math.floor(minutes / 60), minutes % 60].map((x) => String(x).padStart(2, '0')).join(':')

const cloneLesson = (item) => ({
  subject: String(item.subject || ''),
  teacher_id: String(item.teacher_id || ''),
  start_time: String(item.start_time || ''),
  end_time: String(item.end_time || ''),
})
const blankDayMap = () => Object.fromEntries([...Array(7).keys()].map((day) => [day, []]))
export const copyLesson = cloneLesson

export function timetableDraft(rule, { classroom, rooms = [], selectedDate = nepalDate() } = {}) {
  // Start with one day. Adding days via copy should never silently schedule empty classes.
  const todayIndex = weekdayOf(selectedDate)
  const activeDays = rule ? [...(rule.weekdays || [])] : [todayIndex < 0 ? 6 : todayIndex]
  const byDay = blankDayMap()
  if (rule?.periods?.length) {
    for (const period of rule.periods) {
      for (const day of period.weekdays || []) {
        if (byDay[day]) byDay[day].push(cloneLesson(period))
      }
    }
  } else if (rule?.teacher_id) {
    for (const day of activeDays) byDay[day] = [cloneLesson({
      start_time: rule.start_time, end_time: rule.end_time,
      teacher_id: rule.teacher_id, subject: rule.subject || classroom?.subject || rule.label,
    })]
  }
  for (const day of [...Array(7).keys()]) {
    byDay[day].sort((a, b) => a.start_time.localeCompare(b.start_time))
  }
  const defaultDay = activeDays.includes(weekdayOf(selectedDate))
    ? weekdayOf(selectedDate) : (activeDays.includes(6) ? 6 : activeDays[0] ?? 6)
  // New timetables start with an immediately editable lesson, not an empty form.
  if (!rule) byDay[defaultDay] = [{
    start_time: '08:00', end_time: '08:45', teacher_id: '',
    subject: classroom?.subject || '',
  }]
  const room = rooms.find((room) => room.enabled && room.classes?.some(
    (item) => String(item.id) === String(classroom?.id),
  ))
  return {
    id: rule?.id || '',
    revision: rule?.revision,
    class_id: classroom?.id || '',
    room_id: rule?.room_id || room?.id || '',
    label: rule?.label || 'Weekly classes',
    activeDays,
    repeatTogether: !rule,
    selectedDay: defaultDay,
    byDay,
    effective_from: rule?.effective_from || nepalDate(),
    effective_until: rule?.effective_until || '',
    auto_prepare: rule?.auto_prepare !== false,
    enabled: rule?.enabled !== false,
  }
}

export function addLessonToDay(byDay, day, durationMinutes = 45, breakMinutes = 0) {
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 180 || !Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 120) return null
  const current = byDay[day] || []
  const end = current.length
    ? current.reduce((latest, item) => Math.max(latest, clockMinutes(item.end_time) || 0), 0)
    : 8 * 60
  const start = end + (current.length ? breakMinutes : 0)
  if (start + durationMinutes > 23 * 60 + 59) return null
  return {
    ...byDay, [day]: [...current, {
      start_time: clockString(start),
      end_time: clockString(start + durationMinutes),
      subject: '', teacher_id: '',
    }],
  }
}

export function copyLessonsBetweenDays(draft, origin, targets) {
  if (!draft?.activeDays?.includes(origin)) return draft
  const updated = { ...draft.byDay }
  const added = []
  for (const target of targets) {
    if (target !== origin && Number.isInteger(target) && target >= 0 && target <= 6) {
      updated[target] = (draft.byDay[origin] || []).map(cloneLesson)
      added.push(target)
    }
  }
  return { ...draft, byDay: updated,
    activeDays: [...new Set([...draft.activeDays, ...added])],
  }
}

export function validateTimetable(draft) {
  if (!draft?.room_id) return { error: 'Choose a room.' }
  if (!draft.activeDays?.length) return { error: 'Choose at least one day.' }
  if (!draft.label?.trim()) return { error: 'Enter a timetable name.' }
  if (!validIsoDay(draft.effective_from) ||
      (draft.effective_until && (!validIsoDay(draft.effective_until)
        || draft.effective_until < draft.effective_from))) {
    return { error: 'Check the timetable dates.' }
  }
  for (const day of draft.activeDays) {
    const entries = [...(draft.byDay[day] || [])]
      .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)))
    if (!entries.length) return { day, error: 'Add lessons for ' + WEEK_DAYS.find((x) => x.index === day).name + '.' }
    let previousEnd = -1
    for (const item of entries) {
      const start = clockMinutes(item.start_time), end = clockMinutes(item.end_time)
      if (!item.subject?.trim() || !item.teacher_id) return { day, error: 'Add a subject and teacher to every lesson.' }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
        return { day, error: 'Check the lesson times.' }
      }
      if (start < previousEnd) return { day, error: 'Two lessons overlap.' }
      previousEnd = end
    }
  }
  return null
}

export function timetablePayload(draft) {
  const flat = []
  for (const day of draft.activeDays) {
    for (const item of draft.byDay[day] || []) {
      flat.push({ ...cloneLesson(item), day })
    }
  }
  // Share identical lessons across days to respect the backend's 80-template limit.
  const grouped = new Map()
  for (const item of flat) {
    const key = JSON.stringify([item.start_time, item.end_time, item.subject, item.teacher_id])
    if (!grouped.has(key)) grouped.set(key, { teacher_id: item.teacher_id,
      subject: item.subject.trim(), start_time: item.start_time, end_time: item.end_time,
      weekdays: [] })
    grouped.get(key).weekdays.push(item.day)
  }
  const periods = [...grouped.values()]
  if (!periods.length || periods.length > 80) return { error: 'Too many lessons in this timetable.' }
  const starts = periods.map((x) => x.start_time).sort()
  const ends = periods.map((x) => x.end_time).sort()
  return {
    class_id: draft.class_id, room_id: draft.room_id,
    label: draft.label.trim(), teacher_id: null, subject: '',
    weekdays: [...draft.activeDays].sort((a, b) => a - b),
    start_time: starts[0], end_time: ends[ends.length - 1],
    effective_from: draft.effective_from,
    effective_until: draft.effective_until || null,
    auto_prepare: draft.auto_prepare, enabled: draft.enabled, periods,
  }
}

// Include retained off-day drafts in replacement warnings.
export function copyWouldReplaceLessons(draft, origin, targets) {
  return targets.some((day) => day !== origin && (draft.byDay[day]?.length || 0) > 0)
}

export function lessonEntryDefaults(rows) {
  const last = rows.at(-1)
  const length = last ? clockMinutes(last.end_time) - clockMinutes(last.start_time) : NaN
  return Number.isInteger(length) && length >= 1 && length <= 180 ? length : 45
}


// Edit only a block that can still apply on or after tomorrow, not a
// historical predecessor. The selected browsing date is deliberately separate.
export function editableWeeklyRules(rules, today = nepalDate()) {
  const tomorrow = addDays(today, 1)
  return rules.filter(rule => !rule.effective_until || rule.effective_until >= tomorrow)
}

export function futureTimetableDraft(rule, options = {}, today = nepalDate()) {
  const draft = timetableDraft(rule, options)
  if (rule) {
    draft.original_effective_from = rule.effective_from
    draft.effective_from = [rule.effective_from, addDays(today, 1)].sort().at(-1)
  }
  return draft
}

// Compare named teaching periods independent of serialized ordering.
const weeklyPeriodSignature = periods => Array.isArray(periods) ? JSON.stringify(periods.map(period =>
  JSON.stringify([period.teacher_id, period.subject, period.start_time, period.end_time,
    Array.isArray(period.weekdays) ? [...period.weekdays].sort((a, b) => a - b) : null])).sort()) : null

export function verifiedWeeklySaveReceipt(value, draft, payload, decisionDay = nepalDate()) {
  if (!value || typeof value.id !== 'string' || !value.id ||
      value.class_id !== payload.class_id || value.room_id !== payload.room_id ||
      value.label !== payload.label || value.effective_from !== payload.effective_from ||
      (value.effective_until || null) !== (payload.effective_until || null) ||
      value.enabled !== payload.enabled || value.auto_prepare !== payload.auto_prepare ||
      value.start_time !== payload.start_time || value.end_time !== payload.end_time ||
      !Array.isArray(value.weekdays) || !Array.isArray(payload.weekdays) ||
      JSON.stringify([...value.weekdays].sort()) !== JSON.stringify([...payload.weekdays].sort()) ||
      !Array.isArray(value.periods) || !Array.isArray(payload.periods) ||
      weeklyPeriodSignature(value.periods) !== weeklyPeriodSignature(payload.periods)) return false
  if (!draft.id) return value.revision === 0 && !value.supersedes_id
  if (!validIsoDay(draft.original_effective_from) || !validIsoDay(decisionDay) ||
      payload.effective_from <= decisionDay) return false
  const mustSplit = draft.original_effective_from <= decisionDay
  if (!mustSplit) return value.id === draft.id && value.revision === draft.revision + 1 && !value.supersedes_id
  return value.id !== draft.id && value.supersedes_id === draft.id && value.revision === 0 &&
    value.previous_revision === draft.revision + 1 &&
    value.previous_effective_until === addDays(payload.effective_from, -1)
}

// The first draft is one lesson list with a set of weekdays. Materialize
// independent rows so validation, teacher assignment and saving use one model.
export function repeatRoutine(draft, days = draft.activeDays) {
  if (draft.id || !draft.repeatTogether) return draft
  const selected = WEEK_DAYS.map(day => day.index).filter(day => days.includes(day))
  const source = draft.byDay[draft.selectedDay]
  const byDay = blankDayMap()
  const selectedDay = selected.includes(draft.selectedDay) ? draft.selectedDay : selected[0] ?? draft.selectedDay
  // Keep the unsaved lesson list while switching the only selected day.
  for (const day of selected.length ? selected : [selectedDay]) byDay[day] = source.map(cloneLesson)
  return { ...draft, byDay, selectedDay, activeDays: selected }
}

export function routinePreviewDate(draft, browsingDate) {
  const start = draft.effective_from
  const end = draft.effective_until
  if (!draft.enabled || !validIsoDay(start)) return browsingDate
  const anchor = browsingDate >= start && (!end || browsingDate <= end) ? browsingDate : start
  for (const base of [anchor, start]) {
    for (let offset = 0; offset < 7; offset++) {
      const date = addDays(base, offset)
      if (end && date > end) break
      if (draft.activeDays.includes(weekdayOf(date))) return date
    }
  }
  return browsingDate
}
