import { requestKakshya } from './authenticateApi'
import { getAuthSession, getAuthRevision } from './localAuth'
import { safeExternalHttpUrl } from './safeExternalHttpUrl'

const previewCache = new Map()

function previewError(payload, fallback) {
  const detail = payload?.detail
  if (Array.isArray(detail)) return detail.join(' ')
  if (typeof detail === 'string' && detail.trim()) return detail
  return fallback
}

export function normalizeResourcePreview(payload) {
  if (!payload?.resource_id && !payload?.source_url) return null

  const pageCount = Math.max(Number(payload.page_count || 1), 1)
  return {
    resourceId: payload.resource_id ? String(payload.resource_id) : '',
    name: payload.name || 'Class resource',
    kind: payload.kind || 'pdf',
    pageCount,
    width: Number(payload.width || 0),
    height: Number(payload.height || 0),
    pages: Array.isArray(payload.pages) ? payload.pages : [],
    slides: Array.isArray(payload.slides) ? payload.slides : [],
    fileUrl: payload.file_url || '',
    sourceUrl: safeExternalHttpUrl(payload.source_url),
    sourceKind: payload.source_kind || payload.kind || '',
    rendered: payload.rendered === true,
  }
}

export async function fetchResourcePreview(resourceId, { refresh = false } = {}) {
  const id = String(resourceId || '')
  if (!id) return { ok: false, error: 'Resource is required.' }

  const session = getAuthSession()
  const expectedAuthRevision = getAuthRevision()
  const cacheKey = String(session?.userId || 'anonymous') + ':' + expectedAuthRevision + ':' + id

  if (!refresh && previewCache.has(cacheKey)) {
    return previewCache.get(cacheKey)
  }

  const request = (async () => {
    try {
      const { response, payload } = await requestKakshya(
        '/api/resources/' + encodeURIComponent(id) + '/preview/', { expectedAuthRevision },
      )
      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          notFound: response.status === 404,
          forbidden: response.status === 403,
          error: previewError(payload, 'Could not load this document preview.'),
        }
      }

      const preview = normalizeResourcePreview(payload)
      return preview && preview.resourceId === id
        ? { ok: true, preview }
        : { ok: false, error: 'Kakshya received an invalid document preview.' }
    } catch (error) {
      if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reopen the material.' }
      return { ok: false, error: 'Could not reach the document preview service.' }
    }
  })()

  previewCache.set(cacheKey, request)
  // Share only concurrent work. A completed manifest is not a durable access grant.
  try {
    return await request
  } finally {
    if (previewCache.get(cacheKey) === request) previewCache.delete(cacheKey)
  }
}

export function clearResourcePreviewCache(resourceId = '') {
  if (!resourceId) {
    previewCache.clear()
    return
  }

  const suffix = ':' + String(resourceId)
  for (const key of previewCache.keys()) {
    if (key.endsWith(suffix)) previewCache.delete(key)
  }
}
