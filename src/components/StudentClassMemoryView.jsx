import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import StudentStudyWorkspace from './StudentStudyWorkspace'
import { buildClassStudyNavigation } from '../lib/studentStudyNavigation'

// The saved session is already loaded and access-checked by ClassMemoryPage.
// Reuse the student reader so the lesson never jumps back into a tall dashboard.
export default function StudentClassMemoryView({ classItem, classId, memory, trace, lessonTitle }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const firstResource = trace.find((moment) => moment.kind === 'resource') || null
  const resourceId = firstResource?.resourceId || 'class-memory-' + memory.id
  const resourceKind = firstResource?.resourceKind || 'pdf'
  const resourceType = resourceKind === 'slides' ? 'slides'
    : resourceKind === 'image' ? 'image' : 'pdf'

  // Keep a single material index for the optional Slides/Pages tab.
  // The Class flow always includes ALL authorized resource and board moments.
  const memoryPages = useMemo(() => {
    const pages = new Map()
    for (const artifact of memory.resourceArtifacts || []) {
      if (String(artifact.resourceId) === String(resourceId)) {
        pages.set(Number(artifact.page || 1), artifact)
      }
    }
    return [...pages.values()].sort((a, b) => Number(a.page || 1) - Number(b.page || 1))
  }, [memory, resourceId])

  const navigation = useMemo(
    () => buildClassStudyNavigation(memory, resourceId, memoryPages),
    [memory, resourceId, memoryPages],
  )

  const requestedMoment = Number(searchParams.get('moment') || 0)
  const startingIndex = Number.isInteger(requestedMoment) && requestedMoment >= 0
    && requestedMoment < navigation.moments.length ? requestedMoment : 0
  const [studyTarget, setStudyTarget] = useState('moment:' + startingIndex)
  const [selectedPage, setSelectedPage] = useState(
    () => Number(firstResource?.page || memoryPages[0]?.page || 1),
  )

  function navigate(key) {
    if (!navigation.moments.some((item) => item.key === key)
        && !navigation.pages.some((item) => item.key === key)) return
    setStudyTarget(key)
    if (key.startsWith('page:')) setSelectedPage(Number(key.slice(5)))
    setSearchParams(key.startsWith('moment:')
      ? { moment: key.slice(7) }
      : { page: key.slice(5) }, { replace: true })
  }

  const resource = {
    id: resourceId,
    name: lessonTitle,
    type: resourceType,
    classId,
    classTitle: classItem.title || classItem.name || 'Class',
    teacher: memory.teacherName || classItem.teacher || 'Teacher',
    access: 'class-memory',
  }
  const version = { session: memory, artifacts: memoryPages }

  return (
    <StudentStudyWorkspace
      fullMemoryMode
      backTo={'/student/classes/' + classId + '/notebook'}
      backLabel="Class notebook"
      resource={resource}
      cleanAllowed={false}
      canOpenClean={false}
      downloadable={false}
      fileUrl=""
      cached={false}
      online
      message=""
      view="class"
      memoryVersions={[version]}
      selectedVersion={version}
      memoryPages={memoryPages}
      navigation={navigation}
      studyTarget={studyTarget}
      selectedPage={selectedPage}
      onNavigate={navigate}
      onClean={() => undefined}
      onSelectMemory={() => undefined}
      onClass={() => undefined}
      onDocumentPageCount={() => undefined}
      onDownload={() => undefined}
      onRemoveDownload={() => undefined}
    />
  )
}
