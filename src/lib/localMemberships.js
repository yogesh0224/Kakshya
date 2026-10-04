import { classesPage } from '../data/classesPage'
import { getCreatedClasses } from './localClasses'

const STORAGE_KEY = 'kakshya:class-memberships:v1'
const REQUESTS_KEY = 'kakshya:class-join-requests:v1'
const EVENT_NAME = 'kakshya:class-memberships-changed'

const seedJoinRequests = [
  {
    id: 'request-sagar-dbms',
    classId: 'dbms-tuition',
    classCode: '7K4B9D',
    studentId: 'student-sagar',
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
    studentName: 'Anita Lama',
    initials: 'AL',
    requestedAt: '2026-10-03T17:26:00.000Z',
    requestedLabel: '34 min ago',
    method: 'Invite link',
  },
]

function normalizeJoinCode(value = '') {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
}

function readMemberships() {
  if (typeof window === 'undefined') return []

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function writeMemberships(items) {
  if (typeof window === 'undefined') return

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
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
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'ST'
}

export function findClassByJoinCode(code) {
  const normalized = normalizeJoinCode(code)
  if (!normalized) return null

  return [...getCreatedClasses(), ...classesPage.classes].find(
    (item) => !item.archived && normalizeJoinCode(item.joinCode) === normalized,
  ) || null
}

export function getMembershipsForClass(classId) {
  return readMemberships().filter((item) => item.classId === classId)
}

const seededStudentClassIds = {
  'student-aarav': ['dbms-tuition', 'bca-college-a', 'web-tech-revision'],
}

export function getJoinedClassIds(studentId) {
  const seeded = studentId ? seededStudentClassIds[studentId] || [] : []
  const memberships = readMemberships()
    .filter((item) => !studentId || item.studentId === studentId)
    .map((item) => item.classId)
    .filter(Boolean)

  return [...new Set([...seeded, ...memberships])]
}

export function canStudentAccessClass(studentId, classId) {
  if (!studentId || !classId) return false
  return getJoinedClassIds(studentId).includes(classId)
}

export function getMembershipForClass(classId) {
  return readMemberships().find((item) => item.classId === classId) || null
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

export function requestClassJoin({ code, studentId, studentName, method = 'Class code' }) {
  const classItem = findClassByJoinCode(code)
  if (!classItem) {
    return { ok: false, error: 'We could not find an active class with that code.' }
  }

  if (!studentId || !String(studentName || '').trim()) {
    return { ok: false, error: 'Sign in with your student account first.' }
  }

  if (canStudentAccessClass(studentId, classItem.id)) {
    return { ok: true, classItem, alreadyEnrolled: true }
  }

  const current = readJoinRequests()
  const existing = current.find(
    (item) => item.classId === classItem.id && item.studentId === studentId,
  )
  if (existing) {
    return { ok: true, classItem, request: existing, alreadyRequested: true }
  }

  const request = {
    id: 'request-' + classItem.id + '-' + studentId,
    classId: classItem.id,
    classCode: normalizeJoinCode(classItem.joinCode),
    studentId,
    studentName: String(studentName).trim(),
    initials: initialsFromName(studentName),
    requestedAt: new Date().toISOString(),
    requestedLabel: 'Just now',
    method,
  }

  writeJoinRequests([request, ...current])
  return { ok: true, classItem, request }
}

export function enrollStudentAccount({ classId, classCode, studentAccount, method = 'Teacher added' }) {
  if (!classId || !studentAccount?.id) {
    return { ok: false, error: 'Student and class are required.' }
  }

  const current = readMemberships()
  const existing = current.find(
    (item) => item.classId === classId && item.studentId === studentAccount.id,
  )

  const membership = {
    id: existing?.id || 'membership-' + classId + '-' + studentAccount.id,
    classId,
    classCode: normalizeJoinCode(classCode),
    studentId: studentAccount.id,
    studentName: studentAccount.name,
    username: studentAccount.username,
    initials: initialsFromName(studentAccount.name),
    joinedAt: existing?.joinedAt || new Date().toISOString(),
    method,
  }

  const next = existing
    ? current.map((item) => (item.id === existing.id ? membership : item))
    : [membership, ...current]

  writeMemberships(next)
  return { ok: true, membership }
}

export function joinClassByCode({ code, studentName, studentId = '', method = 'Class code' }) {
  const classItem = findClassByJoinCode(code)
  if (!classItem) {
    return { ok: false, error: 'We could not find an active class with that code.' }
  }

  const name = studentName.trim()
  if (!name) {
    return { ok: false, error: 'Enter your name to join the class.' }
  }

  const current = readMemberships()
  const existing = current.find(
    (item) =>
      item.classId === classItem.id &&
      (studentId ? item.studentId === studentId : item.studentName.toLowerCase() === name.toLowerCase()),
  )
  const membership = {
    id: existing?.id || 'membership-' + classItem.id + '-' + Date.now(),
    classId: classItem.id,
    classCode: normalizeJoinCode(classItem.joinCode),
    studentId,
    studentName: name,
    initials: initialsFromName(name),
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
