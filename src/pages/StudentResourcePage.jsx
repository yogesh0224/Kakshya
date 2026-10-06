import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileImage,
  FileText,
  Presentation,
  RefreshCw,
  Sparkles,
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
import {
  findClassMemory,
  getResourceMemoryVersions,
} from '../lib/localSessions'

function ResourcePreview({ resource }) {
  if (resource.type === 'image') {
    return (
      <div className="relative mx-auto h-[300px] w-full max-w-[580px] rounded-[8px] bg-white p-6 shadow-sm">
        <p className="ui-meta font-medium uppercase tracking-[0.08em] text-muted">Entity relationship model</p>
        <h2 className="mt-1 text-[18px] font-semibold text-ink">ER Diagram</h2>
        <div className="absolute left-[12%] top-[35%] w-[28%] rounded-[7px] border border-brand/30 bg-brand-soft p-3 text-center ui-meta font-semibold text-ink">STUDENT</div>
        <div className="absolute right-[12%] top-[35%] w-[28%] rounded-[7px] border border-brand/30 bg-brand-soft p-3 text-center ui-meta font-semibold text-ink">COURSE</div>
        <div className="absolute bottom-[15%] left-1/2 w-[30%] -translate-x-1/2 rounded-[7px] border border-secondary/30 bg-secondary-soft p-3 text-center ui-meta font-semibold text-ink">ENROLLMENT</div>
        <div className="absolute left-[40%] top-[42%] h-px w-[20%] bg-brand/30" />
        <div className="absolute left-1/2 top-[42%] h-[33%] w-px bg-brand/30" />
      </div>
    )
  }

  if (resource.type === 'slides') {
    return (
      <div className="mx-auto aspect-[16/9] w-full max-w-[620px] overflow-hidden rounded-[8px] bg-white shadow-sm">
        <div className="flex h-full">
          <div className="w-2 bg-[#F05B2B]" />
          <div className="p-6">
            <p className="ui-meta font-semibold uppercase tracking-[0.08em] text-[#E0561B]">Teaching slides</p>
            <h2 className="mt-2 text-[20px] font-semibold text-ink">Normalization</h2>
            <p className="mt-2 ui-body-sm text-muted">This slide deck is used by your teacher during class.</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto min-h-[360px] w-full max-w-[620px] rounded-[8px] bg-white px-6 py-7 shadow-sm">
      <p className="ui-meta font-medium uppercase tracking-[0.08em] text-muted">Study material</p>
      <h2 className="mt-2 text-[20px] font-semibold text-ink">Database Notes</h2>
      <p className="mt-3 ui-body-sm text-[#475467]">
        Normalization organizes attributes and relationships so a database avoids unnecessary duplication while preserving meaningful dependencies.
      </p>
      <div className="mt-5 rounded-[8px] border border-brand/20 bg-brand-soft p-3">
        <p className="ui-label text-brand">Offline-ready preview</p>
        <p className="mt-1 ui-meta text-[#42516A]">Downloaded copies stay available on this device without repeated data use.</p>
      </div>
    </div>
  )
}

function formatMemoryDate(value) {
  if (!value) return 'Class version'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Class version'
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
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
  const requestedSessionId = searchParams.get('session') || ''
  const requestedPage = Number(searchParams.get('page') || 0)

  const cleanResource = getStudentResource(resourceId)
  const requestedMemory = requestedSessionId ? findClassMemory(requestedSessionId) : null
  const requestedClass = requestedMemory ? getStudentClass(requestedMemory.classId) : null
  const memoryResource = resourceFromMemory(resourceId, requestedMemory, requestedClass)
  const resource = cleanResource || memoryResource

  const memoryVersions = useMemo(
    () => (resource?.classId ? getResourceMemoryVersions(resource.classId, resourceId) : []),
    [resource?.classId, resourceId],
  )

  const requestedVersion = memoryVersions.find(
    ({ session }) => session.id === requestedSessionId,
  )
  const firstVersion = requestedVersion || memoryVersions[0] || null
  const cleanAllowed = Boolean(resource && resource.access !== 'present-only' && resource.access !== 'class-memory')

  const [view, setView] = useState(() => (requestedVersion || !cleanAllowed ? 'class' : 'clean'))
  const [selectedSessionId, setSelectedSessionId] = useState(() => firstVersion?.session.id || '')
  const [selectedPage, setSelectedPage] = useState(() => requestedPage || firstVersion?.artifacts?.[0]?.page || 1)
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [downloadState, setDownloadState] = useState(() =>
    resource && resource.access === 'downloadable'
      ? getDownloadState(resource)
      : { state: 'not-downloaded' },
  )
  const [message, setMessage] = useState('')

  const selectedVersion = memoryVersions.find(
    ({ session }) => session.id === selectedSessionId,
  ) || firstVersion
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
    return (
      <WorkspaceShell>
        <main className="ui-container-reading ui-page text-center">
          <FileText size={24} strokeWidth={1.7} className="mx-auto text-muted" />
          <h1 className="mt-2 ui-section-title text-ink">Resource not found</h1>
          <Link to="/student/classes" className="focus-ring mt-3 inline-flex rounded-[7px] ui-label text-brand hover:underline">
            Back to classes
          </Link>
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
            className="focus-ring rounded-[7px] ui-label text-muted hover:text-brand"
          >
            ← Back to class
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
  const Icon = resource.type === 'image' ? FileImage : resource.type === 'slides' ? Presentation : FileText
  const cachedFileUrl = downloadable ? getOfflineFileUrl(resource) : ''
  const fileUrl = downloadable ? (online ? resource.downloadUrl : cachedFileUrl) : ''
  const showingMemory = view === 'class' && Boolean(selectedVersion)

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
    setSelectedPage(page)
    if (selectedVersion?.session.id) {
      setSearchParams({
        session: selectedVersion.session.id,
        class: resource.classId,
        page: String(page),
      }, { replace: true })
    }
  }

  const activePageIndex = memoryPages.findIndex((artifact) => artifact.page === activeArtifact?.page)

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <Link
          to={'/student/classes/' + resource.classId + '/resources'}
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          Resources
        </Link>

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
              <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="ui-label text-muted">{resource.classTitle}</p>
              <h1 className="mt-1 break-words text-[22px] font-semibold tracking-[-0.025em] text-ink">{resource.name}</h1>
              <p className="mt-1 ui-meta text-muted">{resource.meta} · Shared by {resource.teacher}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 sm:shrink-0">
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
        </div>

        {memoryVersions.length ? (
          <section className="mt-4 rounded-panel border border-brand/20 bg-brand-soft/25 p-3.5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="inline-flex w-fit rounded-[10px] bg-white/70 p-1" role="group" aria-label="Resource version">
                <button
                  type="button"
                  disabled={!cleanAllowed}
                  onClick={() => {
                    setView('clean')
                    setSearchParams({}, { replace: true })
                  }}
                  aria-pressed={view === 'clean'}
                  className={
                    'focus-ring rounded-[8px] px-3 py-2 ui-label transition-colors disabled:cursor-not-allowed disabled:opacity-45 ' +
                    (view === 'clean' ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink')
                  }
                >
                  Clean
                </button>
                <button
                  type="button"
                  onClick={() => setView('class')}
                  aria-pressed={view === 'class'}
                  className={
                    'focus-ring rounded-[8px] px-3 py-2 ui-label transition-colors ' +
                    (view === 'class' ? 'bg-white text-brand shadow-sm' : 'text-muted hover:text-ink')
                  }
                >
                  Class version
                </button>
              </div>

              {view === 'class' ? (
                <label className="flex min-w-0 items-center gap-2">
                  <span className="ui-meta text-muted">Session</span>
                  <select
                    value={selectedVersion?.session.id || ''}
                    onChange={(event) => selectMemory(event.target.value)}
                    className="ui-control ui-control-sm focus-ring min-w-0 max-w-[240px]"
                  >
                    {memoryVersions.map(({ session }) => (
                      <option key={session.id} value={session.id}>
                        {formatMemoryDate(session.endedAt)} · {session.topic || 'Class'}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            <p className="mt-2 ui-meta text-[#42516A]">
              {view === 'class'
                ? 'Teacher annotations are replayed as a separate session layer. Your clean material is unchanged.'
                : 'This is the original material without classroom annotations.'}
            </p>
          </section>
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

        <section className="mt-4 rounded-panel border border-line bg-[#E8EDF4] p-3 shadow-panel sm:p-5">
          {showingMemory ? (
            <>
              <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles size={15.5} strokeWidth={1.8} className="text-brand" />
                  <p className="ui-label text-ink">
                    {selectedVersion.session.topic || 'Class memory'} · {formatMemoryDate(selectedVersion.session.endedAt)}
                  </p>
                </div>

                {memoryPages.length > 1 ? (
                  <div className="flex items-center gap-1 rounded-control bg-white p-1">
                    <button
                      type="button"
                      disabled={activePageIndex <= 0}
                      onClick={() => selectMemoryPage(memoryPages[activePageIndex - 1]?.page)}
                      className="ui-icon-button focus-ring rounded-[7px] text-[#42516A] hover:bg-subtle disabled:opacity-35"
                      aria-label="Previous taught page"
                    >
                      <ChevronLeft size={15} strokeWidth={1.8} />
                    </button>
                    <span className="min-w-[92px] text-center ui-meta font-semibold text-[#42516A]">
                      {resource.type === 'slides' ? 'Slide ' : 'Page '}
                      {activeArtifact?.page || 1}
                    </span>
                    <button
                      type="button"
                      disabled={activePageIndex < 0 || activePageIndex >= memoryPages.length - 1}
                      onClick={() => selectMemoryPage(memoryPages[activePageIndex + 1]?.page)}
                      className="ui-icon-button focus-ring rounded-[7px] text-[#42516A] hover:bg-subtle disabled:opacity-35"
                      aria-label="Next taught page"
                    >
                      <ChevronRight size={15} strokeWidth={1.8} />
                    </button>
                  </div>
                ) : (
                  <span className="rounded-full bg-white px-2.5 py-1 ui-meta font-semibold text-[#42516A]">
                    {resource.type === 'slides' ? 'Slide ' : resource.type === 'image' ? 'Presented' : 'Page '}
                    {resource.type === 'image' ? '' : activeArtifact?.page || 1}
                  </span>
                )}
              </div>

              {activeArtifact ? (
                <TeachingContextSurface artifact={activeArtifact} />
              ) : (
                <div className="rounded-row border border-dashed border-line bg-white px-4 py-8 text-center">
                  <p className="ui-label text-ink">Class context unavailable</p>
                  <p className="mt-1 ui-meta text-muted">
                    This session was saved before contextual classroom copies were available.
                  </p>
                </div>
              )}
            </>
          ) : cleanAllowed && canOpenClean ? (
            <>
              <ResourcePreview resource={resource} />

              {downloadable && fileUrl ? (
                <div className="mx-auto mt-3 flex max-w-[620px] justify-between gap-3">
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
                    Open file
                  </a>
                </div>
              ) : null}
            </>
          ) : (
            <div className="grid min-h-[300px] place-items-center rounded-[8px] bg-surface px-5 text-center">
              <div>
                <WifiOff size={24} strokeWidth={1.7} className="mx-auto text-muted" />
                <p className="mt-2 ui-label text-ink">
                  {cleanAllowed ? 'Reconnect to open this resource' : 'Clean version is not shared'}
                </p>
                <p className="mt-1 ui-meta text-muted">
                  {cleanAllowed
                    ? 'Save downloadable files offline while you’re connected.'
                    : 'Use the Class version above to revisit what your teacher presented.'}
                </p>
              </div>
            </div>
          )}
        </section>
      </main>
    </WorkspaceShell>
  )
}

export default StudentResourcePage
