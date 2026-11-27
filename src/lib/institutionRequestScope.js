// Scope asynchronous UI updates to one verified account and institution.
// This is a presentation-state fence, never an authorization mechanism.
export function createInstitutionRequestScope(accountId, orgId) {
  let active = true
  let revision = 0
  let writing = false
  return {
    orgId,
    isActive: (account, org) => active && account === accountId && org === orgId,
    beginRead: () => ++revision,
    isLatestRead: (ticket) => active && ticket === revision,
    beginWrite() {
      if (!active || writing) return false
      writing = true
      return true
    },
    writePending: () => writing,
    endWrite() { writing = false },
    invalidate() { active = false; revision += 1; writing = false },
  }
}
