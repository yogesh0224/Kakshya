import { requestKakshya } from './authenticateApi'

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
    attachments: Array.isArray(payload.attachments) ? payload.attachments.map((row) => ({
      id: String(row.id), classId: String(row.class_id),
      className: String(row.class_name), visibility: String(row.visibility),
    })) : [],
    added: payload.created_at || '',
    detail: 'Uploaded file',
    createdAt: payload.created_at || '',
  }
}

export async function fetchLibraryAssets() {
  try {
    const { response, payload } = await requestKakshya('/api/library/assets/')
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
  } catch {
    return { ok: false, error: 'Could not reach the resource storage service.' }
  }
}

export async function uploadLibraryAsset(file) {
  if (!file) return { ok: false, error: 'Choose a file to upload.' }

  const body = new FormData()
  body.append('file', file)

  try {
    const { response, payload } = await requestKakshya('/api/library/assets/', {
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
  } catch {
    return { ok: false, error: 'Could not reach the resource storage service.' }
  }
}

export async function deleteLibraryAsset(assetId) {
  if (!assetId) return { ok: false, error: 'Choose a Library file to remove.' }
  try {
    const { response, payload } = await requestKakshya(
      '/api/library/assets/' + encodeURIComponent(assetId) + '/',
      { method: 'DELETE', csrf: true },
    )
    if (!response.ok) return {
      ok: false, error: apiError(payload, 'Could not remove this Library file.'),
    }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Could not reach the resource storage service.' }
  }
}

export async function fetchLibraryStorageUsage() {
  try {
    const { response, payload } = await requestKakshya('/api/library/storage-usage/')
    if (!response.ok || !payload ||
        !Number.isFinite(Number(payload.original_upload_bytes)) ||
        !Number.isFinite(Number(payload.original_upload_quota_bytes))) {
      return { ok: false, error: apiError(payload, 'Could not load storage usage.') }
    }
    return { ok: true, usage: {
      used: Number(payload.original_upload_bytes),
      quota: Number(payload.original_upload_quota_bytes),
      remaining: Number(payload.original_upload_remaining_bytes),
      count: Number(payload.asset_count),
    } }
  } catch {
    return { ok: false, error: 'Could not reach the storage usage service.' }
  }
}
