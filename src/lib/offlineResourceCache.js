export const RESOURCE_CACHE_NAME = 'kakshya-resource-files-v1'

const seedUrls = [
  '/resources/dbms-notes-v1.pdf',
  '/resources/html-forms-validation-v1.pdf',
]

export function supportsOfflineFileCache() {
  return typeof window !== 'undefined' && 'caches' in window
}

export async function cacheResourceFile(url) {
  if (!url) return { ok: false, reason: 'missing-url' }
  if (!supportsOfflineFileCache()) return { ok: false, reason: 'cache-unavailable' }

  try {
    const response = await fetch(url, { cache: 'no-store', credentials: 'include' })
    if (!response.ok) return { ok: false, reason: 'fetch-failed' }
    if (response.headers.get('content-type')?.includes('text/html')) {
      return { ok: false, reason: 'invalid-file' }
    }
    const bytes = await response.clone().blob()
    if (bytes.size === 0) return { ok: false, reason: 'empty-file' }

    const cache = await caches.open(RESOURCE_CACHE_NAME)
    await cache.put(url, response.clone())
    return { ok: true }
  } catch {
    return { ok: false, reason: 'network-error' }
  }
}

export async function removeCachedResourceFile(url) {
  if (!url || !supportsOfflineFileCache()) return false
  const cache = await caches.open(RESOURCE_CACHE_NAME)
  return cache.delete(url)
}

export async function hasCachedResourceFile(url) {
  if (!url || !supportsOfflineFileCache()) return false
  const cache = await caches.open(RESOURCE_CACHE_NAME)
  return Boolean(await cache.match(url))
}

export async function ensureSeedOfflineFiles() {
  if (!supportsOfflineFileCache()) return

  const cache = await caches.open(RESOURCE_CACHE_NAME)
  await Promise.all(
    seedUrls.map(async (url) => {
      if (await cache.match(url)) return

      try {
        const response = await fetch(url, { cache: 'no-store', credentials: 'include' })
        if (response.ok) await cache.put(url, response)
      } catch {
        // Seed hydration is best-effort. The UI will explain unavailable offline files.
      }
    }),
  )
}

export async function readCachedResourceFile(url) {
  if (!url || !supportsOfflineFileCache()) return null
  try {
    const cache = await caches.open(RESOURCE_CACHE_NAME)
    const response = await cache.match(url)
    if (!response?.ok) return null
    const blob = await response.blob()
    return blob.size ? blob : null
  } catch {
    return null
  }
}
