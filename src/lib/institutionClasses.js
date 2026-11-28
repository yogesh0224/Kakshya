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
  return {eligible, unavailable: available.filter(person => !eligible.includes(person)),
    verified: members.every(person => typeof person.assignment_eligibility?.allowed === 'boolean')}
}
export function canUnassignPerson(person, member, classroom, actingRole) {
  return Boolean(member && classroom?.created_by_id && classroom.status === 'active'
    && person.id !== classroom.created_by_id
    && (member.role !== 'owner' || actingRole === 'owner'))
}
