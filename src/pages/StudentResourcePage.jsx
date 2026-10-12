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

  const memoryVersions = useMemo(
    () =>
      resource?.classId && canUseClassMemory
        ? getResourceMemoryVersions(resource.classId, resourceId)
        : [],
    [resource?.classId, resourceId, canUseClassMemory],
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
    if (!resource?.serverBacked || !resource?.classId) return
    hydrateClassMemories(resource.classId)
  }, [resource?.serverBacked, resource?.classId])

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
  }, [requestedSessionId, requestedPage])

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
  const externalLink = resource.type === 'link' ? (resource.sourceUrl || resource.detail || '') : ''
  const downloadable = resource.access === 'downloadable'
  const Icon = resource.type === 'image' ? FileImage : resource.type === 'slides' ? Presentation : FileText
  const cachedFileUrl = downloadable ? getOfflineFileUrl(resource) : ''
  const fileUrl = downloadable ? (online ? resource.downloadUrl : cachedFileUrl) : ''
  const showingMemory = view === 'class' && Boolean(selectedVersion)
  const activePageIndex = memoryPages.findIndex((artifact) => artifact.page === activeArtifact?.page)
  const marks = activeArtifact?.strokes?.length || 0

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
    setSearchParams({}, { replace: true })
  }

  function selectMemory(sessionId) {
    const next = memoryVersions.find(({ session }) => session.id === sessionId)
    if (!next) return

    const page = next.artifacts[0]?.page || 1
    setSelectedSessionId(sessionId)
    setSelectedPage(page)
    setView('class')
    setSearchParams({
      session: sessionId,
      class: resource.classId,
      page: String(page),
    }, { replace: true })
  }

  function selectMemoryPage(page) {
    if (!page) return
    setSelectedPage(page)
    if (selectedVersion?.session.id) {
      setSearchParams({
        session: selectedVersion.session.id,
        class: resource.classId,
        page: String(page),
      }, { replace: true })
    }
  }

  return (
    <WorkspaceShell
      mode={showingMemory ? 'study' : 'default'}
      label={showingMemory ? 'Class version' : 'Workspace'}
    >
      <main className="app-page-enter ui-container-wide ui-page">
        <div className="flex flex-wrap items-center gap-2 ui-label">
          <Link
            to={'/student/classes/' + resource.classId}
            className="focus-ring rounded-[6px] text-muted hover:text-brand"
          >
            {resource.classTitle}
          </Link>
          <span className="text-[#C2C8D0]">/</span>
          <Link
            to={'/student/classes/' + resource.classId + '/resources'}
            className="focus-ring rounded-[6px] text-muted hover:text-brand"
          >
            Resources
          </Link>
          <span className="text-[#C2C8D0]">/</span>
          <span className="max-w-[360px] truncate text-[#42516A]">{resource.name}</span>
        </div>

        <div className="mt-4 flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
              <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="ui-label text-muted">{showingMemory ? 'From class' : 'Shared material'}</p>
              <h1 className="mt-1 break-words text-[24px] font-semibold tracking-[-0.03em] text-ink">
                {resource.name}
              </h1>
              <p className="mt-1 ui-meta text-muted">
                {resource.meta} · {resource.teacher}
              </p>
            </div>
          </div>

          {view === 'clean' ? (
            <div className="flex flex-wrap gap-2 lg:shrink-0">
              {downloadable && downloadState.state === 'not-downloaded' ? (
                <button
                  type="button"
                  onClick={download}
                  className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
                >
                  <Download size={15} strokeWidth={1.8} />
                  Save offline
                </button>
              ) : null}

              {downloadable && downloadState.state === 'update-available' ? (
                <button
                  type="button"
                  onClick={download}
                  className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
                >
                  <RefreshCw size={14} strokeWidth={1.8} />
                  Update offline
                </button>
              ) : null}

              {downloadable && downloadState.state === 'downloaded' ? (
                <span className="ui-control ui-control-md ui-button border-success/20 bg-success-soft text-success-strong">
                  <CheckCircle2 size={14} strokeWidth={1.8} />
                  Offline ready
                </span>
              ) : null}

              {downloadable && cached ? (
                <button
                  type="button"
                  onClick={remove}
                  aria-label="Remove offline copy"
                  className="ui-icon-button focus-ring rounded-control border border-line bg-white text-muted hover:bg-subtle hover:text-danger"
                >
                  <Trash2 size={15} strokeWidth={1.8} />
                </button>
              ) : null}
            </div>
) : null}
        </div>

        {memoryVersions.length ? (
          <div className="mt-3 flex flex-col gap-2.5 border-y border-line py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="inline-flex w-fit rounded-[8px] bg-[#EEF2F6] p-1" role="group" aria-label="Resource version">
              <button
                type="button"
                disabled={!cleanAllowed}
                onClick={useCleanVersion}
                aria-pressed={view === 'clean'}
                className={
                  'focus-ring rounded-[6px] px-3 py-1.5 ui-label transition-colors disabled:cursor-not-allowed disabled:opacity-45 ' +
                  (view === 'clean'
                    ? 'bg-white text-ink shadow-sm'
                    : 'text-muted hover:text-ink')
                }
              >
                Clean
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('class')
                  if (selectedVersion) selectMemory(selectedVersion.session.id)
                }}
                aria-pressed={view === 'class'}
                className={
                  'focus-ring rounded-[6px] px-3 py-1.5 ui-label transition-colors ' +
                  (view === 'class'
                    ? 'bg-white text-brand shadow-sm'
                    : 'text-muted hover:text-ink')
                }
              >
                Class version
              </button>
            </div>

            {view === 'class' && selectedVersion ? (
              <select
                aria-label="Class day"
                value={selectedVersion.session.id}
                onChange={(event) => selectMemory(event.target.value)}
                className="ui-control ui-control-sm focus-ring min-w-0 sm:max-w-[300px]"
              >
                {memoryVersions.map(({ session }) => (
                  <option key={session.id} value={session.id}>
                    {formatMemoryDate(session.endedAt)} · {memoryLessonLabel(session)}
                  </option>
                ))}
              </select>
            ) : (
              <p className="ui-meta text-muted">Original material without classroom writing.</p>
            )}
          </div>
        ) : null}

        {!online && view === 'clean' ? (
          <div role="status" className="mt-4 flex items-start gap-2.5 rounded-row border border-attention/25 bg-attention-soft p-3">
            <WifiOff size={15} strokeWidth={1.8} className="mt-0.5 shrink-0 text-attention" />
            <p className="ui-meta text-[#6E5528]">
              {cached ? 'Offline copy available. You can keep studying without data.' : 'Reconnect to open this resource.'}
            </p>
          </div>
        ) : null}

        {message ? (
          <div role="status" className="mt-3 rounded-control border border-brand/20 bg-brand-soft px-3 py-2.5 ui-meta text-brand">
            {message}
          </div>
        ) : null}

        {showingMemory ? (
          <section className="mt-4 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
            <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 ui-meta font-semibold text-brand">
                    <Highlighter size={12.5} strokeWidth={1.9} />
                    From class
                  </span>
                  <span className="ui-meta text-muted">
                    {formatMemoryDate(selectedVersion.session.endedAt)}
                  </span>
                </div>
                <p className="mt-1.5 text-[15px] font-semibold text-ink">
                  {memoryLessonLabel(selectedVersion.session)}
                </p>
              </div>

              <Link
                to={'/student/classes/' + resource.classId + '/memory/' + selectedVersion.session.id}
                className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-[6px] ui-label font-semibold text-brand hover:underline"
              >
                See boards and full lesson
                <ArrowRight size={14} strokeWidth={1.8} />
              </Link>
            </div>

            {memoryPages.length > 1 ? (
              <div className="border-b border-line bg-[#FBFCFE] px-3 py-2.5 sm:px-4">
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                  <span className="hidden shrink-0 pr-1 ui-meta font-semibold text-muted sm:inline">
                    Used in class
                  </span>
                  {memoryPages.map((artifact, index) => {
                    const active = artifact.page === activeArtifact?.page
                    return (
                      <button
                        key={artifact.resourceId + ':' + artifact.page}
                        type="button"
                        onClick={() => selectMemoryPage(artifact.page)}
                        aria-pressed={active}
                        className={
                          'focus-ring flex min-w-fit items-center gap-2 rounded-full border px-2.5 py-1.5 transition-colors ' +
                          (active
                            ? 'border-brand/20 bg-brand-soft text-brand'
                            : 'border-line bg-white text-[#526077] hover:border-brand/20 hover:text-brand')
                        }
                      >
                        <span className={
                          'grid h-5 w-5 place-items-center rounded-full ui-meta font-bold ' +
                          (active ? 'bg-brand text-white' : 'bg-[#F2F4F7] text-muted')
                        }>
                          {index + 1}
                        </span>
                        <span className="ui-label font-semibold">
                          {resource.type === 'slides'
                            ? 'Slide ' + artifact.page
                            : resource.type === 'image'
                              ? 'Image'
                              : 'Page ' + artifact.page}
                        </span>
                        <span className="ui-meta text-muted">
                          {(artifact.strokes?.length || 0) ? 'Annotated' : 'Shown'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : null}

            <div className="bg-[#EEF2F6] p-3 sm:p-5 lg:p-7">
              {activeArtifact ? (
                <TeachingContextSurface artifact={activeArtifact} />
              ) : (
                <div className="rounded-row border border-dashed border-line bg-white px-4 py-9 text-center">
                  <p className="ui-label text-ink">Class context unavailable</p>
                  <p className="mt-1 ui-meta text-muted">
                    This session was saved before contextual classroom copies were available.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 border-t border-line bg-[#FBFCFE] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                <p className="ui-meta leading-5 text-[#526077]">
                  {marks
                    ? 'Teacher writing is preserved on the same content used during this class.'
                    : 'This page was part of the explanation even though no writing was added.'}
                </p>
              </div>

              {memoryPages.length > 1 ? (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activePageIndex <= 0}
                    onClick={() => selectMemoryPage(memoryPages[activePageIndex - 1]?.page)}
                    className="ui-icon-button focus-ring rounded-[8px] border border-line bg-white text-[#42516A] hover:bg-subtle disabled:opacity-35"
                    aria-label="Previous taught page"
                  >
                    <ChevronLeft size={15} strokeWidth={1.8} />
                  </button>
                  <span className="min-w-[104px] text-center ui-meta font-semibold text-[#42516A]">
                    {resource.type === 'slides'
                      ? 'Slide ' + (activeArtifact?.page || 1)
                      : resource.type === 'image'
                        ? 'Presented'
                        : 'Page ' + (activeArtifact?.page || 1)}
                  </span>
                  <button
                    type="button"
                    disabled={activePageIndex < 0 || activePageIndex >= memoryPages.length - 1}
                    onClick={() => selectMemoryPage(memoryPages[activePageIndex + 1]?.page)}
                    className="ui-icon-button focus-ring rounded-[8px] border border-line bg-white text-[#42516A] hover:bg-subtle disabled:opacity-35"
                    aria-label="Next taught page"
                  >
                    <ChevronRight size={15} strokeWidth={1.8} />
                  </button>
                </div>
              ) : null}
            </div>
          </section>
        ) : (
          <section className="mt-4 rounded-panel border border-line bg-[#EEF2F6] p-3 shadow-panel sm:p-5 lg:p-7">
            {cleanAllowed && canOpenClean ? (
              <>
                {externalLink ? (
                  <div className="mx-auto grid min-h-[260px] max-w-[700px] place-items-center rounded-row border border-line bg-white px-5 text-center">
                    <div>
                      <ExternalLink size={24} strokeWidth={1.7} className="mx-auto text-brand" aria-hidden="true" />
                      <h2 className="mt-3 ui-panel-title text-ink">Open shared link</h2>
                      <p className="mt-1.5 ui-body-sm text-muted">
                        This resource opens on the external site shared by your teacher.
                      </p>
                      <a
                        href={externalLink}
                        target="_blank"
                        rel="noreferrer"
                        className="ui-control ui-control-md ui-button focus-ring mt-4 border-brand bg-brand text-white hover:bg-brand-strong"
                      >
                        <ExternalLink size={14.5} strokeWidth={1.8} aria-hidden="true" />
                        Open resource
                      </a>
                    </div>
                  </div>
                ) : (
                  <ResourcePreview resource={resource} />
                )}

                {downloadable && fileUrl ? (
                  <div className="mx-auto mt-4 flex max-w-[700px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="ui-meta text-muted">
                      {cached ? 'Available offline on this device.' : 'Available while connected.'}
                    </p>
                    <a
                      href={fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="ui-control ui-control-sm ui-button focus-ring bg-white text-brand hover:bg-subtle"
                    >
                      <ExternalLink size={13.5} strokeWidth={1.8} aria-hidden="true" />
                      Open original file
                    </a>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="grid min-h-[300px] place-items-center rounded-[8px] bg-surface px-5 text-center">
                <div>
                  <WifiOff size={24} strokeWidth={1.7} className="mx-auto text-muted" />
                  <p className="mt-2 ui-label text-ink">
                    {cleanAllowed ? 'Reconnect to open this resource' : 'Original not shared'}
                  </p>
                  <p className="mt-1 ui-meta text-muted">
                    {cleanAllowed
                      ? 'Save downloadable files offline while you’re connected.'
                      : 'Use the Class version to revisit the material as your teacher presented it.'}
                  </p>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </WorkspaceShell>
  )
}

export default StudentResourcePage
