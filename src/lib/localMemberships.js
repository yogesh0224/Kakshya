import { classesPage } from '../data/classesPage'
import { getCreatedClasses } from './localClasses'
import { getAccountById } from './localAuth'

const STORAGE_KEY = 'kakshya:class-memberships:v1'
const REQUESTS_KEY = 'kakshya:class-join-requests:v1'
const EVENT_NAME = 'kakshya:class-memberships-changed'

const seedJoinRequests = [
  {
    id: 'request-sagar-dbms',
    classId: 'dbms-tuition',
    classCode: '7K4B9D',
    studentId: 'student-sagar',
    userId: 'student-sagar',
    studentName: 'Sagar Bista',
    initials: 'SB',
    requestedAt: '2026-10-03T17:48:00.000Z',
    requestedLabel: '12 min ago',
    method: 'Class code',
  },
  {
    id: 'request-anita-dbms',
    classId: 'dbms-tuition',
    classCode: '7K4B9D',
    studentId: 'student-anita',
    userId: 'student-anita',
    studentName: 'Anita Lama',
    initials: 'AL',
    requestedAt: '2026-10-03T17:26:00.000Z',
    requestedLabel: '34 min ago',
    method: 'Invite link',
  },
]

const seededTeachingClassIds = {
  'teacher-suresh': classesPage.classes.map((item) => item.id),
}

const seededLearningClassIds = {
  'student-aarav': ['dbms-tuition', 'bca-college-a', 'web-tech-revision'],
}

function normalizeJoinCode(value = '') {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
}

function normalizeRole(role) {
  return ['owner', 'teacher', 'student'].includes(role) ? role : 'student'
}

function normalizeMembership(item) {
  if (!item || typeof item !== 'object') return null
  const userId = item.userId || item.studentId || ''
  return {
    ...item,
    userId,
    studentId: item.studentId || (normalizeRole(item.role) === 'student' ? userId : ''),
    role: normalizeRole(item.role),
  }
}

function readMemberships() {
  if (typeof window === 'undefined') return []

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const value = JSON.parse(raw)
    return Array.isArray(value)
      ? value.map(normalizeMembership).filter(Boolean)
      : []
  } catch {
    return []
  }
}

function writeMemberships(items) {
  if (typeof window === 'undefined') return

  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(items.map(normalizeMembership).filter(Boolean)),
  )
  window.dispatchEvent(new Event(EVENT_NAME))
}

function readJoinRequests() {
  if (typeof window === 'undefined') return seedJoinRequests

  try {
    const raw = window.localStorage.getItem(REQUESTS_KEY)
    if (!raw) return seedJoinRequests
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value : seedJoinRequests
  } catch {
    return seedJoinRequests
  }
}

function writeJoinRequests(items) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(REQUESTS_KEY, JSON.stringify(items))
  window.dispatchEvent(new Event(EVENT_NAME))
}

function initialsFromName(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'U'
}

function getClassDirectory() {
  return [...getCreatedClasses(), ...classesPage.classes]
}

export function findClassByJoinCode(code) {
  const normalized = normalizeJoinCode(code)
  if (!normalized) return null

  return getClassDirectory().find(
    (item) => !item.archived && normalizeJoinCode(item.joinCode) === normalized,
  ) || null
}

export function getClassRole(userId, classId) {
  if (!userId || !classId) return null

  const explicit = readMemberships().find(
    (item) => item.classId === classId && item.userId === userId,
  )
  if (explicit) return explicit.role

  const createdClass = getCreatedClasses().find((item) => item.id === classId)
  if (createdClass?.ownerUserId === userId) return 'owner'
  if (
    createdClass &&
    !createdClass.ownerUserId &&
    getAccountById(userId)?.legacyRole === 'teacher'
  ) return 'owner'

  if ((seededTeachingClassIds[userId] || []).includes(classId)) return 'owner'
  if ((seededLearningClassIds[userId] || []).includes(classId)) return 'student'

  return null
}

export function getClassRolesForUser(userId) {
  if (!userId) return []

  return getClassDirectory()
    .map((item) => ({
      classId: item.id,
      role: getClassRole(userId, item.id),
    }))
    .filter((item) => Boolean(item.role))
}

export function getTeachingClassIds(userId) {
  if (!userId) return []

  const seeded = seededTeachingClassIds[userId] || []
  const explicit = readMemberships()
    .filter((item) => item.userId === userId && ['owner', 'teacher'].includes(item.role))
    .map((item) => item.classId)
  const account = getAccountById(userId)
  const owned = getCreatedClasses()
    .filter((item) =>
      item.ownerUserId === userId ||
      (!item.ownerUserId && account?.legacyRole === 'teacher'),
    )
    .map((item) => item.id)

  return [...new Set([...seeded, ...explicit, ...owned])]
}

export function getLearningClassIds(userId) {
  if (!userId) return []

  const seeded = seededLearningClassIds[userId] || []
  const explicit = readMemberships()
    .filter((item) => item.userId === userId && item.role === 'student')
    .map((item) => item.classId)

  return [...new Set([...seeded, ...explicit])]
}

export function canTeachClass(userId, classId) {
  return ['owner', 'teacher'].includes(getClassRole(userId, classId))
}

export function canLearnInClass(userId, classId) {
  return getClassRole(userId, classId) === 'student'
}

export function canAccessClass(userId, classId) {
  return Boolean(getClassRole(userId, classId))
}

export function getAllClassMemberships(classId) {
  return readMemberships().filter((item) => item.classId === classId)
}

// Existing roster screens expect only learners from this function.
export function getMembershipsForClass(classId) {
  return getAllClassMemberships(classId).filter((item) => item.role === 'student')
}

export function getJoinedClassIds(userId) {
  return getLearningClassIds(userId)
}

export function canStudentAccessClass(userId, classId) {
  return canLearnInClass(userId, classId)
}

export function getMembershipForClass(classId, userId = '') {
  return readMemberships().find(
    (item) => item.classId === classId && (!userId || item.userId === userId),
  ) || null
}

export function assignClassRole({
  classId,
  classCode = '',
  userId,
  userName,
  username = '',
  role,
  method = 'Assigned',
}) {
  const normalizedRole = normalizeRole(role)
  if (!classId || !userId) {
    return { ok: false, error: 'Class and account are required.' }
  }

  const current = readMemberships()
  const existing = current.find(
    (item) => item.classId === classId && item.userId === userId,
  )

  const membership = {
    id: existing?.id || 'membership-' + classId + '-' + userId,
    classId,
    classCode: normalizeJoinCode(classCode),
    userId,
    studentId: normalizedRole === 'student' ? userId : '',
    studentName: String(userName || existing?.studentName || '').trim(),
    username: username || existing?.username || '',
    initials: initialsFromName(userName || existing?.studentName || ''),
    role: normalizedRole,
    joinedAt: existing?.joinedAt || new Date().toISOString(),
    method,
  }

  const next = existing
    ? current.map((item) => (item.id === existing.id ? membership : item))
    : [membership, ...current]

  writeMemberships(next)
  return { ok: true, membership }
}

export function getJoinRequestsForClass(classId) {
  return readJoinRequests().filter((item) => item.classId === classId)
}

export function removeJoinRequest(requestId) {
  const current = readJoinRequests()
  const next = current.filter((item) => item.id !== requestId)
  if (next.length === current.length) return false
  writeJoinRequests(next)
  return true
}

export function requestClassJoin({
  code,
  studentId,
  userId,
  studentName,
  userName,
  method = 'Class code',
}) {
  const classItem = findClassByJoinCode(code)
  if (!classItem) {
    return { ok: false, error: 'We could not find an active class with that code.' }
  }

  const resolvedUserId = userId || studentId
  const resolvedName = String(userName || studentName || '').trim()

  if (!resolvedUserId || !resolvedName) {
    return { ok: false, error: 'Sign in with your Kakshya account first.' }
  }

  const currentRole = getClassRole(resolvedUserId, classItem.id)
  if (currentRole === 'student') {
    return { ok: true, classItem, alreadyEnrolled: true }
  }
  if (['owner', 'teacher'].includes(currentRole)) {
    return { ok: false, error: 'You already teach this class.' }
  }

  const current = readJoinRequests()
  const existing = current.find(
    (item) => item.classId === classItem.id && (item.userId || item.studentId) === resolvedUserId,
  )
  if (existing) {
    return { ok: true, classItem, request: existing, alreadyRequested: true }
  }

  const request = {
    id: 'request-' + classItem.id + '-' + resolvedUserId,
    classId: classItem.id,
    classCode: normalizeJoinCode(classItem.joinCode),
    userId: resolvedUserId,
    studentId: resolvedUserId,
    studentName: resolvedName,
    initials: initialsFromName(resolvedName),
    requestedAt: new Date().toISOString(),
    requestedLabel: 'Just now',
    method,
  }

  writeJoinRequests([request, ...current])
  return { ok: true, classItem, request }
}

export function enrollStudentAccount({ classId, classCode, studentAccount, method = 'Class owner added' }) {
  if (!classId || !studentAccount?.id) {
    return { ok: false, error: 'Account and class are required.' }
  }

  return assignClassRole({
    classId,
    classCode,
    userId: studentAccount.id,
    userName: studentAccount.name,
    username: studentAccount.username,
    role: 'student',
    method,
  })
}

export function joinClassByCode({
  code,
  studentName,
  userName,
  studentId = '',
  userId = '',
  method = 'Class code',
}) {
  const classItem = findClassByJoinCode(code)
  if (!classItem) {
    return { ok: false, error: 'We could not find an active class with that code.' }
  }

  const resolvedName = String(userName || studentName || '').trim()
  const resolvedUserId = userId || studentId
  if (!resolvedName) {
    return { ok: false, error: 'Enter your name to join the class.' }
  }

  const role = resolvedUserId ? getClassRole(resolvedUserId, classItem.id) : null
  if (role === 'student') {
    return { ok: true, classItem, membership: getMembershipForClass(classItem.id, resolvedUserId) }
  }
  if (['owner', 'teacher'].includes(role)) {
    return { ok: false, error: 'You already teach this class.' }
  }

  if (resolvedUserId) {
    const assigned = assignClassRole({
      classId: classItem.id,
      classCode: classItem.joinCode,
      userId: resolvedUserId,
      userName: resolvedName,
      role: 'student',
      method,
    })
    return { ...assigned, classItem }
  }

  // Guest-style local demo membership. Production should bind this to a backend guest identity.
  const current = readMemberships()
  const existing = current.find(
    (item) =>
      item.classId === classItem.id &&
      item.role === 'student' &&
      item.studentName.toLowerCase() === resolvedName.toLowerCase(),
  )
  const membership = {
    id: existing?.id || 'membership-' + classItem.id + '-' + Date.now(),
    classId: classItem.id,
    classCode: normalizeJoinCode(classItem.joinCode),
    userId: '',
    studentId: '',
    studentName: resolvedName,
    initials: initialsFromName(resolvedName),
    role: 'student',
    joinedAt: existing?.joinedAt || new Date().toISOString(),
    method,
  }

  const next = existing
    ? current.map((item) => (item.id === existing.id ? membership : item))
    : [membership, ...current]

  writeMemberships(next)
  return { ok: true, classItem, membership }
}

export function removeMembership(membershipId) {
  const current = readMemberships()
  const next = current.filter((item) => item.id !== membershipId)
  if (next.length === current.length) return false

  writeMemberships(next)
  return true
}

export function subscribeToMembershipChanges(callback) {
  if (typeof window === 'undefined') return () => {}

  const onStorage = (event) => {
    if (event.key === STORAGE_KEY) callback()
  }

  window.addEventListener(EVENT_NAME, callback)
  window.addEventListener('storage', onStorage)

  return () => {
    window.removeEventListener(EVENT_NAME, callback)
    window.removeEventListener('storage', onStorage)
  }
}

export { normalizeJoinCode }
