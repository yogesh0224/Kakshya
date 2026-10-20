import { getStudentResource } from '../data/studentExperience'
import { getAuthSession } from './localAuth'
import {
  cacheResourceFile,
  hasCachedResourceFile,
  readCachedResourceFile,
  removeCachedResourceFile,
} from './offlineResourceCache'

const STORAGE_KEY = 'kakshya:student-downloads:v1'
const STORAGE_LIMIT_BYTES = 5 * 1024 * 1024

// No fixture download is silently treated as a file the student actually saved.
// Cache proof is established asynchronously on the current device.
const verifiedCacheUrls = new Set()

function storeKey() {
  return STORAGE_KEY + ':' + encodeURIComponent(String(getAuthSession()?.userId || 'anonymous'))
}


function readStore() {
  if (typeof window === 'undefined') return {}

  try {
    const raw = window.localStorage.getItem(storeKey())
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeStore(store) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(storeKey(), JSON.stringify(store))
}

function normalizeDownload(download, resource) {
  if (!download || !resource) return download

  return {
    ...download,
    cachedUrl:
      download.cachedUrl ||
      resource.versionUrls?.[download.version] ||
      resource.downloadUrl ||
      null,
  }
}

export function getDownloadedResources() {
  return Object.values(readStore())
    .map((download) => {
      const resource = getStudentResource(download.resourceId)
      return resource ? { ...normalizeDownload(download, resource), resource } : null
    })
    .filter(Boolean)
    .sort((a, b) => new Date(b.downloadedAt) - new Date(a.downloadedAt))
}

export function getResourceDownload(resourceId) {
  const download = readStore()[resourceId]
  if (!download) return null

  const resource = getStudentResource(resourceId)
  return resource ? { ...normalizeDownload(download, resource), resource } : null
}

export function getStorageUsage() {
  const usedBytes = getDownloadedResources().reduce(
    (total, item) => total + Number(item.sizeBytes || 0),
    0,
  )

  return {
    usedBytes,
    limitBytes: STORAGE_LIMIT_BYTES,
    remainingBytes: Math.max(STORAGE_LIMIT_BYTES - usedBytes, 0),
  }
}

export async function downloadResource(resource) {
  if (!resource || resource.access !== 'downloadable') {
    return { ok: false, reason: 'not-downloadable' }
  }

  if (!resource.downloadUrl) {
    return { ok: false, reason: 'missing-file-url' }
  }

  const store = readStore()
  const existing = store[resource.id]
  const usedWithoutExisting = Object.entries(store).reduce(
    (total, [id, item]) => total + (id === resource.id ? 0 : Number(item.sizeBytes || 0)),
    0,
  )

  if (usedWithoutExisting + Number(resource.sizeBytes || 0) > STORAGE_LIMIT_BYTES) {
    return { ok: false, reason: 'storage-full' }
  }

  const cached = await cacheResourceFile(resource.downloadUrl)
  if (!cached.ok) {
    return { ok: false, reason: cached.reason || 'cache-failed' }
  }

  const previousUrl = existing
    ? normalizeDownload(existing, resource)?.cachedUrl
    : null

  store[resource.id] = {
    resourceId: resource.id,
    version: resource.version || 1,
    cachedUrl: resource.downloadUrl,
    downloadedAt: new Date().toISOString(),
    sizeBytes: Number(resource.sizeBytes || 0),
  }
  try {
    writeStore(store)
  } catch {
    await removeCachedResourceFile(resource.downloadUrl)
    return { ok: false, reason: 'storage-full' }
  }
  verifiedCacheUrls.add(resource.downloadUrl)

  if (previousUrl && previousUrl !== resource.downloadUrl) {
    await removeCachedResourceFile(previousUrl)
  }

  return {
    ok: true,
    download: { ...store[resource.id], resource },
    updated: Boolean(existing),
  }
}

export async function removeResourceDownload(resourceId) {
  const store = readStore()
  const existing = store[resourceId]
  if (!existing) return false

  const resource = getStudentResource(resourceId)
  const cachedUrl = normalizeDownload(existing, resource)?.cachedUrl
  delete store[resourceId]
  try {
    writeStore(store)
  } catch {
    return false
  }
  if (cachedUrl) {
    verifiedCacheUrls.delete(cachedUrl)
    await removeCachedResourceFile(cachedUrl)
  }
  return true
}

export function getDownloadState(resource) {
  const download = getResourceDownload(resource.id)
  if (!download) return { state: 'not-downloaded', download: null }
  if (!download.cachedUrl || !verifiedCacheUrls.has(download.cachedUrl)) {
    return { state: 'checking', download }
  }

  if ((download.version || 1) < (resource.version || 1)) {
    return { state: 'update-available', download }
  }

  return { state: 'downloaded', download }
}

export function getOfflineFileUrl(resource) {
  const download = getResourceDownload(resource.id)
  return download?.cachedUrl && verifiedCacheUrls.has(download.cachedUrl)
    ? download.cachedUrl : null
}

export function formatBytes(bytes) {
  const value = Number(bytes || 0)
  if (value < 1024 * 1024) return Math.max(Math.round(value / 1024), 1) + ' KB'
  return (value / (1024 * 1024)).toFixed(1) + ' MB'
}

export async function verifyOfflineResource(resource) {
  if (!resource || resource.access !== 'downloadable') {
    return { state: 'not-downloadable', download: null }
  }
  const record = getResourceDownload(resource.id)
  if (!record?.cachedUrl) return { state: 'not-downloaded', download: null }
  const exists = await hasCachedResourceFile(record.cachedUrl)
  if (!exists) {
    verifiedCacheUrls.delete(record.cachedUrl)
    return { state: 'unavailable', download: record }
  }
  verifiedCacheUrls.add(record.cachedUrl)
  return getDownloadState(resource)
}

// A fresh blob URL opens bytes already stored in CacheStorage. Callers own
// revocation; no network fetch or private-file permission is granted here.
export async function openVerifiedOfflineFile(resource) {
  const status = await verifyOfflineResource(resource)
  if (!['downloaded', 'update-available'].includes(status.state)) {
    return { ok: false, reason: 'cache-missing' }
  }
  const blob = await readCachedResourceFile(status.download.cachedUrl)
  if (!blob || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return { ok: false, reason: 'cache-missing' }
  }
  return { ok: true, url: URL.createObjectURL(blob) }
}
