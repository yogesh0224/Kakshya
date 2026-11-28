import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import StudentStudyWorkspace from './StudentStudyWorkspace'
import { buildClassStudyNavigation } from '../lib/studentStudyNavigation'
import { readStudyProgress, resumeMomentIndex, saveStudyProgress } from '../lib/studentStudyProgress'

// The saved session is already loaded and access-checked by ClassMemoryPage.
// Reuse the student reader so the lesson never jumps back into a tall dashboard.
export default function StudentClassMemoryView({
  classItem, classId, memory, trace, lessonTitle,
  backTo = null, backLabel = 'Class notebook', previewLoader = undefined,
  rememberPosition = true, teacherTools = null, readerContext = '',
}) {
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

  const requestedMoment = searchParams.get('moment')
  const hasValidDeepLink = requestedMoment !== null && /^\d+$/.test(requestedMoment)
    && Number(requestedMoment) < navigation.moments.length
  const storedIndex = rememberPosition ? resumeMomentIndex(
    readStudyProgress(classId), memory.id, navigation.moments.length,
  ) : 0
  // Explicit links always win; otherwise resume the student's last visited
  // teaching moment on this device.
  const startingIndex = hasValidDeepLink ? Number(requestedMoment) : storedIndex
  // Old moment-only links and teacher bookmarks mean the final saved visit.
  // New links can additionally identify a captured checkpoint.
  const replayRequest = hasValidDeepLink ? searchParams.get('checkpoint') ?? 'final' : null
  const [localStudyTarget, setStudyTarget] = useState('moment:' + startingIndex)
  // Resolve the visit and checkpoint from the same URL in the same render.
  const studyTarget = hasValidDeepLink ? 'moment:' + Number(requestedMoment) : localStudyTarget
  useEffect(() => {
    if (hasValidDeepLink) setStudyTarget('moment:' + Number(requestedMoment))
    else if (!rememberPosition) setStudyTarget('moment:0')
  }, [hasValidDeepLink, requestedMoment, rememberPosition])
  useEffect(() => {
    if (!studyTarget.startsWith('moment:')) return
    if (rememberPosition) {
      saveStudyProgress(classId, memory.id, Number(studyTarget.slice(7)), navigation.moments.length)
    }
  }, [classId, memory.id, studyTarget, navigation.moments.length, rememberPosition])
  const [selectedPage, setSelectedPage] = useState(
    () => Number(firstResource?.page || memoryPages[0]?.page || 1),
  )

  function navigate(key, checkpoint = 'start') {
    if (!navigation.moments.some((item) => item.key === key)
        && !navigation.pages.some((item) => item.key === key)) return
    setStudyTarget(key)
    if (key.startsWith('page:')) setSelectedPage(Number(key.slice(5)))
    setSearchParams(key.startsWith('moment:')
      ? { moment: key.slice(7), checkpoint: String(checkpoint) }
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
      teacherTools={teacherTools}
      readerContext={readerContext}
      backTo={backTo || '/student/classes/' + classId + '/notebook'}
      backLabel={backLabel}
      previewLoader={previewLoader}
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
      replayRequest={replayRequest}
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
