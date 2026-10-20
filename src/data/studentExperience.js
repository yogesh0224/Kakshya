import { classesPage } from './classesPage'
import { libraryData } from './libraryData'
import { getLatestClassAnnouncement } from '../lib/localAnnouncements'
import { getCreatedClasses } from '../lib/localClasses'
import { getJoinedClassIds, getMembershipsForClass } from '../lib/localMemberships'
import { getAccount, getAuthSession } from '../lib/localAuth'
import { getClassResources } from '../lib/localClassResources'

export const studentExperience = {
  student: {
    name: 'Aarav Shrestha',
    initials: 'AS',
  },
  dateLabel: 'Sat, 3 Oct 2026',
  classes: [
    {
      id: 'dbms-tuition',
      title: 'DBMS Tuition',
      subject: 'Database Management Systems',
      teacher: 'Suresh Adhikari',
      teacherInitials: 'SA',
      state: 'live',
      liveTopic: 'Normalization',
      liveStarted: 'Started 12 min ago',
      nextLabel: 'Today · 6:00 PM – 7:00 PM',
      announcement: 'Please review the Normalization slides before class. We will solve more examples and do a short quiz.',
      resources: [
        { id: 'dbms-notes', name: 'DBMS Notes (Units 1–3).pdf', meta: '2.4 MB · PDF', sizeBytes: 2516582, type: 'pdf', access: 'downloadable', version: 2, downloadUrl: '/resources/dbms-notes-v2.pdf', versionUrls: { 1: '/resources/dbms-notes-v1.pdf', 2: '/resources/dbms-notes-v2.pdf' }, updatedAt: '2026-10-03T16:30:00', status: 'Shared by teacher' },
        { id: 'normalization-slides', name: 'Normalization Slides.pptx', meta: '5.1 MB · Slides', sizeBytes: 5347738, type: 'slides', access: 'present-only', version: 1, updatedAt: '2026-10-03T15:40:00', status: 'Visible during live class' },
        { id: 'er-diagram', name: 'ER Diagram (Full).png', meta: '1.2 MB · Image', sizeBytes: 1258291, type: 'image', access: 'class-visible', version: 1, updatedAt: '2026-10-03T14:20:00', status: 'Shared by teacher' },
      ],
      assignment: {
        title: 'Normalization Practice',
        due: 'Due tomorrow · 8:00 PM',
        status: 'Not submitted',
      },
    },
    {
      id: 'bca-college-a',
      title: 'BCA 2nd Sem — College A',
      subject: 'Computer Applications',
      teacher: 'Suresh Adhikari',
      teacherInitials: 'SA',
      state: 'upcoming',
      nextLabel: 'Today · 10:00 AM – 11:00 AM',
      nextTopic: 'ER Model & Normalization',
      announcement: 'Bring your ER model exercise sheet for the next class.',
      resources: [
        { id: 'er-model-notes', name: 'ER Model Notes.pdf', meta: '1.7 MB · PDF', sizeBytes: 1782579, type: 'pdf', access: 'downloadable', version: 1, downloadUrl: '/resources/er-model-notes-v1.pdf', versionUrls: { 1: '/resources/er-model-notes-v1.pdf' }, updatedAt: '2026-10-02T11:15:00', status: 'Shared by teacher' },
      ],
      assignment: {
        title: 'ER Model Exercise',
        due: 'Due Monday · 6:00 PM',
        status: 'In progress',
      },
    },
    {
      id: 'web-tech-revision',
      title: 'Web Tech Revision',
      subject: 'Web Technologies',
      teacher: 'Suresh Adhikari',
      teacherInitials: 'SA',
      state: 'recent',
      nextLabel: 'Next class · Mon, 5 Oct · 2:00 PM',
      nextTopic: 'CSS Layouts',
      announcement: 'HTML Forms revision material is now available.',
      resources: [
        { id: 'html-forms', name: 'HTML Forms & Validation.pdf', meta: '1.8 MB · PDF', sizeBytes: 1887437, type: 'pdf', access: 'downloadable', version: 1, downloadUrl: '/resources/html-forms-validation-v1.pdf', versionUrls: { 1: '/resources/html-forms-validation-v1.pdf' }, updatedAt: '2026-09-28T12:10:00', status: 'Shared by teacher' },
      ],
      assignment: null,
    },
  ],
  recent: [
    { id: 'r1', label: 'New material', title: 'ER Diagram (Full).png', className: 'DBMS Tuition', time: '1 hour ago' },
    { id: 'r2', label: 'Announcement', title: 'HTML Forms revision material is now available.', className: 'Web Tech Revision', time: 'Yesterday' },
  ],
}

function withLatestAnnouncement(item) {
  if (!item) return item
  const localAnnouncement = getLatestClassAnnouncement(item.id)
  return localAnnouncement ? { ...item, announcement: localAnnouncement.text } : item
}

function withClassResources(item) {
  if (!item) return item
  const fixtureShared = libraryData.resources.filter((resource) =>
    resource.classes?.includes(item.title),
  )
  return {
    ...item,
    resources: getClassResources(item.id, [...fixtureShared, ...(item.resources || [])]),
  }
}

function resolveTeacherIdentity(classId, summary) {
  const membership = getMembershipsForClass(classId).find((item) =>
    ['owner', 'teacher'].includes(item.role),
  )
  const account = membership?.userId ? getAccount(membership.userId) : null
  const name = account?.name || membership?.userName || summary?.ownerName || 'Teacher'
  const initials = String(name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'T'
  return { name, initials }
}

function resolveDirectoryClass(classId) {
  const summary = [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId)
  if (!summary) return null

  const teacher = resolveTeacherIdentity(classId, summary)

  return withLatestAnnouncement({
    id: summary.id,
    title: summary.title,
    subject: summary.subject || summary.context || 'Class',
    teacher: teacher.name,
    teacherInitials: teacher.initials,
    state: summary.state === 'live' ? 'live' : 'upcoming',
    liveTopic: summary.liveTopic || summary.nextTopic || 'Live class',
    liveStarted: summary.liveStarted || 'Started recently',
    nextLabel: summary.nextLabel || 'No class scheduled',
    nextTopic: summary.nextTopic || '',
    announcement: null,
    resources: getClassResources(classId, []),
    assignment: null,
    serverBacked: Boolean(summary.serverBacked),
    operationalStatus: summary.operationalStatus || 'active',
    archived: Boolean(summary.archived),
  })
}

export function getCurrentStudentId() {
  const session = getAuthSession()
  return session?.userId || ''
}

export function getStudentClasses() {
  const studentId = getCurrentStudentId()
  if (!studentId) return []

  const enrolledIds = getJoinedClassIds(studentId)
  const allowed = new Set(enrolledIds)
  const base = studentExperience.classes
    .filter((item) => allowed.has(item.id))
    .map(withLatestAnnouncement)
    .map(withClassResources)
  const baseIds = new Set(base.map((item) => item.id))
  const joined = enrolledIds
    .filter((classId) => !baseIds.has(classId))
    .map(resolveDirectoryClass)
    .filter(Boolean)

  return [...base, ...joined]
}

export function getStudentClass(classId) {
  return getStudentClasses().find((item) => item.id === classId) || null
}

export function getStudentResource(resourceId, preferredClassId = '') {
  for (const classItem of getStudentClasses()) {
    if (preferredClassId && String(classItem.id) !== String(preferredClassId)) continue
    const resource = getStudentVisibleResources(classItem.id).find((item) => item.id === resourceId)
    if (resource) return { ...resource, classId: classItem.id, classTitle: classItem.title, teacher: classItem.teacher }
  }

  return null
}

export function getStudentVisibleResources(classId) {
  const classItem = getStudentClass(classId)
  const resources = classItem?.resources || []
  if (classItem?.serverBacked && getAuthSession()?.authSource === 'django') {
    // Never show private/present-only resources cached from another role in a
    // real student's learning interface; Django remains the access authority.
    return resources.filter((resource) => resource.visibility === 'class-visible')
  }
  return resources.filter((resource) =>
    resource.access !== 'present-only' && resource.visibility !== 'teacher-private',
  )
}
