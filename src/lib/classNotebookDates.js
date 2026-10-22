// All Class Notebook calendar dates follow the viewer's local time zone,
// matching the dates shown in the saved-lesson chronology.
export function classMemoryDayKey(value) {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

function monthParts(monthKey) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(monthKey || ''))
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  // Date's two-digit year special case does not affect current lesson history.
  return year >= 100 ? { year, month } : null
}

export function classMemoryMonthKey(dayKey) {
  const match = /^(\d{4}-(?:0[1-9]|1[0-2]))-(?:0[1-9]|[12]\d|3[01])$/.exec(String(dayKey || ''))
  return match && monthParts(match[1]) ? match[1] : ''
}

export function classMemoryMonthLabel(monthKey) {
  const parts = monthParts(monthKey)
  if (!parts) return ''
  return new Date(parts.year, parts.month - 1, 1).toLocaleDateString(undefined, {
    month: 'long', year: 'numeric',
  })
}

export function stepClassMemoryMonth(monthKey, offset) {
  const parts = monthParts(monthKey)
  if (!parts || !Number.isInteger(offset)) return ''
  const date = new Date(parts.year, parts.month - 1 + offset, 1)
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0')
}

export function classMemoryCalendarDays(monthKey) {
  const parts = monthParts(monthKey)
  if (!parts) return []
  const weekdayOffset = (new Date(parts.year, parts.month - 1, 1).getDay() + 6) % 7
  const daysInMonth = new Date(parts.year, parts.month, 0).getDate()
  const cells = Array(weekdayOffset).fill(null)
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(monthKey + '-' + String(day).padStart(2, '0'))
  }
  while (cells.length % 7) cells.push(null)
  return cells
}

export function classMemoryCalendarDayLabel(dayKey) {
  if (!classMemoryMonthKey(dayKey)) return ''
  const [year, month, day] = dayKey.split('-').map(Number)
  const date = new Date(year, month - 1, day, 12)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return ''
  return date.toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  })
}
