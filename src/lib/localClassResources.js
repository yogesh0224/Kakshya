import { getClassRole } from './localMemberships.js'
import { getLibraryResources } from './localLibrary.js'
import { libraryData } from '../data/libraryData.js'

const STORAGE_KEY = 'kakshya:class-resources:v1'
const SERVER_STORAGE_KEY = 'kakshya:server-class-resources:v2'
const AUTH_SESSION_KEY = 'kakshya:auth-session:v2'
const EVENT_NAME = 'kakshya:class-resources-changed'

function readStoreKey(key) {
  if (typeof window === 'undefined') return {}

  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function readStore() {
  return readStoreKey(STORAGE_KEY)
}

function currentAccountId() {
  if (typeof window === 'undefined') return ''
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_KEY)
    const session = raw ? JSON.parse(raw) : null
    return session?.userId ? String(session.userId) : ''
  } catch {
    return ''
  }
}

function readServerStore() {
  const accountId = currentAccountId()
  if (!accountId) return {}
  const accounts = readStoreKey(SERVER_STORAGE_KEY)
  return accounts[accountId] && typeof accounts[accountId] === 'object'
    ? accounts[accountId] : {}
}

function writeStoreKey(key, store) {
  if (typeof window === 'undefined') return false

  try {
    window.localStorage.setItem(key, JSON.stringify(store))
    window.dispatchEvent(new Event(EVENT_NAME))
    return true
  } catch {
    return false
  }
}

function writeStore(store) {
  return writeStoreKey(STORAGE_KEY, store)
}

function writeServerStore(store) {
  const accountId = currentAccountId()
  if (!accountId) return false
  const accounts = readStoreKey(SERVER_STORAGE_KEY)
  return writeStoreKey(SERVER_STORAGE_KEY, { ...accounts, [accountId]: store })
}

function defaultVisibility(resource) {
  if (resource?.visibility) return resource.visibility
  if (resource?.access === 'present-only') return 'present-only'
  if (resource?.access === 'teacher-private') return 'teacher-private'
  return 'class-visible'
}

function normalizeResource(resource, visibilityOverride = '') {
  if (!resource?.id) return null
  const visibility = visibilityOverride || defaultVisibility(resource)
  const access =
    visibility === 'present-only'
      ? 'present-only'
      : visibility === 'teacher-private'
        ? 'teacher-private'
        : 'class-visible'

  return {
    ...resource,
    id: String(resource.id),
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
          : 'Shared with students',
    access,
  }
}

function visibleDemoResource(resource, classId) {
  const userId = currentAccountId()
  const role = userId ? getClassRole(userId, classId) : null
  if (role === 'student') return resource.visibility === 'class-visible'
  if (!userId) return !resource.ownerUserId
  if (resource.ownerUserId) return String(resource.ownerUserId) === userId

  // Previous builds stored attachments under the CLASS alone, with no owner.
  // Recover them only for the current teacher when their own Library proves
  // ownership. Unknown legacy attachments must not be shared implicitly.
  if (getLibraryResources([], userId).some((item) => String(item.id) === resource.id)) {
    return true
  }
  // Static demo materials belong only to the bundled demo teacher account.
  return userId === 'teacher-suresh' && libraryData.resources.some(
    (item) => String(item.id) === resource.id,
  )
}

function visibleServerResource(resource, classId) {
  const userId = currentAccountId()
  if (!userId || !resource.ownerUserId) return false
  if (getClassRole(userId, classId) === 'student') {
    return resource.visibility === 'class-visible'
  }
  return String(resource.ownerUserId) === userId
}

export function getClassResources(classId, fallbackResources = [], serverBacked = false) {
  if (!classId) return []

  const serverStore = readServerStore()
  if (Object.prototype.hasOwnProperty.call(serverStore, classId)) {
    const serverResources = Array.isArray(serverStore[classId]) ? serverStore[classId] : []
    return serverResources.map((resource) => normalizeResource(resource))
      .filter((resource) => resource && visibleServerResource(resource, classId))
  }

  // A Django class must never fall back to legacy demo data or another
  // account's cached lesson while its own server hydration is pending.
  if (serverBacked) return []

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

  return [...keyed.values()].filter((resource) => visibleDemoResource(resource, classId))
}

export function replaceServerClassResources(classId, resources = []) {
  if (!classId) return []
  const normalized = resources.map((resource) => normalizeResource(resource)).filter(Boolean)
  const store = readServerStore()
  writeServerStore({ ...store, [classId]: normalized })
  return normalized
}

export function upsertServerClassResource(classId, resource) {
  if (!classId || !resource?.id) return null
  const store = readServerStore()
  const current = Array.isArray(store[classId]) ? store[classId] : []
  const normalized = normalizeResource(resource)
  writeServerStore({
    ...store,
    [classId]: [
      ...current.filter((item) => String(item.id) !== normalized.id),
      normalized,
    ],
  })
  return normalized
}

export function removeServerClassResource(classId, resourceId) {
  if (!classId || !resourceId) return false
  const store = readServerStore()
  const current = Array.isArray(store[classId]) ? store[classId] : []
  return writeServerStore({
    ...store,
    [classId]: current.filter((item) => String(item.id) !== String(resourceId)),
  })
}

export function findServerClassResource(resourceId) {
  if (!resourceId) return null
  const store = readServerStore()

  for (const [classId, resources] of Object.entries(store)) {
    if (!Array.isArray(resources)) continue
    const match = resources.find((resource) => String(resource.id) === String(resourceId))
    if (match) return normalizeResource({ ...match, classId: match.classId || classId })
  }

  return null
}

export function shareResourceWithClass(classId, resource, visibility = 'class-visible') {
  if (!classId || !resource?.id) return { ok: false, error: 'Class and resource are required.' }

  const store = readStore()
  const current = Array.isArray(store[classId]) ? store[classId] : []
  const accountId = currentAccountId()
  if (resource.ownerUserId && String(resource.ownerUserId) !== accountId) {
    return { ok: false, error: 'You can share only materials from your own Library.' }
  }
  const shared = normalizeResource({
    ...resource,
    ownerUserId: resource.ownerUserId || accountId || '',
  }, visibility)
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

  const serverStore = readServerStore()
  const isServerClass = Object.prototype.hasOwnProperty.call(serverStore, classId)
  const store = isServerClass ? serverStore : readStore()
  const current = Array.isArray(store[classId]) ? store[classId] : []
  const index = current.findIndex((item) => String(item.id) === String(resourceId))
  if (index < 0) return { ok: false, error: 'Resource is not attached to this class.' }
  if (!isServerClass && current[index].ownerUserId &&
      String(current[index].ownerUserId) !== currentAccountId()) {
    return { ok: false, error: 'Only the resource owner may change its visibility.' }
  }

  const next = [...current]
  next[index] = normalizeResource(current[index], visibility)
  const persisted = isServerClass
    ? writeServerStore({ ...store, [classId]: next })
    : writeStore({ ...store, [classId]: next })
  return persisted ? { ok: true, resource: next[index] } : { ok: false, error: 'Could not save resource visibility.' }
}

export function subscribeToClassResourceChanges(callback) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, callback)
  return () => window.removeEventListener(EVENT_NAME, callback)
}
