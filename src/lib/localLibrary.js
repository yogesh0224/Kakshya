const STORAGE_KEY = 'kakshya:library-resources'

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

export function getLibraryResources(defaultResources) {
  return readStoredResources() || defaultResources
}

export function saveLibraryResources(resources) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(resources))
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
