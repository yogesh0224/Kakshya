import { classOverviewData } from '../data/classOverview'
import { classesPage } from '../data/classesPage'
import { getCreatedClasses } from './localClasses'

export function resolveClassWorkspace(classId) {
  const detailed = classOverviewData[classId]
  if (detailed) return detailed

  const summary = [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId)

  if (!summary) return classOverviewData['dbms-tuition']

  return {
    id: summary.id,
    name: summary.title,
    subject: summary.subject || 'Not specified',
    institution: summary.context || 'Not specified',
    students: summary.students || 0,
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
    resources: [],
    studentsPreview: [],
    recentActivity: [],
  }
}
