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
    targetClassId: assignedClasses[0]?.id || activeClasses[0]?.id || '',
    assignedClassIds: assignedClasses.map(item => item.id),
    next: !activeClasses.length ? 'create-class' :
      !eligibleIds.size ? 'people' : !assignedClasses.length ? 'assign-teacher' : 'classrooms',
  }
}

// The owner/coordinator guide establishes the eligible assignment; a
// different class's paired room must never satisfy this class's setup.
export function firstClassRoomStep(setup, rooms, verified) {
  if (!setup?.hasAssignedTeacher || !Array.isArray(setup.assignedClassIds)
      || !setup.assignedClassIds.length) return null
  const classIds = setup.assignedClassIds
  if (!verified || !Array.isArray(rooms) || !rooms.every(r => r
      && typeof r.enabled === 'boolean' && typeof r.paired === 'boolean'
      && Array.isArray(r.classes) && r.classes.every(c => c && typeof c.id === 'string'))) {
    return { next: 'unknown', classId: classIds[0] }
  }
  const withRoom = classIds.filter(id => rooms.some(r => r.enabled && r.classes.some(c => c.id === id)))
  const paired = withRoom.find(id => rooms.some(r => r.enabled && r.paired && r.classes.some(c => c.id === id)))
  return paired ? { next: 'schedule', classId: paired }
    : withRoom.length ? { next: 'pair', classId: withRoom[0] }
    : { next: 'room', classId: classIds[0] }
}
