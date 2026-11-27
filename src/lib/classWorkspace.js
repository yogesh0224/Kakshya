import { classOverviewData } from '../data/classOverview'
import { classesPage } from '../data/classesPage'
import { libraryData } from '../data/libraryData'
import { getCreatedClasses } from './localClasses'
import { getLatestClassSession } from './localSessions'
import { getClassResources } from './localClassResources'

function withSessionMemory(item) {
  const latest = getLatestClassSession(item.id)
  if (!latest) return item

  const resourceName = latest.lastResourceName || 'Last teaching stage'
  const isSlides = /\.pptx?$|slides?/i.test(resourceName)
  const positionLabel = latest.lastPosition
    ? (isSlides ? 'slide ' : 'page ') + latest.lastPosition
    : ''

  const latestActivity = {
    id: 'session-memory-' + latest.id,
    type: 'class',
    title: 'Class conducted',
    detail: resourceName + (positionLabel ? ' — ' + positionLabel : ''),
    date: 'Latest session',
  }

  return {
    ...item,
    nextClass: item.nextClass
      ? {
          ...item.nextClass,
          lastTaught: resourceName,
          lastPosition: positionLabel,
        }
      : item.nextClass,
    recentActivity: [
      latestActivity,
      ...(item.recentActivity || []).filter((activity) => activity.id !== latestActivity.id),
    ],
  }
}

export function resolveClassWorkspace(classId) {
  const detailed = classOverviewData[classId]
  if (detailed) {
    return withSessionMemory({
      ...detailed,
      resources: getClassResources(classId, detailed.resources || []),
    })
  }

  const summary = [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId)

  // A stale or unknown class ID must never show an unrelated demo classroom.
  // Route guards handle unavailable/forbidden/missing states before rendering.
  if (!summary) return null

  return withSessionMemory({
    id: summary.id,
    name: summary.title,
    subject: summary.subject || 'Not specified',
    institution: summary.institution || summary.context || 'Not specified',
    organizationId: summary.serverBacked && summary.organizationId
      ? String(summary.organizationId) : '',
    organizationName: summary.organizationName || '',
    ownershipScope: summary.serverBacked && summary.organizationId ? 'institution' : 'personal',
    students: summary.students || 0,
    operationalStatus: summary.operationalStatus || 'active',
    archived: Boolean(summary.archived),
    classCode: summary.joinCode || '—',
    nextClass: summary.nextLabel
      ? {
          label: 'Next class',
          time: summary.nextLabel,
          lastTaught: summary.nextTopic || 'No teaching history yet',
          lastPosition: '',
        }
      : null,
    announcement: null,
    resources: getClassResources(
      summary.id,
      summary.serverBacked ? [] : libraryData.resources.filter((resource) => resource.classes?.includes(summary.title)),
      Boolean(summary.serverBacked),
    ),
    studentsPreview: [],
    recentActivity: [],
    serverBacked: Boolean(summary.serverBacked),
  })
}
