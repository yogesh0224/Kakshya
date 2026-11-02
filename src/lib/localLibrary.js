const STORAGE_KEY = 'kakshya:library-resources:v2'
const LEGACY_STORAGE_KEY = 'kakshya:library-resources'

function readStoredResources() {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function readLegacyResources() {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(LEGACY_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function writeAllResources(resources) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(resources))
}

function initializeStore(defaultResources = []) {
  const existing = readStoredResources()
  if (existing) return existing

  const legacy = readLegacyResources()
  const initial = (legacy || defaultResources).map((item) => ({
    ...item,
    ownerUserId: item.ownerUserId || 'teacher-suresh',
  }))

  writeAllResources(initial)
  return initial
}

// Check ownership without initializing a new browser Library store as a side
// effect. Older classroom attachments may lack an owner, but must not become
// visible to everyone simply because they share a class ID.
export function hasOwnedLibraryResource(resourceId, userId) {
  if (!resourceId || !userId) return false
  const stored = readStoredResources() || readLegacyResources() || []
  return stored.some((item) =>
    String(item.id) === String(resourceId)
    && String(item.ownerUserId || 'teacher-suresh') === String(userId))
}

export function getLibraryResources(defaultResources = [], ownerUserId = '') {
  const all = initializeStore(defaultResources)
  if (!ownerUserId) return all
  return all.filter((item) => item.ownerUserId === ownerUserId)
}

export function saveLibraryResources(resources, ownerUserId = '') {
  if (typeof window === 'undefined') return

  if (!ownerUserId) {
    writeAllResources(resources)
    return
  }

  const all = initializeStore([])
  const otherOwners = all.filter((item) => item.ownerUserId !== ownerUserId)
  const owned = resources.map((item) => ({ ...item, ownerUserId }))
  writeAllResources([...owned, ...otherOwners])
}

export function recentUseRank(item) {
  const value = String(item.lastUsed || '').toLowerCase()

  if (value.includes('today')) return 0
  if (value.includes('yesterday')) return 1
  if (value.includes('2 days')) return 2
  if (value.includes('3 days')) return 3
  if (value.includes('last week')) return 7
  if (value.includes('not used') || value.includes('not presented')) return 999

  return 30
}
