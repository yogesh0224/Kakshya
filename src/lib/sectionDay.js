export function weeklyLesson(value, subjects) {
  if (!value) return null
  if (typeof value === 'object') return { subject: value.subject, teachers: [value.teacher] }
  const teacher = subjects.get(value)?.lead
  return { subject: value, teachers: teacher ? [teacher] : [] }
}

export function rankedTeachers(teachers, busy, regular = new Set()) {
  return teachers
    .map((t) => ({ ...t, reason: busy(t.id), familiar: regular.has(t.id) }))
    .sort(
      (a, b) =>
        Number(!!a.reason) - Number(!!b.reason) ||
        Number(b.familiar) - Number(a.familiar) ||
        a.name.localeCompare(b.name),
    )
}

export const overlaps = (starts, ends, i, j) => starts[i] < ends[j] && starts[j] < ends[i]

export function buildPeriods(start, count, duration, gap, name) {
  const [hour, minute] = start.split(':').map(Number)
  const format = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
  if (
    !start ||
    !name.trim() ||
    ![count, duration, gap].every(Number.isInteger) ||
    count < 1 ||
    count > 32 ||
    duration < 1 ||
    gap < 0
  )
    return []
  const first = hour * 60 + minute
  if (first + count * duration + (count - 1) * gap >= 1440) return []
  return Array.from({ length: count }, (_, i) => {
    const at = first + i * (duration + gap)
    return [format(at), format(at + duration), name.trim()]
  })
}
