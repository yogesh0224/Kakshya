import { getStudentResource } from '../data/studentExperience'

const STORAGE_KEY = 'kakshya:student-downloads:v1'
const STORAGE_LIMIT_BYTES = 8 * 1024 * 1024

const seedDownloads = {
  'dbms-notes': {
    resourceId: 'dbms-notes',
    version: 1,
    downloadedAt: '2026-10-02T18:20:00',
    sizeBytes: 2516582,
  },
  'html-forms': {
    resourceId: 'html-forms',
    version: 1,
    downloadedAt: '2026-09-29T17:45:00',
    sizeBytes: 1887437,
  },
}

function readStore() {
  if (typeof window === 'undefined') return seedDownloads

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return seedDownloads
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : seedDownloads
  } catch {
    return seedDownloads
  }
}

function writeStore(store) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
}

export function getDownloadedResources() {
  return Object.values(readStore())
    .map((download) => {
      const resource = getStudentResource(download.resourceId)
      return resource ? { ...download, resource } : null
    })
    .filter(Boolean)
    .sort((a, b) => new Date(b.downloadedAt) - new Date(a.downloadedAt))
}

export function getResourceDownload(resourceId) {
  const download = readStore()[resourceId]
  if (!download) return null

  const resource = getStudentResource(resourceId)
  return resource ? { ...download, resource } : null
}

export function getStorageUsage() {
  const usedBytes = Object.values(readStore()).reduce(
    (total, item) => total + Number(item.sizeBytes || 0),
    0,
  )

  return {
    usedBytes,
    limitBytes: STORAGE_LIMIT_BYTES,
    remainingBytes: Math.max(STORAGE_LIMIT_BYTES - usedBytes, 0),
  }
}

export function downloadResource(resource) {
  if (!resource || resource.access !== 'downloadable') {
    return { ok: false, reason: 'not-downloadable' }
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

  store[resource.id] = {
    resourceId: resource.id,
    version: resource.version || 1,
    downloadedAt: new Date().toISOString(),
    sizeBytes: Number(resource.sizeBytes || 0),
  }
  writeStore(store)

  return {
    ok: true,
    download: { ...store[resource.id], resource },
    updated: Boolean(existing),
  }
}

export function removeResourceDownload(resourceId) {
  const store = readStore()
  if (!store[resourceId]) return false
  delete store[resourceId]
  writeStore(store)
  return true
}

export function getDownloadState(resource) {
  const download = getResourceDownload(resource.id)
  if (!download) return { state: 'not-downloaded', download: null }

  if ((download.version || 1) < (resource.version || 1)) {
    return { state: 'update-available', download }
  }

  return { state: 'downloaded', download }
}

export function formatBytes(bytes) {
  const value = Number(bytes || 0)
  if (value < 1024 * 1024) return Math.max(Math.round(value / 1024), 1) + ' KB'
  return (value / (1024 * 1024)).toFixed(1) + ' MB'
}
