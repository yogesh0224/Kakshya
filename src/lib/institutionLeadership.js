// Pure UI navigation rules; the Django institution membership checks remain
// the authority for every account, invitation, class, and subscription action.
export function institutionStartTab(role) {
  return role === 'coordinator' ? 'classroom' : 'overview'
}

export function canAppointAcademicCoordinator(role) {
  return role === 'owner'
}
