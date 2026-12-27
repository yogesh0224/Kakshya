import { isAllowedOfflineResourceUrl } from './resourceNavigation.js'

export const RESOURCE_CACHE_NAME = 'kakshya-resource-files-v1'
const PRIVATE_CACHE_PREFIX = 'kakshya-resource-files-private-v2-'
const AUTH_SESSION_KEY = 'kakshya:auth-session:v2'

const SAFE_OFFLINE_TYPES = new Set([
  'application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
])

function mediaType(value) {
  return String(value || '').split(';', 1)[0].trim().toLowerCase()
}

function safeOfflineResponse(response, seed = false) {
  if (!response?.ok || response.redirected) return false
  const type = mediaType(response.headers.get('content-type'))
  return seed ? type === 'application/pdf' : SAFE_OFFLINE_TYPES.has(type)
}

const seedUrls = [
  '/resources/dbms-notes-v1.pdf',
  '/resources/html-forms-validation-v1.pdf',
]

export function resourceCacheNameForUrl(url) {
  if (!url) return null
  // Only published demo fixtures can use the global offline cache. User
  // uploads, teaching documents and any other URLs are account-scoped.
  if (seedUrls.includes(url)) return RESOURCE_CACHE_NAME
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_KEY)
    const session = raw ? JSON.parse(raw) : null
    const userId = String(session?.userId || '')
    return userId ? PRIVATE_CACHE_PREFIX + encodeURIComponent(userId) : null
  } catch {
    return null
  }
}

export async function clearPrivateResourceCaches() {
  if (!supportsOfflineFileCache()) return
  try {
    const names = await caches.keys()
    // The old shared cache might contain uploaded files from an older build;
    // discard it too. Public seed PDFs can be downloaded again.
    await Promise.all(names
      .filter((name) => name === RESOURCE_CACHE_NAME || name.startsWith(PRIVATE_CACHE_PREFIX))
      .map((name) => caches.delete(name)))
  } catch {
    // Browser storage permissions can change; cache cleanup is best-effort.
  }
}

export function supportsOfflineFileCache() {
  return typeof window !== 'undefined' && 'caches' in window
}

export async function cacheResourceFile(url) {
  if (!url) return { ok: false, reason: 'missing-url' }
  if (!isAllowedOfflineResourceUrl(url)) return { ok: false, reason: 'invalid-file-url' }
  if (!supportsOfflineFileCache()) return { ok: false, reason: 'cache-unavailable' }
  const cacheName = resourceCacheNameForUrl(url)
  if (!cacheName) return { ok: false, reason: 'not-authenticated' }

  try {
    const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', redirect: 'error' })
    if (!response.ok) return { ok: false, reason: 'fetch-failed' }
    if (!safeOfflineResponse(response, seedUrls.includes(url))) {
      return { ok: false, reason: 'invalid-file' }
    }
    const bytes = await response.clone().blob()
    if (bytes.size === 0) return { ok: false, reason: 'empty-file' }

    const cache = await caches.open(cacheName)
    await cache.put(url, response.clone())
    return { ok: true }
  } catch {
    return { ok: false, reason: 'network-error' }
  }
}

export async function removeCachedResourceFile(url) {
  if (!isAllowedOfflineResourceUrl(url) || !supportsOfflineFileCache()) return false
  const cacheName = resourceCacheNameForUrl(url)
  if (!cacheName) return false
  const cache = await caches.open(cacheName)
  return cache.delete(url)
}

export async function hasCachedResourceFile(url) {
  if (!isAllowedOfflineResourceUrl(url) || !supportsOfflineFileCache()) return false
  const cacheName = resourceCacheNameForUrl(url)
  if (!cacheName) return false
  const cache = await caches.open(cacheName)
  return safeOfflineResponse(await cache.match(url), seedUrls.includes(url))
}

export async function ensureSeedOfflineFiles() {
  if (!supportsOfflineFileCache()) return

  const cache = await caches.open(RESOURCE_CACHE_NAME)
  await Promise.all(
    seedUrls.map(async (url) => {
      const existing = await cache.match(url)
      if (safeOfflineResponse(existing, true)) return
      if (existing) await cache.delete(url)

      try {
        const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', redirect: 'error' })
        if (safeOfflineResponse(response, true)) await cache.put(url, response)
      } catch {
        // Seed hydration is best-effort. The UI will explain unavailable offline files.
      }
    }),
  )
}

export async function readCachedResourceFile(url) {
  if (!isAllowedOfflineResourceUrl(url) || !supportsOfflineFileCache()) return null
  const cacheName = resourceCacheNameForUrl(url)
  if (!cacheName) return null
  try {
    const cache = await caches.open(cacheName)
    const response = await cache.match(url)
    if (!safeOfflineResponse(response, seedUrls.includes(url))) return null
    const blob = await response.blob()
    return blob.size && SAFE_OFFLINE_TYPES.has(mediaType(blob.type)) ? blob : null
  } catch {
    return null
  }
}
