import { classesPage } from '../data/classesPage'
import { getCreatedClasses } from './localClasses'
import { getAuthSession } from './localAuth'

const STORAGE_KEY = 'kakshya:class-memberships:v2'
const SERVER_STORAGE_KEY = 'kakshya:server-class-memberships:v1'
const SERVER_REQUESTS_KEY = 'kakshya:server-class-join-requests:v1'
const LEGACY_STORAGE_KEY = 'kakshya:class-memberships:v1'
const REQUESTS_KEY = 'kakshya:class-join-requests:v2'
const LEGACY_REQUESTS_KEY = 'kakshya:class-join-requests:v1'
const EVENT_NAME = 'kakshya:class-memberships-changed'

// The old sample teacher/student memberships and join requests are not
// real enrollments. Never seed them into browser storage.
//
// Real Django rosters and pending join requests are intentionally kept only
// in memory for the current account; a shared smart board must not retain
// students' names or email addresses in persistent browser storage.
let serverMembershipCache = []
let serverJoinRequestCache = []
let serverCacheIdentity = ''

function ensureServerCacheScope() {
  const identity = String(getAuthSession()?.userId || '')
  if (serverCacheIdentity !== identity) {
    serverCacheIdentity = identity
    serverMembershipCache = []
    serverJoinRequestCache = []
  }

  // Remove only superseded, server-derived caches from older Kakshya builds.
  // Do not touch local drafts, offline resources, or user-created demo records.
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(SERVER_STORAGE_KEY)
      window.localStorage.removeItem(SERVER_REQUESTS_KEY)
    } catch {
      // Browsers can block storage; memory-only reads still work.
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('kakshya:auth-changed', (event) => {
    const identity = String(event.detail?.session?.userId || '')
    if (identity !== serverCacheIdentity) {
      serverCacheIdentity = identity
      serverMembershipCache = []
      serverJoinRequestCache = []
    }
  })
}

function isBundledSeedMembership(item) {
  return Boolean(item && (
    (item.method === 'Seed owner' && item.id === 'membership-' + item.classId + '-teacher-suresh') ||
    (item.method === 'Seed enrollment' && item.id === 'membership-' + item.classId + '-student-aarav')
  ))
}

function isBundledSeedRequest(item) {
  return item && (
    item.id === 'request-sagar-dbms' ||
    item.id === 'request-anita-dbms'
  ) && item.requestedAt?.startsWith('2026-10-03T17:')
}

// Remove only known fixture entries previously written by Kakshya.
// Do not wipe teacher drafts, custom memberships, offline data, or browser
// storage wholesale. This is also applied when a user is signed into Django.
function pruneBundledDemoStorage() {
  if (typeof window === 'undefined') return
  // Clear obsolete API-derived rosters even for visitors who are no longer
  // signed in. These two keys contain no user-authored lesson drafts.
  try {
    window.localStorage.removeItem(SERVER_STORAGE_KEY)
    window.localStorage.removeItem(SERVER_REQUESTS_KEY)
  } catch {
    // Browser storage may be unavailable.
  }
  for (const [key, isFixture] of [
    [STORAGE_KEY, isBundledSeedMembership],
    [REQUESTS_KEY, isBundledSeedRequest],
  ]) {
    const stored = readRaw(key)
    if (!stored) continue
    const retained = stored.filter((item) => !isFixture(item))
    if (retained.length === stored.length) continue
    try {
      if (retained.length) window.localStorage.setItem(key, JSON.stringify(retained))
      else window.localStorage.removeItem(key)
    } catch {
      // Privacy cleanup will be retried on the next read if storage is blocked.
    }
  }
}

pruneBundledDemoStorage()

function normalizeJoinCode(value = '') {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
}

function initialsFromName(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'ST'
}

function normalizeMembership(item) {
  if (!item) return null
  const userId = item.userId || item.studentId || ''
  const userName = item.userName || item.studentName || ''
  return {
    ...item,
    userId,
    userName,
    role: item.role || 'student',
    studentId: userId,
    studentName: userName,
    name: userName,
    initials: item.initials || initialsFromName(userName),
  }
}

function readRaw(key) {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

function readMemberships() {
  const stored = readRaw(STORAGE_KEY)
  if (stored) {
    const retained = stored.filter((item) => !isBundledSeedMembership(item))
    if (retained.length !== stored.length && typeof window !== 'undefined') {
      // Preserve every nonfixture entry rather than clearing a whole browser key.
      writeMemberships(retained, false)
    }
    return retained.map(normalizeMembership).filter(Boolean)
  }

  const legacy = readRaw(LEGACY_STORAGE_KEY) || []
  const migrated = legacy.filter((item) => !isBundledSeedMembership(item))
    .map(normalizeMembership).filter(Boolean)
  const createdOwners = getCreatedClasses().filter(
    (item) => !item.serverBacked && item.ownerUserId,
  ).map((item) => ({
    id: 'membership-' + item.id + '-' + item.ownerUserId,
    classId: item.id,
    classCode: normalizeJoinCode(item.joinCode),
    userId: item.ownerUserId,
    userName: '',
    role: 'owner',
    method: 'Class creator',
  }))
  const keyed = new Map()
  ;[...createdOwners, ...migrated].forEach((item) => keyed.set(item.classId + ':' + item.userId, normalizeMembership(item)))
  const initial = [...keyed.values()]
  if (initial.length) writeMemberships(initial, false)
  return initial
}

function readServerMemberships() {
  ensureServerCacheScope()
  return serverMembershipCache
}

function writeServerMemberships(items) {
  ensureServerCacheScope()
  serverMembershipCache = items.map(normalizeMembership).filter(Boolean)
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT_NAME))
}

function readAllMemberships() {
  const session = getAuthSession()
  // Browser-written roles cannot grant Django classroom permissions, even
  // if a user manually adds an owner membership to localStorage.
  if (session?.authSource === 'django') return readServerMemberships()
  return readMemberships()
}

function writeMemberships(items, publish = true) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  if (publish) window.dispatchEvent(new Event(EVENT_NAME))
}

function normalizeRequest(item) {
  if (!item) return null
  const userId = item.userId || item.studentId || ''
  const userName = item.userName || item.studentName || ''
  return {
    ...item,
    userId,
    userName,
    studentId: userId,
    studentName: userName,
    initials: item.initials || initialsFromName(userName),
  }
}

function readJoinRequests() {
  const stored = readRaw(REQUESTS_KEY)
  if (stored) {
    const retained = stored.filter((item) => !isBundledSeedRequest(item))
    if (retained.length !== stored.length && typeof window !== 'undefined') {
      window.localStorage.setItem(REQUESTS_KEY, JSON.stringify(retained))
    }
    return retained.map(normalizeRequest).filter(Boolean)
  }
  const legacy = readRaw(LEGACY_REQUESTS_KEY) || []
  const migrated = legacy.filter((item) => !isBundledSeedRequest(item))
    .map(normalizeRequest).filter(Boolean)
  if (migrated.length && typeof window !== 'undefined') {
    window.localStorage.setItem(REQUESTS_KEY, JSON.stringify(migrated))
  }
  return migrated
}

function readServerJoinRequests() {
  ensureServerCacheScope()
  return serverJoinRequestCache
}

function writeServerJoinRequests(items) {
  ensureServerCacheScope()
  serverJoinRequestCache = items.map(normalizeRequest).filter(Boolean)
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT_NAME))
}

function writeJoinRequests(items) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(REQUESTS_KEY, JSON.stringify(items))
  window.dispatchEvent(new Event(EVENT_NAME))
}

export function findClassByJoinCode(code) {
  const normalized = normalizeJoinCode(code)
  if (!normalized) return null
  return [...getCreatedClasses(), ...classesPage.classes].find(
    (item) => !item.archived && normalizeJoinCode(item.joinCode) === normalized,
  ) || null
}

export function getMembershipsForClass(classId) {
  return readAllMemberships().filter((item) => item.classId === classId)
}

export function getMembershipForUser(classId, userId) {
  return readAllMemberships().find((item) => item.classId === classId && item.userId === userId) || null
}

export function getClassRole(userId, classId) {
  return getMembershipForUser(classId, userId)?.role || null
}

export function canManageClass(userId, classId) {
  return ['owner', 'teacher'].includes(getClassRole(userId, classId))
}

export function canLearnInClass(userId, classId) {
  return getClassRole(userId, classId) === 'student'
}

export function getTeachingClassIds(userId) {
  if (!userId) return []
  return readAllMemberships()
    .filter((item) => item.userId === userId && ['owner', 'teacher'].includes(item.role))
    .map((item) => item.classId)
}

export function getOwnedClassIds(userId) {
  if (!userId) return []
  return readAllMemberships()
    .filter((item) => item.userId === userId && item.role === 'owner')
    .map((item) => item.classId)
}

export function getLearningClassIds(userId) {
  if (!userId) return []
  return readAllMemberships()
    .filter((item) => item.userId === userId && item.role === 'student')
    .map((item) => item.classId)
}

export function getJoinedClassIds(userId) {
  return getLearningClassIds(userId)
}

export function canStudentAccessClass(userId, classId) {
  return canLearnInClass(userId, classId)
}

export function getMembershipForClass(classId) {
  return readAllMemberships().find((item) => item.classId === classId) || null
}

export function upsertClassMembership({
  classId,
  classCode = '',
  userId,
  userName,
  username = '',
  role = 'student',
  method = 'Membership',
}) {
  if (!classId || !userId) return { ok: false, error: 'Class and user are required.' }

  const current = readMemberships()
  const existing = current.find((item) => item.classId === classId && item.userId === userId)
  const membership = normalizeMembership({
    id: existing?.id || 'membership-' + classId + '-' + userId,
    classId,
    classCode: normalizeJoinCode(classCode),
    userId,
    userName,
    username,
    role,
    joinedAt: existing?.joinedAt || new Date().toISOString(),
    method,
  })

  const next = existing
    ? current.map((item) => (item.id === existing.id ? membership : item))
    : [membership, ...current]

  writeMemberships(next)
  return { ok: true, membership }
}

export function setClassMembershipRole({ classId, userId, role }) {
  const allowed = ['owner', 'teacher', 'student']
  if (!allowed.includes(role)) return { ok: false, error: 'Unsupported class role.' }
  const current = readMemberships()
  const existing = current.find((item) => item.classId === classId && item.userId === userId)
  if (!existing) return { ok: false, error: 'Membership not found.' }
  const next = current.map((item) => item.id === existing.id ? { ...item, role } : item)
  writeMemberships(next)
  return { ok: true, membership: next.find((item) => item.id === existing.id) }
}

export function getJoinRequestsForClass(classId) {
  // Browser-created requests are never authoritative for a Django class.
  if (getAuthSession()?.authSource === 'django') {
    return readServerJoinRequests().filter((item) => item.classId === classId)
  }
  return readJoinRequests().filter((item) => item.classId === classId)
}

export function removeJoinRequest(requestId) {
  const current = readJoinRequests()
  const next = current.filter((item) => item.id !== requestId)
  if (next.length === current.length) return false
  writeJoinRequests(next)
  return true
}

export function requestClassJoin({ code, userId, userName, studentId, studentName, method = 'Class code' }) {
  const classItem = findClassByJoinCode(code)
  if (!classItem) return { ok: false, error: 'We could not find an active class with that code.' }

  const resolvedUserId = userId || studentId
  const resolvedUserName = String(userName || studentName || '').trim()
  if (!resolvedUserId || !resolvedUserName) {
    return { ok: false, error: 'Sign in to request class access.' }
  }

  const existingRole = getClassRole(resolvedUserId, classItem.id)
  if (existingRole === 'student') {
    return { ok: true, classItem, alreadyEnrolled: true }
  }
  if (['owner', 'teacher'].includes(existingRole)) {
    return { ok: false, error: 'You already teach this class.' }
  }

  const current = readJoinRequests()
  const existing = current.find((item) => item.classId === classItem.id && item.userId === resolvedUserId)
  if (existing) return { ok: true, classItem, request: existing, alreadyRequested: true }

  const request = normalizeRequest({
    id: 'request-' + classItem.id + '-' + resolvedUserId,
    classId: classItem.id,
    classCode: normalizeJoinCode(classItem.joinCode),
    userId: resolvedUserId,
    userName: resolvedUserName,
    requestedAt: new Date().toISOString(),
    requestedLabel: 'Just now',
    method,
  })

  writeJoinRequests([request, ...current])
  return { ok: true, classItem, request }
}

export function enrollStudentAccount({ classId, classCode, studentAccount, method = 'Added to class' }) {
  if (!classId || !studentAccount?.id) return { ok: false, error: 'User and class are required.' }
  return upsertClassMembership({
    classId,
    classCode,
    userId: studentAccount.id,
    userName: studentAccount.name,
    username: studentAccount.username,
    role: 'student',
    method,
  })
}

export function joinClassByCode({ code, studentName, studentId = '', userName, userId = '', method = 'Class code' }) {
  const classItem = findClassByJoinCode(code)
  if (!classItem) return { ok: false, error: 'We could not find an active class with that code.' }

  const name = String(userName || studentName || '').trim()
  const id = userId || studentId
  if (!name) return { ok: false, error: 'Enter your name to join the class.' }

  const result = upsertClassMembership({
    classId: classItem.id,
    classCode: classItem.joinCode,
    userId: id || 'guest-' + Date.now(),
    userName: name,
    role: 'student',
    method,
  })

  return result.ok ? { ok: true, classItem, membership: result.membership } : result
}

export function removeMembership(membershipId) {
  const current = readMemberships()
  const next = current.filter((item) => item.id !== membershipId)
  if (next.length === current.length) return false
  writeMemberships(next)
  return true
}

export function replaceServerMembershipsForUser({ userId, userName = '', classrooms = [] }) {
  if (!userId) return

  const current = readServerMemberships().filter((item) => item.userId !== userId)
  const next = classrooms
    .filter((item) => item?.id && item?.membership_role)
    .map((item) => normalizeMembership({
      id: 'server-current-' + item.id + '-' + userId,
      classId: String(item.id),
      classCode: normalizeJoinCode(item.class_code),
      userId,
      userName,
      role: item.membership_role === 'teacher' && item.is_creator ? 'owner' : item.membership_role,
      method: 'Kakshya account',
      joinedAt: item.created_at || '',
      source: 'server',
    }))

  writeServerMemberships([...next, ...current])
}

export function replaceServerClassMemberships(classId, items = []) {
  if (!classId) return
  const existing = readServerMemberships()
  const current = existing.filter((item) => item.classId !== classId)
  const ownUserId = String(getAuthSession()?.userId || '')
  // The roster endpoint can return only students. Preserve the current
  // account's *already server-confirmed* class role from /api/classes/.
  // An explicit roster role for this account always takes precedence.
  const confirmedSelf = existing.filter((item) => (
    item.classId === classId && item.userId === ownUserId && item.source === 'server'
  ))
  const mapped = items.map((item) => normalizeMembership({
    id: String(item.id),
    classId,
    userId: String(item.user_id || ''),
    userName: item.name || '',
    role: item.role || 'student',
    method: 'Kakshya account',
    joinedAt: item.joined_at || '',
    status: item.status || 'active',
    source: 'server',
    email: item.email || '',
  })).filter((item) => item.userId)

  const listedIds = new Set(mapped.map((item) => item.userId))
  writeServerMemberships([
    ...mapped,
    ...confirmedSelf.filter((item) => !listedIds.has(item.userId)),
    ...current,
  ])
}

export function upsertServerMembership({ classId, membership, currentUserId = '', isCreator = false }) {
  if (!classId || !membership) return
  const userId = String(membership.user_id || membership.userId || currentUserId || '')
  if (!userId) return

  const normalized = normalizeMembership({
    id: String(membership.id || ('server-current-' + classId + '-' + userId)),
    classId,
    userId,
    userName: membership.name || membership.userName || '',
    role:
      membership.role === 'teacher' && isCreator
        ? 'owner'
        : membership.role || 'student',
    method: 'Kakshya account',
    joinedAt: membership.joined_at || membership.joinedAt || '',
    status: membership.status || 'active',
    source: 'server',
    email: membership.email || '',
  })

  const current = readServerMemberships().filter(
    (item) => !(item.classId === classId && item.userId === userId),
  )
  writeServerMemberships([normalized, ...current])
}

export function removeServerMembership(classId, membershipId) {
  const current = readServerMemberships()
  const next = current.filter(
    (item) => !(item.classId === classId && item.id === String(membershipId)),
  )
  writeServerMemberships(next)
}

export function replaceServerJoinRequestsForClass(classId, items = []) {
  if (!classId) return
  const current = readServerJoinRequests().filter((item) => item.classId !== classId)
  const mapped = items.map((item) => normalizeRequest({
    id: String(item.id),
    classId,
    userId: String(item.user_id || ''),
    userName: item.name || '',
    method: item.method || 'Class code',
    requestedAt: item.requested_at || '',
    requestedLabel: 'Waiting for approval',
    source: 'server',
    email: item.email || '',
  })).filter((item) => item.userId)

  writeServerJoinRequests([...mapped, ...current])
}

export function removeServerJoinRequest(classId, requestId) {
  const current = readServerJoinRequests()
  writeServerJoinRequests(
    current.filter((item) => !(item.classId === classId && item.id === String(requestId))),
  )
}

export function subscribeToMembershipChanges(callback) {
  if (typeof window === 'undefined') return () => {}
  const onStorage = (event) => {
    if ([STORAGE_KEY, REQUESTS_KEY, SERVER_STORAGE_KEY, SERVER_REQUESTS_KEY].includes(event.key)) callback()
  }
  window.addEventListener(EVENT_NAME, callback)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT_NAME, callback)
    window.removeEventListener('storage', onStorage)
  }
}

export { normalizeJoinCode }
