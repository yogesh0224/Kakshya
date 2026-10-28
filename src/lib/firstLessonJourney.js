// Show first-lesson guidance only for a verified, editable Django class.
// A failed class-material or Class Memory read must never masquerade as empty.
export function firstLessonJourneyStatus({
  serverBacked = false,
  operationalStatus = '',
  resourcesVerified = false,
  memoriesVerified = false,
  resources = [],
  memories = [],
} = {}) {
  if (!serverBacked || (operationalStatus && operationalStatus !== 'active')) return null
  if (!resourcesVerified || !memoriesVerified) return null
  if (!Array.isArray(resources) || !Array.isArray(memories)) return null
  if (memories.length) return null
  return resources.length ? 'prepare-lesson' : 'add-material'
}
