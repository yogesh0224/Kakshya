import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileImage,
  FileText,
  Highlighter,
  NotebookTabs,
  Presentation,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { TeachingContextSurface } from '../components/TeachingContextSurface'
import StudentStudyWorkspace from '../components/StudentStudyWorkspace'
import { buildClassStudyNavigation } from '../lib/studentStudyNavigation'
import { getStudentClass, getStudentResource } from '../data/studentExperience'
import {
  downloadResource,
  getDownloadState,
  getOfflineFileUrl,
  removeResourceDownload,
} from '../lib/localDownloads'
import { getAuthSession } from '../lib/localAuth'
import { fetchServerResource } from '../lib/classResourcesApi'
import { hydrateClassMemories } from '../lib/teachingApi'
import { canStudentAccessClass } from '../lib/localMemberships'
import {
  findClassMemory,
  getResourceMemoryVersions,
  subscribeToClassMemories,
} from '../lib/localSessions'

function ResourcePreview({ resource }) {
  return <TeachingContextSurface resource={resource} page={1} />
}

function formatMemoryDate(value) {
  if (!value) return 'Recent class'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Recent class'
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

function memoryLessonLabel(session) {
  const contextTitle = session?.resourceArtifacts?.find(
    (artifact) => artifact?.contextSnapshot?.title,
  )?.contextSnapshot?.title

  return contextTitle || session?.topic || 'Class'
}

function resourceFromMemory(resourceId, memory, classItem) {
  const artifact = memory?.resourceArtifacts?.find((item) => item.resourceId === resourceId)
  if (!artifact || !classItem) return null

  const type =
    artifact.resourceKind === 'slides'
      ? 'slides'
      : artifact.resourceKind === 'image'
        ? 'image'
        : 'pdf'

  return {
    id: resourceId,
    name: artifact.resourceName || 'Class resource',
    type,
    meta: type === 'slides' ? 'Class slides' : type === 'image' ? 'Class image' : 'Class notes',
    access: 'class-memory',
    classId: classItem.id,
    classTitle: classItem.title,
    teacher: memory.teacherName || classItem.teacher,
  }
}

function StudentResourcePage() {
  const { resourceId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const authSession = getAuthSession()
  const requestedSessionId = searchParams.get('session') || ''
  const requestedPage = Number(searchParams.get('page') || 0)
  const requestedBoard = searchParams.get('board') || ''
  const requestedMoment = searchParams.get('moment')

  const cleanResource = getStudentResource(resourceId)
  const serverResourceId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(resourceId || '')
  const foundMemory = requestedSessionId ? findClassMemory(requestedSessionId) : null
  const requestedMemory =
    foundMemory && canStudentAccessClass(authSession?.userId, foundMemory.classId)
      ? foundMemory
      : null
  const requestedClass = requestedMemory ? getStudentClass(requestedMemory.classId) : null
  const memoryResource = resourceFromMemory(resourceId, requestedMemory, requestedClass)
  const resource = cleanResource || memoryResource

  const canUseClassMemory = Boolean(
    resource?.classId && canStudentAccessClass(authSession?.userId, resource.classId),
  )

  const [memoryRevision, setMemoryRevision] = useState(0)
  const memoryVersions = useMemo(
    () =>
      resource?.classId && canUseClassMemory
        ? getResourceMemoryVersions(resource.classId, resourceId)
        : [],
    [resource?.classId, resourceId, canUseClassMemory, memoryRevision],
  )

  const requestedVersion = memoryVersions.find(
    ({ session }) => session.id === requestedSessionId,
  )
  const firstVersion = requestedVersion || memoryVersions[0] || null
  const cleanAllowed = Boolean(
    resource && resource.access !== 'present-only' && resource.access !== 'class-memory',
  )

  const [view, setView] = useState(() => (requestedVersion || !cleanAllowed ? 'class' : 'clean'))
  const [selectedSessionId, setSelectedSessionId] = useState(() => firstVersion?.session.id || '')
  const [selectedPage, setSelectedPage] = useState(
    () => requestedPage || firstVersion?.artifacts?.[0]?.page || 1,
  )
  const [studyTarget, setStudyTarget] = useState(() =>
    requestedBoard ? 'board:' + requestedBoard
      : requestedMoment !== null ? 'moment:' + requestedMoment
        : 'page:' + (requestedPage || firstVersion?.artifacts?.[0]?.page || 1),
  )
  const [cleanPageCount, setCleanPageCount] = useState(1)
  const [online, setOnline] = useState(
    () => (typeof navigator === 'undefined' ? true : navigator.onLine),
  )
  const [downloadState, setDownloadState] = useState(() =>
    resource && resource.access === 'downloadable'
      ? getDownloadState(resource)
      : { state: 'not-downloaded' },
  )
  const [message, setMessage] = useState('')
  const [resourceLookup, setResourceLookup] = useState(() => ({
    resourceId,
    loading: serverResourceId && !cleanResource,
    error: '',
  }))

  const selectedVersion =
    memoryVersions.find(({ session }) => session.id === selectedSessionId) || firstVersion

  const memoryPages = useMemo(
    () => [...(selectedVersion?.artifacts || [])].sort((a, b) => a.page - b.page),
    [selectedVersion],
  )

  const activeArtifact =
    memoryPages.find((artifact) => artifact.page === selectedPage) ||
    memoryPages[0] ||
    null

  useEffect(() => {
    function sync() {
      setOnline(navigator.onLine)
    }

    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  useEffect(() => {
    if (cleanResource || !serverResourceId) {
      setResourceLookup({ resourceId, loading: false, error: '' })
      return undefined
    }

    let active = true
    setResourceLookup({ resourceId, loading: true, error: '' })
    fetchServerResource(resourceId).then((result) => {
      if (!active) return
      setResourceLookup({
        resourceId,
        loading: false,
        error: result.ok ? '' : result.error,
      })
    })

    return () => {
      active = false
    }
  }, [resourceId, serverResourceId, Boolean(cleanResource)])

  useEffect(() => {
    if (!canUseClassMemory || !resource?.classId) return undefined
    const unsubscribe = subscribeToClassMemories(() => setMemoryRevision((value) => value + 1))
    if (resource.serverBacked) hydrateClassMemories(resource.classId)
    return unsubscribe
  }, [canUseClassMemory, resource?.classId, resource?.serverBacked])

  useEffect(() => {
    if (!selectedVersion) return
    if (!memoryPages.some((artifact) => artifact.page === selectedPage)) {
      setSelectedPage(memoryPages[0]?.page || 1)
    }
  }, [selectedVersion?.session.id])

  useEffect(() => {
    if (!requestedVersion) return
    setSelectedSessionId(requestedVersion.session.id)
    setView('class')
    if (requestedPage) setSelectedPage(requestedPage)
    setStudyTarget(
      requestedBoard ? 'board:' + requestedBoard
        : requestedMoment !== null ? 'moment:' + requestedMoment
          : 'page:' + (requestedPage || requestedVersion.artifacts[0]?.page || 1),
    )
  }, [requestedSessionId, requestedPage, requestedBoard, requestedMoment, requestedVersion?.session.id])

  if (!resource) {
    const loading = resourceLookup.resourceId === resourceId && resourceLookup.loading
    return (
      <WorkspaceShell>
        <main className="ui-container-reading ui-page text-center">
          <FileText size={24} strokeWidth={1.7} className="mx-auto text-muted" />
          <h1 className="mt-2 ui-section-title text-ink">
            {loading ? 'Loading resource…' : 'Resource not found'}
          </h1>
          {!loading && resourceLookup.error ? (
            <p className="mx-auto mt-2 max-w-[420px] ui-body-sm text-danger">{resourceLookup.error}</p>
          ) : null}
          {!loading ? (
            <Link to="/student/classes" className="focus-ring mt-3 inline-flex rounded-[7px] ui-label text-brand hover:underline">
              Back to classes
            </Link>
          ) : null}
        </main>
      </WorkspaceShell>
    )
  }

  if (resource.access === 'present-only' && !memoryVersions.length) {
    return (
      <WorkspaceShell>
        <main className="ui-container-reading ui-page">
          <Link
            to={'/student/classes/' + resource.classId}
            className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
          >
            <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>Back to class</span>
          </Link>
          <section className="mt-4 rounded-panel border border-attention/25 bg-attention-soft p-5">
            <Presentation size={24} strokeWidth={1.8} className="text-attention" aria-hidden="true" />
            <h1 className="mt-3 ui-section-title text-ink">Available during live class only</h1>
            <p className="mt-2 ui-body-sm text-[#6E5528]">
              Your teacher presented “{resource.name}” during class but did not share it for later access.
            </p>
          </section>
        </main>
      </WorkspaceShell>
    )
  }

  const cached = downloadState.state === 'downloaded' || downloadState.state === 'update-available'
  const canOpenClean = cleanAllowed && (online || cached)
  const downloadable = resource.access === 'downloadable'
  const cachedFileUrl = downloadable ? getOfflineFileUrl(resource) : ''
  const fileUrl = downloadable ? (online ? resource.downloadUrl : cachedFileUrl) : ''
  const showingMemory = view === 'class' && Boolean(selectedVersion)
  const navigation = showingMemory
    ? buildClassStudyNavigation(selectedVersion.session, resourceId, memoryPages)
    : {
        pages: Array.from({ length: cleanPageCount }, (_, i) => ({
          key: 'page:' + (i + 1), page: i + 1, annotated: false,
        })),
        boards: [],
        moments: [],
      }

  async function download() {
    if (!online) {
      setMessage('Connect to the internet to save this resource offline.')
      return
    }

    const result = await downloadResource(resource)
    if (!result.ok) {
      setMessage(
        result.reason === 'storage-full'
          ? 'Not enough offline storage. Remove another downloaded file and try again.'
          : ['network-error', 'fetch-failed'].includes(result.reason)
            ? 'The file could not be downloaded. Check your connection and try again.'
            : result.reason === 'cache-unavailable'
              ? 'Offline file storage is not available in this browser.'
              : 'This resource is view-only and cannot be downloaded.',
      )
      return
    }

    setDownloadState(getDownloadState(resource))
    setMessage(result.updated ? 'Offline copy updated.' : 'Saved for offline use.')
  }

  async function remove() {
    await removeResourceDownload(resource.id)
    setDownloadState(getDownloadState(resource))
    setMessage('Offline copy removed. The resource is still available online.')
  }

  function useCleanVersion() {
    if (!cleanAllowed) return
    setView('clean')
    setSelectedPage(1)
    setStudyTarget('page:1')
    setSearchParams({}, { replace: true })
  }

  function selectMemory(sessionId) {
    const next = memoryVersions.find(({ session }) => session.id === sessionId)
    if (!next) return
    const page = next.artifacts[0]?.page || 1
    setSelectedSessionId(sessionId)
    setSelectedPage(page)
    setStudyTarget('page:' + page)
    setView('class')
    setSearchParams({
      session: sessionId,
      class: resource.classId,
      page: String(page),
    }, { replace: true })
  }

  function selectStudyTarget(key) {
    if (key.startsWith('page:')) {
      const page = Number(key.slice(5))
      if (!Number.isFinite(page) || page < 1) return
      setSelectedPage(page)
    }
    setStudyTarget(key)
    if (!showingMemory) return

    const params = { session: selectedVersion.session.id, class: resource.classId }
    if (key.startsWith('page:')) params.page = key.slice(5)
    else if (key.startsWith('board:')) params.board = key.slice(6)
    else if (key.startsWith('moment:')) params.moment = key.slice(7)
    else return

    setSearchParams(params, { replace: true })
  }

  return (
    <StudentStudyWorkspace
      resource={resource}
      cleanAllowed={cleanAllowed}
      canOpenClean={canOpenClean}
      downloadable={downloadable}
      fileUrl={fileUrl}
      cached={cached}
      online={online}
      message={message}
      view={view}
      memoryVersions={memoryVersions}
      selectedVersion={selectedVersion}
      memoryPages={memoryPages}
      navigation={navigation}
      studyTarget={studyTarget}
      selectedPage={selectedPage}
      onNavigate={selectStudyTarget}
      onClean={useCleanVersion}
      onSelectMemory={selectMemory}
      onClass={() => {
        if (selectedVersion) selectMemory(selectedVersion.session.id)
      }}
      onDocumentPageCount={(count) => setCleanPageCount((current) => current === count ? current : count)}
      onDownload={download}
      onRemoveDownload={remove}
    />
  )
}

export default StudentResourcePage
