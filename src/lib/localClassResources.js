const STORAGE_KEY = 'kakshya:class-resources:v1'
const EVENT_NAME = 'kakshya:class-resources-changed'

function readStore() {
  if (typeof window === 'undefined') return {}

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeStore(store) {
  if (typeof window === 'undefined') return false

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
    window.dispatchEvent(new Event(EVENT_NAME))
    return true
  } catch {
    return false
  }
}

function defaultVisibility(resource) {
  if (resource?.visibility) return resource.visibility
  if (resource?.access === 'present-only') return 'present-only'
  if (resource?.access === 'teacher-private') return 'teacher-private'
  if (resource?.id === 'normalization-slides') return 'present-only'
  return 'class-visible'
}

function normalizeResource(resource, visibilityOverride = '') {
  if (!resource?.id) return null
  const visibility = visibilityOverride || defaultVisibility(resource)
  const access =
    resource.access ||
    (visibility === 'present-only'
      ? 'present-only'
      : visibility === 'teacher-private'
        ? 'teacher-private'
        : 'class-visible')

  return {
    ...resource,
    type: resource.type || resource.kind || 'pdf',
    meta:
      resource.meta ||
      [resource.size, resource.typeLabel || resource.type || resource.kind]
        .filter(Boolean)
        .join(' · ') ||
      'Class resource',
    visibility,
    visibilityLabel:
      visibility === 'present-only'
        ? 'Present only'
        : visibility === 'teacher-private'
          ? 'Private'
          : 'Shared with class',
    access,
  }
}

export function getClassResources(classId, fallbackResources = []) {
  if (!classId) return []
  const stored = Array.isArray(readStore()[classId]) ? readStore()[classId] : []
  const keyed = new Map()

  fallbackResources
    .map((resource) => normalizeResource(resource))
    .filter(Boolean)
    .forEach((resource) => keyed.set(resource.id, resource))

  stored
    .map((resource) => normalizeResource(resource))
    .filter(Boolean)
    .forEach((resource) => keyed.set(resource.id, resource))

  return [...keyed.values()]
}

export function shareResourceWithClass(classId, resource, visibility = 'class-visible') {
  if (!classId || !resource?.id) return { ok: false, error: 'Class and resource are required.' }

  const store = readStore()
  const current = Array.isArray(store[classId]) ? store[classId] : []
  const shared = normalizeResource(resource, visibility)
  const next = [
    ...current.filter((item) => item.id !== shared.id),
    shared,
  ]

  const persisted = writeStore({ ...store, [classId]: next })
  return persisted ? { ok: true, resource: shared } : { ok: false, error: 'Could not save class resource.' }
}

export function setClassResourceVisibility(classId, resourceId, visibility) {
  if (!classId || !resourceId) return { ok: false, error: 'Class and resource are required.' }
  if (!['class-visible', 'present-only', 'teacher-private'].includes(visibility)) {
    return { ok: false, error: 'Unsupported visibility.' }
  }

  const store = readStore()
  const current = Array.isArray(store[classId]) ? store[classId] : []
  const index = current.findIndex((item) => item.id === resourceId)
  if (index < 0) return { ok: false, error: 'Resource is not attached to this class.' }

  const next = [...current]
  next[index] = normalizeResource(current[index], visibility)
  const persisted = writeStore({ ...store, [classId]: next })
  return persisted ? { ok: true, resource: next[index] } : { ok: false, error: 'Could not save resource visibility.' }
}

export function subscribeToClassResourceChanges(callback) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, callback)
  return () => window.removeEventListener(EVENT_NAME, callback)
}
