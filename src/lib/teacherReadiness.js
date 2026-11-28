// Coordinator readiness is a dated, read-only projection, not a teaching grant.
export function verifyTeacherReadiness(payload, localDate) {
  if (payload?.local_date !== localDate || !Array.isArray(payload.teachers)
      || !Array.isArray(payload.ineligible) || !Number.isInteger(payload.assigned_count)
      || payload.assigned_count !== payload.teachers.length + payload.ineligible.length) return null
  const validId = (row) => row && typeof row.teacher_id === 'string' && Boolean(row.teacher_id)
  if (!payload.teachers.every((row) => validId(row) && typeof row.issued === 'boolean')
      || !payload.ineligible.every((row) => validId(row) && typeof row.name === 'string'
        && typeof row.reason === 'string' && Boolean(row.reason))) return null
  const ids = [...payload.teachers, ...payload.ineligible].map((row) => row.teacher_id)
  if (new Set(ids).size !== ids.length) return null
  // Never carry unexpected secret-bearing properties into the UI.
  return { localDate, assignedCount: payload.assigned_count,
    rows: payload.teachers.map(({teacher_id, issued}) => ({teacher_id, issued})),
    ineligible: payload.ineligible.map(({teacher_id, name, reason}) => ({teacher_id, name, reason})) }
}

export function teacherReadinessDirectory(readiness, assignedTeachers) {
  const names = new Map(assignedTeachers.map((teacher) => [String(teacher.id), teacher.name || teacher.display_name || teacher.username]))
  const rows = [
    ...readiness.ineligible.map((teacher) => ({id: teacher.teacher_id, name: teacher.name || names.get(teacher.teacher_id) || 'Assigned teacher', status: 'review', reason: teacher.reason})),
    ...readiness.rows.map((teacher) => ({id: teacher.teacher_id, name: names.get(teacher.teacher_id) || 'Assigned teacher', status: teacher.issued ? 'issued' : 'not-issued'})),
  ]
  const rank = {review: 0, 'not-issued': 1, issued: 2}
  rows.sort((a, b) => rank[a.status] - rank[b.status] || a.name.localeCompare(b.name))
  const ids = new Set(rows.map((row) => row.id))
  return { rows, issued: readiness.rows.filter((row) => row.issued).length,
    eligible: readiness.rows.length, review: readiness.ineligible.length,
    rosterMismatch: ids.size !== names.size || [...ids].some((id) => !names.has(id)) }
}
