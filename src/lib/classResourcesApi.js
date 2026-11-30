import { requestKakshya } from './authenticateApi'
import { getAuthSession, getAuthRevision } from './localAuth'

const resourceRequest = (path, options = {}) => requestKakshya(path, {
  expectedAuthRevision: getAuthRevision(), ...options,
})
import { safeExternalHttpUrl } from './safeExternalHttpUrl'
import { getClassRole } from './localMemberships'
import { coalesceClassroomRead } from './classroomRequestCoalescer'
import {
  removeServerClassResource,
  replaceServerClassResources,
  upsertServerClassResource,
} from './localClassResources'

function apiError(payload, fallback) {
  if (typeof payload?.detail === 'string' && payload.detail.trim()) return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.join(' ')
  if (payload && typeof payload === 'object') {
    const first = Object.values(payload).flat().find((value) => typeof value === 'string')
    if (first) return first
  }
  return fallback
}

function typeFromKind(kind) {
  if (kind === 'pptx') return 'slides'
  return kind || 'pdf'
}

function kindFromResource(resource) {
  if (resource?.kind) return resource.kind
  if (resource?.type === 'slides') return 'pptx'
  if (resource?.type === 'image') return 'image'
  if (resource?.type === 'link') return 'link'
  return 'pdf'
}

function linkUrl(resource) {
  if (resource?.sourceUrl) return String(resource.sourceUrl)
  if (resource?.source_url) return String(resource.source_url)
  if (resource?.type === 'link' && resource?.detail) return String(resource.detail)
  return ''
}

export function normalizeServerResource(payload) {
  if (!payload?.id) return null

  const type = typeFromKind(payload.kind)
  const visibility = payload.visibility || 'class-visible'
  const sourceUrl = safeExternalHttpUrl(payload.source_url)
  const assetId = payload.asset_id ? String(payload.asset_id) : ''
  const ownerUserId = payload.uploaded_by_id ? String(payload.uploaded_by_id) : ''
  const downloadUrl = payload.download_url || ''
  const sizeBytes = Number(payload.size_bytes || 0)
  const typeLabel =
    type === 'slides'
      ? 'PPTX'
      : type === 'image'
        ? 'Image'
        : type === 'link'
          ? 'Link'
          : 'PDF'

  return {
    id: String(payload.id),
    classId: payload.classroom_id ? String(payload.classroom_id) : '',
    name: payload.name || 'Untitled resource',
    kind: payload.kind || kindFromResource({ type }),
    type,
    typeLabel,
    size:
      type === 'link'
        ? 'External'
        : sizeBytes >= 1024 * 1024
          ? (sizeBytes / (1024 * 1024)).toFixed(1) + ' MB'
          : Math.max(Math.round(sizeBytes / 1024), 1) + ' KB',
    sizeBytes,
    meta:
      type === 'link'
        ? 'Reference link'
        : (sizeBytes >= 1024 * 1024
            ? (sizeBytes / (1024 * 1024)).toFixed(1) + ' MB'
            : Math.max(Math.round(sizeBytes / 1024), 1) + ' KB') + ' · ' + typeLabel,
    subject: 'Class resource',
    lastUsed: 'Not presented yet',
    usedInLive: false,
    visibility,
    visibilityLabel:
      visibility === 'present-only'
        ? 'Present only'
        : visibility === 'teacher-private'
          ? 'Private'
          : 'Shared with students',
    access:
      visibility === 'present-only'
        ? 'present-only'
        : visibility === 'teacher-private'
          ? 'teacher-private'
          : downloadUrl && type !== 'link'
            ? 'downloadable'
            : 'class-visible',
    sourceUrl,
    source_url: sourceUrl,
    assetId,
    asset_id: assetId,
    ownerUserId,
    downloadUrl,
    detail: sourceUrl || '',
    // Never persist underlying bucket keys or local file paths, including
    // those leaked by older API deployments. Only scoped API URLs are usable.
    storageKey: '',
    storage_key: '',
    serverBacked: true,
    createdAt: payload.created_at || '',
  }
}

// Student sharing is separate from teacher ownership. A teacher MUST see only
// resources whose original uploader matches this authenticated account.
export function accountCanUseServerResource(resource, classId, userId = getAuthSession()?.userId) {
  if (!userId || !resource?.ownerUserId) return false
  if (getClassRole(String(userId), String(classId)) === 'student') {
    return resource.visibility === 'class-visible'
  }
  return String(resource.ownerUserId) === String(userId)
}

export function hydrateClassResources(classId) {
  if (!classId) return Promise.resolve({ ok: false, error: 'Class is required.' })
  const requestedBy = String(getAuthSession()?.userId || '')
  const expectedAuthRevision = getAuthRevision()
  return coalesceClassroomRead('class-materials-request', classId, async () => {
  try {
    const { response, payload } = await resourceRequest(
      '/api/classes/' + classId + '/resources/', { expectedAuthRevision },
    )
    // In-flight responses from a previous login must never populate the
    // current teacher's material cache after an account switch.
    if (getAuthRevision() !== expectedAuthRevision || String(getAuthSession()?.userId || '') !== requestedBy) {
      return { ok: false, error: 'Your account changed. Reload class materials.' }
    }
    if (!response.ok || !Array.isArray(payload)) {
      if ([401, 403, 404].includes(response.status)) {
        replaceServerClassResources(classId, [])
      }
      return {
        ok: false,
        status: response.status,
        forbidden: response.status === 403,
        missing: response.status === 404,
        error: apiError(payload, 'Could not load class resources.'),
      }
    }

    const resources = payload.map(normalizeServerResource).filter(Boolean)
    if (resources.some((resource) => !resource.ownerUserId)) {
      replaceServerClassResources(classId, [])
      return { ok: false, error:
        'The backend did not return resource owners. Restart the updated Django server.' }
    }
    if (resources.some((resource) =>
      resource.classId !== String(classId) || !accountCanUseServerResource(resource, classId, requestedBy))) {
      replaceServerClassResources(classId, [])
      return { ok: false, error:
        'The backend returned another account\'s class materials. Check your server deployment.' }
    }
    replaceServerClassResources(classId, resources)
    return { ok: true, resources }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload materials before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
  })
}

export async function fetchServerResource(resourceId) {
  if (!resourceId) return { ok: false, error: 'Resource is required.' }

  try {
    const { response, payload } = await resourceRequest('/api/resources/' + resourceId + '/')
    if (!response.ok) {
      return {
        ok: false,
        notFound: response.status === 404,
        forbidden: response.status === 403,
        error: apiError(payload, 'Could not load this resource.'),
      }
    }

    const resource = normalizeServerResource(payload)
    if (!resource || resource.id !== String(resourceId) || !accountCanUseServerResource(resource, resource.classId)) {
      return { ok: false, error: 'This material does not belong to your account.' }
    }
    if (resource.classId) upsertServerClassResource(resource.classId, resource)
    return { ok: true, resource }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload materials before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
}

export async function createClassResource(classId, resource, visibility = 'class-visible') {
  if (!classId || !resource) {
    return { ok: false, error: 'Class and resource are required.' }
  }

  const kind = kindFromResource(resource)
  const sourceUrl = kind === 'link'
    ? safeExternalHttpUrl(linkUrl(resource))
    : linkUrl(resource)
  const assetId = resource.assetId || resource.asset_id || ''

  if (kind === 'link' && !sourceUrl) {
    return { ok: false, error: 'This link does not have a valid URL.' }
  }

  if (kind !== 'link' && !assetId) {
    return {
      ok: false,
      storageRequired: true,
      error: 'Upload this file to My Library before sharing it with a server-backed class.',
    }
  }

  try {
    const { response, payload } = await resourceRequest(
      '/api/classes/' + classId + '/resources/',
      {
        method: 'POST',
        csrf: true,
        body: {
          name: resource.name || 'Untitled resource',
          kind,
          visibility,
          asset_id: assetId || null,
          source_url: sourceUrl,
        },
      },
    )

    if (!response.ok) {
      return {
        ok: false,
        error: apiError(payload, 'Could not share this resource with the class.'),
      }
    }

    const created = normalizeServerResource(payload)
    if (!created || created.classId !== String(classId) || !accountCanUseServerResource(created, classId)) {
      return { ok: false, error: 'The backend did not confirm your ownership of this material.' }
    }
    upsertServerClassResource(classId, created)
    return { ok: true, resource: created }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload materials before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
}

export async function renameServerClassResource(classId, resourceId, name) {
  const trimmed = typeof name === 'string' ? name.trim() : ''
  if (!trimmed || trimmed.length > 180) {
    return { ok: false, error: 'Use a resource name between 1 and 180 characters.' }
  }
  try {
    const { response, payload } = await resourceRequest(
      '/api/resources/' + encodeURIComponent(resourceId) + '/',
      { method: 'PATCH', csrf: true, body: { name: trimmed } },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not rename this class material.') }
    }
    const resource = normalizeServerResource(payload)
    if (!resource || resource.id !== String(resourceId) || (classId && resource.classId !== String(classId)) || !accountCanUseServerResource(resource, classId || resource.classId)) {
      return { ok: false, error: 'The backend did not confirm ownership of this material.' }
    }
    upsertServerClassResource(classId || resource.classId, resource)
    return { ok: true, resource }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload materials before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not connect to rename this class material.' }
  }
}

export async function updateServerResourceVisibility(classId, resourceId, visibility) {
  try {
    const { response, payload } = await resourceRequest(
      '/api/resources/' + resourceId + '/',
      {
        method: 'PATCH',
        csrf: true,
        body: { visibility },
      },
    )
    if (!response.ok) {
      return {
        ok: false,
        error: apiError(payload, 'Could not update resource visibility.'),
      }
    }

    const resource = normalizeServerResource(payload)
    if (!resource || resource.id !== String(resourceId) || (classId && resource.classId !== String(classId)) || !accountCanUseServerResource(resource, classId || resource.classId)) {
      return { ok: false, error: 'The backend did not confirm ownership of this material.' }
    }
    upsertServerClassResource(classId || resource.classId, resource)
    return { ok: true, resource }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload materials before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
}

export async function deleteServerResource(classId, resourceId) {
  try {
    const { response, payload } = await resourceRequest(
      '/api/resources/' + resourceId + '/',
      {
        method: 'DELETE',
        csrf: true,
      },
    )
    if (!response.ok) {
      return {
        ok: false,
        error: apiError(payload, 'Could not remove this resource.'),
      }
    }

    removeServerClassResource(classId, resourceId)
    return { ok: true }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload materials before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not reach the classroom service.' }
  }
}
