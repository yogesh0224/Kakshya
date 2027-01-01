import { requestKakshya } from './authenticateApi'
import { getAuthRevision } from './localAuth'

// Bind every Library operation to its initiating verified identity.
const libraryRequest = (path, options = {}) => requestKakshya(path, {
  ...options, expectedAuthRevision: getAuthRevision(),
})

function apiError(payload, fallback) {
  if (typeof payload?.detail === 'string' && payload.detail.trim()) return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.join(' ')
  if (payload && typeof payload === 'object') {
    const first = Object.values(payload).flat().find((value) => typeof value === 'string')
    if (first) return first
  }
  return fallback
}

function formatBytes(bytes) {
  const value = Number(bytes || 0)
  if (value < 1024 * 1024) return Math.max(Math.round(value / 1024), 1) + ' KB'
  return (value / (1024 * 1024)).toFixed(1) + ' MB'
}

function typeFromKind(kind) {
  if (kind === 'pptx') return 'slides'
  return kind || 'pdf'
}

export function normalizeLibraryAsset(payload) {
  if (!payload?.id) return null
  const type = typeFromKind(payload.kind)
  const typeLabel = type === 'slides' ? 'PPTX' : type === 'image' ? 'Image' : 'PDF'

  return {
    id: 'asset-' + String(payload.id),
    assetId: String(payload.id),
    serverAsset: true,
    name: payload.original_name || 'Untitled resource',
    type,
    kind: payload.kind,
    typeLabel,
    size: formatBytes(payload.size_bytes),
    sizeBytes: Number(payload.size_bytes || 0),
    subject: 'My Library',
    lastUsed: 'Not used yet',
    usedInLive: false,
    classes: Array.isArray(payload.classes) ? payload.classes : [],
    classIds: Array.isArray(payload.class_ids) ? payload.class_ids.map(String) : [],
    classLinks: Array.isArray(payload.class_links)
      ? payload.class_links.filter((link) => link?.class_id && link?.resource_id)
        .map((link) => ({
          classId: String(link.class_id),
          resourceId: String(link.resource_id),
          className: String(link.class_name || 'Teaching class'),
          visibility: ['teacher-private', 'present-only', 'class-visible'].includes(link.visibility)
            ? link.visibility : '',
        }))
      : [],
    added: payload.created_at || '',
    detail: 'Uploaded file',
    createdAt: payload.created_at || '',
  }
}

export async function fetchLibraryAssets() {
  try {
    const { response, payload } = await libraryRequest('/api/library/assets/')
    if (!response.ok || !Array.isArray(payload)) {
      return {
        ok: false,
        error: apiError(payload, 'Could not load your uploaded resources.'),
      }
    }

    return {
      ok: true,
      assets: payload.map(normalizeLibraryAsset).filter(Boolean),
    }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload the Library before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not reach the resource storage service.' }
  }
}

export async function uploadLibraryAsset(file) {
  if (!file) return { ok: false, error: 'Choose a file to upload.' }

  const body = new FormData()
  body.append('file', file)

  try {
    const { response, payload } = await libraryRequest('/api/library/assets/', {
      method: 'POST',
      csrf: true,
      body,
    })

    if (!response.ok) {
      return {
        ok: false,
        error: apiError(payload, 'Could not upload this resource.'),
      }
    }

    const asset = normalizeLibraryAsset(payload)
    return { ok: Boolean(asset), asset }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload the Library before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not reach the resource storage service.' }
  }
}

export async function deleteLibraryAsset(assetId) {
  if (!assetId) return { ok: false, error: 'Choose an uploaded file.' }
  try {
    const { response, payload } = await libraryRequest(
      '/api/library/assets/' + encodeURIComponent(assetId) + '/',
      { method: 'DELETE', csrf: true },
    )
    if (!response.ok) {
      return {
        ok: false,
        blocked: response.status === 409,
        error: apiError(payload, 'The uploaded file could not be deleted.'),
      }
    }
    return { ok: true }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload the Library before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not reach the Library storage service.' }
  }
}

export function normalizeLibraryStorageUsage(payload) {
  const used = payload?.original_upload_bytes
  const quota = payload?.original_upload_quota_bytes
  const remaining = payload?.original_upload_remaining_bytes
  const count = payload?.asset_count
  if (![used, quota, remaining, count].every(value => Number.isSafeInteger(value) && value >= 0) ||
      quota === 0 || remaining !== Math.max(0, quota - used)) return null
  return { used, quota, remaining, count, ...(payload.limits ? { limits: payload.limits } : {}) }
}

export function libraryQuotaWarning(usage) {
  if (!usage) return ''
  if (usage.used >= usage.quota) return 'Original upload budget reached. Reuse existing files or request more capacity.'
  if (usage.used / usage.quota >= 0.8) return 'Approaching your original upload budget.'
  return ''
}

export async function fetchLibraryStorageUsage() {
  try {
    const { response, payload } = await libraryRequest('/api/library/storage-usage/')
    const usage = response.ok ? normalizeLibraryStorageUsage(payload) : null
    if (!usage) return { ok: false, error: 'Could not verify original upload storage usage.' }
    return { ok: true, usage }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload the Library before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not load storage usage.' }
  }
}
