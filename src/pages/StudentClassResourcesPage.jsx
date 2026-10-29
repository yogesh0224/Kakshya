import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FileImage,
  FileText,
  Presentation,
  Search,
  WifiOff,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import {
  getStudentClass,
  getStudentVisibleResources,
} from '../data/studentExperience'
import { verifyOfflineResource } from '../lib/localDownloads'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'

function iconFor(resource) {
  if (resource.type === 'slides') return Presentation
  if (resource.type === 'image') return FileImage
  return FileText
}

function StudentClassResourcesPage() {
  const { classId } = useParams()
  const [resourceRevision, setResourceRevision] = useState(0)
  const [resourceError, setResourceError] = useState('')
  const [loading, setLoading] = useState(false)
  const [verifiedClassId, setVerifiedClassId] = useState('')
  const [accessRevoked, setAccessRevoked] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [offlineStates, setOfflineStates] = useState({})
  const item = getStudentClass(classId)
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [query, setQuery] = useState('')
  const resources = useMemo(
    () => getStudentVisibleResources(classId),
    [classId, resourceRevision],
  )

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassResourceChanges(() => {
      setResourceRevision((current) => current + 1)
    })

    let checking = false
    if (item?.serverBacked) {
      setLoading(true)
      setVerifiedClassId('')
      setAccessRevoked(false)
      setResourceError('')
    }
    async function refreshResources() {
      if (!item?.serverBacked || document.hidden || checking) return
      checking = true
      setLoading(true)
      try {
        const result = await hydrateClassResources(classId)
        if (!active) return
        setLoading(false)
        setResourceError(result.ok ? '' : result.error || 'Could not verify shared resources.')
        setAccessRevoked(Boolean(result.forbidden || result.missing))
        // Stale previously visible resources are not clickable when permission
        // checking fails. A 403 must never expose previous cached downloads.
        setVerifiedClassId(result.ok ? classId : '')
      } finally { checking = false }
    }
    void refreshResources()
    const timer = window.setInterval(refreshResources, 45000)
    document.addEventListener('visibilitychange', refreshResources)

    return () => {
      active = false
      unsubscribe()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshResources)
    }
  }, [classId, item?.serverBacked, retryCount])

  useEffect(() => {
    let active = true
    Promise.all(resources.map(async (resource) => ({
      id: resource.id,
      state: (await verifyOfflineResource(resource)).state,
    }))).then((statuses) => {
      if (active) setOfflineStates(Object.fromEntries(statuses.map((entry) => [entry.id, entry.state])))
    })
    return () => { active = false }
  }, [resources])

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

  const verified = !item?.serverBacked || (verifiedClassId === classId && !loading && !resourceError)
  const verifiedResources = verified ? resources : []
  const filtered = verifiedResources.filter((resource) => {
    const term = query.trim().toLowerCase()
    return !term || [resource.name, resource.meta, resource.type]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(term))
  })

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={'/student/classes/' + item.id}
            className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
          >
            <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>{item.title}</span>
          </Link>
          <span className="text-muted">·</span>
          <Link
            to="/materials"
            className="focus-ring rounded-[7px] ui-label text-muted hover:text-brand"
          >
            All materials
          </Link>
        </div>

        <div className="mt-4">
          <p className="ui-label text-muted">Learning</p>
          <h1 className="mt-1 ui-page-title text-ink">Resources</h1>
          <p className="mt-1 ui-body text-muted">
            Only materials shared with this class appear here. Teacher-private and present-only files are not offered for download.
          </p>
        </div>

        {item?.serverBacked && loading ? (
          <p role="status" className="mt-4 ui-body-sm text-muted">Checking your current access to class materials…</p>
        ) : null}
        {resourceError ? (
          <div role="alert" className="mt-4 rounded-row border border-danger/20 bg-danger-soft px-3 py-2.5 ui-body-sm text-danger">
            <p>{accessRevoked
              ? 'Your class materials are no longer accessible. Ask your teacher if your membership changed.'
              : 'Could not verify current resource access. Previously saved links are hidden until access is confirmed.'}</p>
            <button type="button" onClick={() => setRetryCount((count) => count + 1)}
              className="focus-ring mt-2 font-semibold underline">Retry shared materials</button>
          </div>
        ) : null}

        {!online ? (
          <div role="status" className="mt-4 flex items-start gap-2.5 rounded-row border border-attention/25 bg-attention-soft p-3">
            <WifiOff size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-attention" aria-hidden="true" />
            <div>
              <p className="ui-label text-attention-strong">You’re offline</p>
              <p className="mt-0.5 ui-meta text-[#6E5528]">
                Downloaded resources still open. Other files need a connection.
              </p>
            </div>
          </div>
        ) : null}

        <section className="app-panel-interactive mt-5 rounded-panel border border-line bg-surface p-3.5 shadow-panel">
          <label className="relative block">
            <span className="sr-only">Search class resources</span>
            <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search resources"
              className="ui-control ui-control-md ui-control-leading focus-ring w-full placeholder:text-muted"
            />
          </label>
        </section>

        <section className="mt-3.5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-line px-4">
            <div>
              <h2 className="ui-panel-title text-ink">Class materials</h2>
              <p className="mt-0.5 ui-meta text-muted">
                {filtered.length} {filtered.length === 1 ? 'resource' : 'resources'}
              </p>
            </div>
          </div>

          {item?.serverBacked && !verified ? (
            <div role="status" className="px-5 py-10 text-center ui-body-sm text-muted">
              {accessRevoked ? 'Class material access was removed.' : loading ? 'Verifying shared materials…' : 'Shared materials unavailable. Retry above.'}
            </div>
          ) : filtered.length ? (
            <div className="divide-y divide-line">
              {filtered.map((resource) => {
                const Icon = iconFor(resource)
                const offlineState = offlineStates[resource.id]
                const availableOffline = offlineState === 'downloaded' || offlineState === 'update-available'
                const disabledOffline = !online && !availableOffline

                return (
                  <Link
                    key={resource.id}
                    to={disabledOffline ? '#' : '/student/resources/' + resource.id}
                    onClick={(event) => {
                      if (disabledOffline) event.preventDefault()
                    }}
                    aria-disabled={disabledOffline}
                    className={
                      'app-row-interactive focus-ring group grid gap-3 px-4 py-4 transition-colors sm:grid-cols-[minmax(0,1fr)_170px_auto] sm:items-center ' +
                      (disabledOffline
                        ? 'cursor-not-allowed opacity-55'
                        : 'hover:bg-subtle/60')
                    }
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
                        <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                      </span>

                      <span className="min-w-0">
                        <span className="block truncate text-[13.5px] font-semibold text-ink group-hover:text-brand">
                          {resource.name}
                        </span>
                        <span className="mt-0.5 block truncate ui-meta text-muted">{resource.meta}</span>
                      </span>
                    </span>

                    <span className="ml-[56px] sm:ml-0">
                      {offlineState === 'downloaded' ? (
                        <span className="inline-flex rounded-full bg-success-soft px-2.5 py-1 ui-meta font-semibold text-success-strong">
                          Offline ready · last downloaded
                        </span>
                      ) : offlineState === 'update-available' ? (
                        <span className="inline-flex rounded-full bg-attention-soft px-2.5 py-1 ui-meta font-semibold text-attention-strong">
                          Update available · cached copy may be stale
                        </span>
                      ) : offlineState === 'unavailable' ? (
                        <span className="ui-meta font-semibold text-attention-strong">Saved file missing · download again</span>
                      ) : offlineState === undefined ? (
                        <span className="ui-meta text-muted">Checking offline file…</span>
                      ) : resource.access === 'downloadable' ? (
                        <span className="inline-flex items-center gap-1.5 ui-meta font-medium text-[#42516A]">
                          <Download size={13} strokeWidth={1.8} />
                          View and download
                        </span>
                      ) : (
                        <span className="ui-meta text-muted">View in Kakshya · not downloadable</span>
                      )}
                    </span>

                    <ArrowRight size={16} strokeWidth={1.8} className="hidden shrink-0 text-muted sm:block" aria-hidden="true" />
                  </Link>
                )
              })}
            </div>
          ) : (
            <div className="px-5 py-10 text-center">
              <FileText size={22} strokeWidth={1.8} className="mx-auto text-muted" />
              <p className="mt-2 ui-label text-ink">
                {verifiedResources.length ? 'No resources match your search' : 'No shared resources yet'}
              </p>
              <p className="mt-1 ui-meta text-muted">
                {verifiedResources.length ? 'Try another search.' : 'Material your teacher shares will appear here.'}
              </p>
            </div>
          )}
        </section>
      </main>
    </WorkspaceShell>
  )
}

export default StudentClassResourcesPage
