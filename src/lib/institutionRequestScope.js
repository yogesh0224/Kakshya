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

// A missing child resource does not necessarily mean the whole lesson is denied.
// The overview itself, however, is an authoritative institution access check.
export function institutionAccessRequiresRecheck(status, { includeMissing = true } = {}) {
  return status === 401 || status === 403 || (includeMissing && status === 404)
}
