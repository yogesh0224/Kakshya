// Read-model for institution operations. This is presentation-only and never
// grants, revokes, or verifies permission: the Django authorization layer owns
// those decisions. Subscription records are not proof of payment or enforcement.
const qualifying = new Set(['trialing', 'active'])

export function latestInstitutionGrant(institutionId, subscriptions = []) {
  return subscriptions.filter((item) =>
    item?.target_type === 'institution' &&
    String(item.target?.id) === String(institutionId)
  ).slice().sort((a, b) => {
    const stamp = (entry) => Date.parse(entry?.updated_at || entry?.created_at || '') || 0
    return stamp(b) - stamp(a)
  })[0] || null
}

export function institutionReadiness(institution, subscriptions = [], now = Date.now()) {
  const grant = latestInstitutionGrant(institution.id, subscriptions)
  const problems = []
  if (!institution.owner) problems.push('Owner not assigned')
  if (!institution.active) problems.push('Institution paused')

  let accessLabel = 'No grant recorded'
  let accessKind = 'missing'
  if (grant) {
    const starts = Date.parse(grant.starts_at)
    const ends = grant.ends_at ? Date.parse(grant.ends_at) : null
    if (!qualifying.has(grant.status)) {
      accessKind = 'paused'
      accessLabel = 'Grant ' + String(grant.status || 'unavailable').replaceAll('_', ' ')
    } else if (!Number.isFinite(starts) || (grant.ends_at && !Number.isFinite(ends))) {
      accessLabel = 'Grant date needs review'
      accessKind = 'invalid'
    } else if (starts > now) {
      accessLabel = 'Grant begins later'
      accessKind = 'scheduled'
    } else if (ends !== null && ends <= now) {
      accessLabel = 'Grant term ended'
      accessKind = 'ended'
    } else {
      accessLabel = grant.status === 'trialing' ? 'Pilot recorded' : 'Grant recorded'
      accessKind = 'recorded'
    }
  }
  if (accessKind !== 'recorded') problems.push(accessLabel)
  const seats = Number(grant?.teacher_seats)
  if (accessKind === 'recorded' &&
      Number.isFinite(seats) &&
      Number(institution.teacher_count || 0) > seats) {
    problems.push('Teacher seats exceeded')
  }
  return {
    grant, accessLabel, accessKind, problems,
    needsAttention: problems.length > 0,
    teacherCount: Number(institution.teacher_count || 0),
    seatCount: Number.isFinite(seats) && seats > 0 ? seats : null,
  }
}
