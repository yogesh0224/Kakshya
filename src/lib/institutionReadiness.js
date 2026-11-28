// Read-model for institution operations. This is presentation-only and never
// grants, revokes, or verifies permission: the Django authorization layer owns
// those decisions. Subscription records are not proof of payment or enforcement.
const qualifying = new Set(['trialing', 'active'])

function grantStamp(entry) {
  return Date.parse(entry?.updated_at || entry?.created_at || '') || 0
}

// Stable first-in-input tie breaking matches the previous stable sort.
export function latestInstitutionGrant(institutionId, subscriptions = []) {
  const key = String(institutionId)
  let latest = null
  let latestStamp = -Infinity
  for (const item of subscriptions) {
    if (item?.target_type !== 'institution' || String(item.target?.id) !== key) continue
    const stamp = grantStamp(item)
    if (stamp > latestStamp) {
      latest = item
      latestStamp = stamp
    }
  }
  return latest
}

export function indexLatestInstitutionGrants(subscriptions = []) {
  const entries = new Map()
  for (const item of subscriptions) {
    if (item?.target_type !== 'institution') continue
    const key = String(item.target?.id)
    const stamp = grantStamp(item)
    const previous = entries.get(key)
    if (!previous || stamp > previous.stamp) entries.set(key, { grant: item, stamp })
  }
  return entries
}

export function institutionReadiness(institution, subscriptions = [], now = Date.now()) {
  return institutionReadinessFromGrant(institution, latestInstitutionGrant(institution.id, subscriptions), now)
}

export function institutionReadinessFromGrant(institution, grant = null, now = Date.now()) {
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
