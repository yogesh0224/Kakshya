export const CLASS_PAGE_SIZE = 20
export const ROSTER_PAGE_SIZE = 25
export function classDirectory(classes, query = '', page = 1) {
  const q = query.trim().toLowerCase()
  const rows = classes.filter(c => [c.name,c.subject].some(value => String(value || '').toLowerCase().includes(q)))
    .sort((a,b) => String(a.name).localeCompare(String(b.name)) || String(a.id).localeCompare(String(b.id)))
  return paginate(rows,page,CLASS_PAGE_SIZE)
}
export function paginate(rows,page = 1,size = ROSTER_PAGE_SIZE) {
  const pageCount = Math.max(1,Math.ceil(rows.length/size))
  const current = Math.min(pageCount,Math.max(1,Number.isInteger(page)?page:1))
  const offset=(current-1)*size
  return {rows:rows.slice(offset,offset+size),total:rows.length,page:current,pageCount}
}
export function assignmentCandidates(members, classroom) {
  const assigned = new Set([...(classroom?.teachers || []), ...(classroom?.students || []),
    ...(classroom?.assignment_review || [])].map(person => person.id))
  const available = members.filter(person => !assigned.has(person.id) && person.active === true)
  const eligible = available.filter(person => person.is_active === true
    && person.assignment_eligibility?.allowed === true
    && ['teacher','student'].includes(person.assignment_eligibility.role))
  const eligibleIds = new Set(eligible.map(person => person.membership_id))
  const validProjection = person => typeof person.assignment_eligibility?.allowed === 'boolean'
    && ['teacher','student'].includes(person.assignment_eligibility.role)
    && (person.assignment_eligibility.allowed === false || person.assignment_eligibility.role === (person.role === 'student' ? 'student' : 'teacher'))
  const verified = members.every(validProjection) && Boolean(classroom && Array.isArray(classroom.assignment_review))
  const byName = (a,b) => String(a.name || '').localeCompare(String(b.name || '')) || String(a.membership_id).localeCompare(String(b.membership_id))
  return {eligible: eligible.sort(byName), unavailable: available.filter(person => !eligibleIds.has(person.membership_id)).sort(byName), verified}
}
export function canUnassignPerson(person, member, classroom, actingRole) {
  return Boolean(member && classroom?.created_by_id && classroom.status === 'active'
    && person.id !== classroom.created_by_id
    && (member.role !== 'owner' || actingRole === 'owner'))
}

// Class access and scheduling are separate writes. Only offer members the
// institution has explicitly cleared for a teacher assignment to this class.
export function timetableTeacherCandidates(members, classroom) {
  if (!Array.isArray(members) || !Array.isArray(classroom?.teachers)
      || !Array.isArray(classroom.students) || classroom.status !== 'active') return []
  const { eligible, verified } = assignmentCandidates(members, classroom)
  if (!verified) return []
  return eligible.filter((person) => person.assignment_eligibility.role === 'teacher'
    && person.id && person.membership_id)
}

// The assignment endpoint takes a membership ID. A lesson takes a user ID.
export function confirmedTeacherId(receipt, assignment, candidates) {
  const person = candidates.find((candidate) => candidate.membership_id === assignment.membershipId)
  if (!person || receipt?.class_id !== assignment.classId || receipt.role !== 'teacher'
      || receipt.member?.membership_id !== person.membership_id || receipt.member.id !== person.id) return null
  return person.id
}
