// Navigation is based on verified account-scoped institution and application responses.
// Being logged in alone does not imply institutional access.
const MANAGING_ROLES = new Set(['owner', 'coordinator', 'manager'])

export function institutionNavFromDirectory(payload, applications = null) {
  const institutions = Array.isArray(payload?.institutions) ? payload.institutions : []
  const managed = institutions.filter((org) =>
    org?.id && MANAGING_ROLES.has(org.role),
  )
  const managedIds = new Set(managed.map((org) => String(org.id)))
  // Keep a teacher's school-specific workspace, but don't duplicate the
  // same school as both a management entry and a teaching entry.
  const teachers = institutions.filter((org) =>
    org?.id && org.is_assigned_teacher === true && !managedIds.has(String(org.id)),
  )
  return {
    staff: managed.length > 0,
    multipleManaged: managed.length > 1,
    teachers,
    invitations: Array.isArray(payload?.invitations) && payload.invitations.length > 0,
    activeRequest: Array.isArray(applications?.results) && applications.results.some((item) =>
      item?.status === 'pending' || item?.status === 'declined',
    ),
  }
}

export const EMPTY_INSTITUTION_NAV = Object.freeze({
  staff: false,
  multipleManaged: false,
  teachers: [],
  invitations: false,
  activeRequest: false,
})

export function institutionNavForAccount(accountId, state) {
  // A completed request from a previous account must never put its school
  // names, role links or invitations into the next account's navigation.
  return accountId && state?.accountId === accountId ? state : EMPTY_INSTITUTION_NAV
}

export const INSTITUTION_REQUESTS_CHANGED = 'kakshya:institution-requests-changed'

export function announceInstitutionRequestChange() {
  if (typeof window === 'undefined') return
  // UI notification only. Consumers fetch the authoritative Django status.
  window.dispatchEvent(new Event(INSTITUTION_REQUESTS_CHANGED))
}
