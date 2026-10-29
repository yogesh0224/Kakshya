import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, FileText, Presentation } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { Skeleton } from '../components/SkeletonLoaders'
import StudentStudyWorkspace from '../components/StudentStudyWorkspace'
import { buildClassStudyNavigation, resolveClassReplayTarget } from '../lib/studentStudyNavigation'
import { getStudentClass, getStudentResource } from '../data/studentExperience'
import {
  downloadResource,
  getDownloadState,
  openVerifiedOfflineFile,
  verifyOfflineResource,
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
  const requestedClassId = searchParams.get('class') || ''
  const requestedPage = Number(searchParams.get('page') || 0)
  const requestedBoard = searchParams.get('board') || ''
  const requestedMoment = searchParams.get('moment')

  const cleanResource = getStudentResource(resourceId, requestedClassId)
  const serverResourceId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(resourceId || '')
  const foundMemory = requestedSessionId ? findClassMemory(requestedSessionId) : null
  const requestedMemory =
    foundMemory && canStudentAccessClass(authSession?.userId, foundMemory.classId)
      ? foundMemory
      : null
  const requestedClass = requestedMemory ? getStudentClass(requestedMemory.classId) : null
  const memoryResource = resourceFromMemory(resourceId, requestedMemory, requestedClass)
  const resource = cleanResource || memoryResource
  const verifyCleanFile = serverResourceId && !memoryResource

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
  const [offlineFileUrl, setOfflineFileUrl] = useState('')
  const [offlineRevision, setOfflineRevision] = useState(0)
  const [message, setMessage] = useState('')
  const [resourceRetry, setResourceRetry] = useState(0)
  const [resourceLookup, setResourceLookup] = useState(() => ({
    resourceId,
    loading: verifyCleanFile,
    verified: false,
    forbidden: false,
    notFound: false,
    error: '',
  }))

  const selectedVersion =
    memoryVersions.find(({ session }) => session.id === selectedSessionId) || firstVersion

  const memoryPages = useMemo(
    () => [...(selectedVersion?.artifacts || [])].sort((a, b) => a.page - b.page),
    [selectedVersion],
  )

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
    if (!verifyCleanFile) {
      setResourceLookup({ resourceId, loading: false, verified: false, error: '' })
      return undefined
    }

    let active = true
    // A cached result is not proof that an enrolled student still has
    // permission. The Django resource-detail endpoint checks membership and
    // current visibility on every fresh page visit.
    setResourceLookup({ resourceId, loading: true, verified: false, error: '' })
    fetchServerResource(resourceId).then((result) => {
      if (!active) return
      setResourceLookup({
        resourceId,
        loading: false,
        verified: Boolean(result.ok),
        forbidden: Boolean(result.forbidden),
        notFound: Boolean(result.notFound),
        error: result.ok ? '' : result.error || 'Cannot verify access to this resource.',
      })
    })
    return () => { active = false }
  }, [resourceId, verifyCleanFile, resourceRetry])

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
    setStudyTarget(resolveClassReplayTarget(
      buildClassStudyNavigation(requestedVersion.session, resourceId, requestedVersion.artifacts),
      { resourceId, page: requestedPage, boardId: requestedBoard, momentIndex: requestedMoment },
    ))
  }, [requestedSessionId, requestedPage, requestedBoard, requestedMoment, requestedVersion?.session.id, resourceId])

  useEffect(() => {
    if (!resource || resource.access !== 'downloadable') return undefined
    let active = true
    let blobUrl = ''
    setDownloadState({ state: 'checking', download: null })
    setOfflineFileUrl('')
    async function checkCache() {
      const status = await verifyOfflineResource(resource)
      if (!active) return
      setDownloadState(status)
      if (!['downloaded', 'update-available'].includes(status.state)) return
      const opened = await openVerifiedOfflineFile(resource)
      if (!opened.ok) {
        if (active) setDownloadState({ state: 'unavailable', download: status.download })
        return
      }
      blobUrl = opened.url
      if (active) setOfflineFileUrl(blobUrl)
      else URL.revokeObjectURL(blobUrl)
    }
    void checkCache()
    return () => {
      active = false
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [resource?.id, resource?.classId, resource?.downloadUrl, resource?.version, resource?.access, offlineRevision])

  if (!resource || (verifyCleanFile && (resourceLookup.resourceId !== resourceId || !resourceLookup.verified))) {
    const currentLookup = resourceLookup.resourceId === resourceId ? resourceLookup : null
    const loading = verifyCleanFile && (!currentLookup || currentLookup.loading)
    const forbidden = currentLookup?.forbidden
    const missing = currentLookup?.notFound
    return (
      <WorkspaceShell>
        <main className="ui-container-reading ui-page text-center">
          <FileText size={24} strokeWidth={1.7} className={'mx-auto ' + (loading ? 'text-brand animate-pulse' : 'text-muted')} />
          <h1 className="mt-2 ui-section-title text-ink">
            {loading ? 'Verifying resource access…' : forbidden ? 'Resource access denied' : missing ? 'Resource not found' : currentLookup?.error ? 'Could not verify resource' : 'Resource not found'}
          </h1>
          {loading ? (
            <div className="mx-auto mt-5 max-w-sm space-y-2.5">
              <Skeleton className="h-3.5 w-full rounded-[6px]" />
              <Skeleton className="mx-auto h-3 w-4/5 rounded-[5px]" />
            </div>
          ) : null}
          {!loading && currentLookup?.error ? (
            <p role="alert" className="mx-auto mt-2 max-w-[420px] ui-body-sm text-danger">
              {forbidden ? 'You can no longer open this material. Ask your teacher about access.'
                : missing ? 'This material was removed or the link is outdated.'
                  : currentLookup.error}
            </p>
          ) : null}
          {!loading && verifyCleanFile ? (
            <button type="button" onClick={() => setResourceRetry((count) => count + 1)}
              className="ui-control ui-control-md ui-button focus-ring mt-3 border-brand bg-white text-brand">
              Retry verifying resource
            </button>
          ) : null}
          {!loading ? (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link to="/student/classes" className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand hover:bg-subtle">
                Back to classes
              </Link>
              <Link to="/materials" className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand hover:bg-subtle">
                Shared materials
              </Link>
            </div>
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

  const cached = Boolean(offlineFileUrl) &&
    (downloadState.state === 'downloaded' || downloadState.state === 'update-available')
  // An offline file opens from its verified CacheStorage bytes. The in-app
  // document preview may require network services; never fake its readiness.
  const canOpenClean = cleanAllowed && (online || cached)
  const downloadable = resource.access === 'downloadable'
  const fileUrl = downloadable ? (online ? resource.downloadUrl : offlineFileUrl) : ''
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
          : ['network-error', 'fetch-failed', 'invalid-file', 'empty-file'].includes(result.reason)
            ? 'The file could not be downloaded. Check your connection and try again.'
            : result.reason === 'cache-unavailable'
              ? 'Offline file storage is not available in this browser.'
              : 'This resource is view-only and cannot be downloaded.',
      )
      return
    }

    setOfflineRevision((count) => count + 1)
    setMessage(result.updated ? 'Offline file updated. Open the saved copy to check it.' : 'File saved in this browser. Open the saved copy to check it.')
  }

  async function remove() {
    const removed = await removeResourceDownload(resource.id)
    if (!removed) {
      setMessage('Could not remove the offline copy. Check browser storage and retry.')
      return
    }
    setOfflineRevision((count) => count + 1)
    setMessage('Offline copy removed. The resource is still available online when permitted.')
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
    setStudyTarget(resolveClassReplayTarget(
      buildClassStudyNavigation(next.session, resourceId, next.artifacts),
      { resourceId },
    ))
    setView('class')
    const replayKey = resolveClassReplayTarget(
      buildClassStudyNavigation(next.session, resourceId, next.artifacts),
      { resourceId },
    )
    setSearchParams({
      session: sessionId,
      class: resource.classId,
      ...(replayKey.startsWith('moment:') ? { moment: replayKey.slice(7) } : { page: String(page) }),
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
      offlineFileUrl={offlineFileUrl}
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
        if (view !== 'class' && selectedVersion) selectMemory(selectedVersion.session.id)
      }}
      onDocumentPageCount={(count) => setCleanPageCount((current) => current === count ? current : count)}
      onDownload={download}
      onRemoveDownload={remove}
    />
  )
}

export default StudentResourcePage
