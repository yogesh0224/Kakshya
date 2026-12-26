import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { confirmAction } from '../lib/feedback'
import '../styles/StudentResourceViewer.css'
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
    () => requestedPage || (view === 'class' && firstVersion?.artifacts?.[0]?.page) || 1,
  )
  const [studyTarget, setStudyTarget] = useState(() =>
    requestedBoard ? 'board:' + requestedBoard
      : requestedMoment !== null ? 'moment:' + requestedMoment
        : 'page:' + (requestedPage || (view === 'class' && firstVersion?.artifacts?.[0]?.page) || 1),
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
  const [fileAction, setFileAction] = useState('')
  const [messageTone, setMessageTone] = useState('info')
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
    if (!selectedVersion || view !== 'class') return
    if (!memoryPages.some((artifact) => artifact.page === selectedPage)) {
      setSelectedPage(memoryPages[0]?.page || 1)
    }
  }, [selectedVersion?.session.id, view])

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
      <WorkspaceShell mode="home" hideClassShortcuts>
        <div className="viewer-state ui-container-reading ui-page">
          <h1 role={loading ? 'status' : undefined} className="ui-section-title text-ink">
            {loading ? 'Checking material access…' : forbidden ? 'Resource access denied'
              : missing || !currentLookup?.error ? 'Material not found' : 'Unable to verify access'}
          </h1>
          {!loading && currentLookup?.error ? (
            <p role="alert" className="mt-2 max-w-[520px] ui-body-sm text-danger">
              {forbidden ? 'You no longer have access to this material.'
                : missing ? 'This material was removed or the link is outdated.'
                  : currentLookup.error}
            </p>
          ) : null}
          {!loading && <div className="mt-4 flex flex-wrap gap-2">
            {verifyCleanFile ? (
              <button type="button" onClick={() => setResourceRetry((count) => count + 1)}
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white">
                Retry verifying resource
              </button>
            ) : null}
            <Link to={requestedClassId ? '/student/classes/' + encodeURIComponent(requestedClassId) + '/resources' : '/student/classes'}
              className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-ink">
              {requestedClassId ? 'Class materials' : 'Back to classes'}
            </Link>
            <Link to="/materials" className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-ink">
              All materials
            </Link>
          </div>}
        </div>
      </WorkspaceShell>
    )
  }

  if (resource.access === 'present-only' && !memoryVersions.length) {
    return (
      <WorkspaceShell mode="home" hideClassShortcuts>
        <div className="viewer-state ui-container-reading ui-page">
          <Link
            to={'/student/classes/' + resource.classId}
            className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
          >
            <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>Back to class</span>
          </Link>
          <h1 className="mt-3 ui-section-title text-ink">Available during live class only</h1>
          <p className="mt-2 text-sm text-muted">{resource.name}</p>
        </div>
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

  async function runFileAction(action) {
    if (fileAction) return
    setFileAction(action)
    setMessage('')
    setMessageTone('error')
    try {
      if (action === 'save') await download()
      else if (await confirmAction('Remove the offline copy of “' + resource.name + '” from this device?')) await remove()
    } catch {
      setMessage('Could not update the offline copy. Try again.')
    } finally {
      setFileAction('')
    }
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

    setMessageTone('success')
    setOfflineRevision((count) => count + 1)
    setMessage(result.updated ? 'Offline file updated.' : 'File saved in this browser.')
  }

  async function remove() {
    const removed = await removeResourceDownload(resource.id)
    if (!removed) {
      setMessage('Could not remove the offline copy. Check browser storage and retry.')
      return
    }
    setMessageTone('success')
    setOfflineRevision((count) => count + 1)
    setMessage('Offline copy removed.')
  }

  function useCleanVersion() {
    if (!cleanAllowed) return
    setView('clean')
    setSelectedPage(1)
    setStudyTarget('page:1')
    setSearchParams({ class: resource.classId }, { replace: true })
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
      onDismissMessage={() => setMessage('')}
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
      messageTone={messageTone}
      fileAction={fileAction}
      onDownload={() => runFileAction('save')}
      onRemoveDownload={() => runFileAction('remove')}
    />
  )
}

export default StudentResourcePage
