// Setup guidance only: server authorization and live classroom checks remain
// authoritative. Never infer pairing, timetable, PIN or lesson readiness here.
export function firstClassSetup(overview) {
  if (!overview || !['owner', 'coordinator'].includes(overview.role) ||
      !Array.isArray(overview.members) || !Array.isArray(overview.classes)) return null
  if (!overview.classes.every(item => item && typeof item.id === 'string' &&
      typeof item.status === 'string' && Array.isArray(item.teachers) &&
      item.teachers.every(person => person && typeof person.id === 'string'))) return null
  if (!overview.members.every(person => person && typeof person.id === 'string' &&
      typeof person.active === 'boolean' && typeof person.is_active === 'boolean' &&
      typeof person.assignment_eligibility?.allowed === 'boolean')) return null
  const activeClasses = overview.classes.filter(item => item.status === 'active')
  const eligibleIds = new Set(overview.members.filter(person =>
    person.active && person.is_active && person.assignment_eligibility.allowed &&
    person.assignment_eligibility.role === 'teacher').map(person => person.id))
  const assignedClasses = activeClasses.filter(item => item.teachers.some(person => eligibleIds.has(person.id)))
  return {
    hasClass: activeClasses.length > 0,
    hasTeacher: eligibleIds.size > 0,
    hasAssignedTeacher: assignedClasses.length > 0,
    next: !activeClasses.length ? 'create-class' :
      !eligibleIds.size ? 'people' : !assignedClasses.length ? 'assign-teacher' : 'classrooms',
  }
}
