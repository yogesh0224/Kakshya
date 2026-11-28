// Filter only the already authorized institution overview; never infer entitlement.
export const PEOPLE_PAGE_SIZE = 25
export function memberRoleLabel(role) {
  return ({owner:'Owner', coordinator:'Academic coordinator', manager:'Manager', teacher:'Teacher', student:'Student'})[role] || 'Other role'
}

export function peopleDirectory(members, {query = '', role = 'all', status = 'all', page = 1} = {}) {
  const search = query.trim().toLowerCase()
  const activeMembers = members.filter(person => person.active === true)
  const matching = activeMembers.filter(person =>
    (role === 'all' || (role === 'leadership' ? ['owner','coordinator','manager'].includes(person.role) : person.role === role))
    && (status === 'all' || (status === 'inactive' ? person.is_active === false : person.is_active === true))
    && [person.name, person.email, person.username, person.role, memberRoleLabel(person.role)].some(value => String(value || '').toLowerCase().includes(search))
  ).sort((a,b) => String(a.name || '').localeCompare(String(b.name || '')) || String(a.membership_id).localeCompare(String(b.membership_id)))
  const pageCount = Math.max(1, Math.ceil(matching.length / PEOPLE_PAGE_SIZE))
  const currentPage = Math.min(pageCount, Math.max(1, Number.isInteger(page) ? page : 1))
  const start = (currentPage - 1) * PEOPLE_PAGE_SIZE
  return {rows: matching.slice(start,start+PEOPLE_PAGE_SIZE), total: matching.length,
    page: currentPage, pageCount, first: matching.length ? start+1 : 0, last: Math.min(start+PEOPLE_PAGE_SIZE, matching.length),
    counts: {all:activeMembers.length, teacher:activeMembers.filter(p=>p.role==='teacher').length,
      student:activeMembers.filter(p=>p.role==='student').length,
      leadership:activeMembers.filter(p=>['owner','coordinator','manager'].includes(p.role)).length,
      inactive:activeMembers.filter(p=>p.is_active===false).length}}
}
