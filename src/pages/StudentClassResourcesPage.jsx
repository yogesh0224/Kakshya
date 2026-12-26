import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  Link2,
  X,
  FileImage,
  FileText,
  Presentation,
  Search,
  WifiOff,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import './WorkspaceHome.css'
import '../styles/StudentClassResources.css'
import StudentClassAccessMessage from '../components/StudentClassAccessMessage'
import { refreshClassroomDirectory } from '../lib/classroomStartup'
import { readableStudentMaterialName } from '../lib/studentClassOverview'
import WorkspaceShell from '../components/WorkspaceShell'
import {
  getStudentClass,
  getStudentVisibleResources,
} from '../data/studentExperience'
import { verifyOfflineResource } from '../lib/localDownloads'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'

const materialTypes = {
  slides: { label: 'Slides', icon: Presentation },
  image: { label: 'Image', icon: FileImage },
  pdf: { label: 'PDF', icon: FileText },
  link: { label: 'Link', icon: Link2 },
  other: { label: 'Other', icon: FileText },
}

function materialType(resource) {
  const type = String(resource.type || '').toLowerCase()
  if (type === 'pptx' || type === 'ppt') return 'slides'
  return Object.hasOwn(materialTypes, type) ? type : 'other'
}

function fileStatus(resource, state, online) {
  if (state === 'unavailable') return ['Saved file missing', 'text-attention-strong']
  if (state === 'update-available') return ['Update available', 'text-attention-strong', 'Update available · cached copy may be stale']
  if (state === 'downloaded') return ['Offline ready', 'text-success-strong', 'Offline ready · last downloaded']
  if (resource.access === 'downloadable' && !state) return ['Checking offline copy…']
  if (!online) return ['Connection required']
  return resource.access === 'downloadable'
    ? ['View and download']
    : ['View only', 'text-muted', 'View in Kakshya · not downloadable']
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
  const [type, setType] = useState('all')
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
    setOfflineStates({})
    Promise.all(resources.map(async (resource) => ({
      id: resource.id,
      state: (await verifyOfflineResource(resource)).state,
    }))).then((statuses) => {
      if (active) setOfflineStates(Object.fromEntries(statuses.map((entry) => [entry.id, entry.state])))
    })
    return () => { active = false }
  }, [resources, online])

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
  const term = query.trim().toLowerCase()
  const types = [...new Set(verifiedResources.map(materialType))]
  const filtered = verifiedResources.filter(resource => {
    const kind = materialType(resource)
    if (type !== 'all' && type !== kind) return false
    return !term || [resource.name, readableStudentMaterialName(resource.name), resource.meta, resource.type, materialTypes[kind].label]
      .some(value => value && String(value).toLowerCase().includes(term))
  })

  if (!item) return <StudentClassAccessMessage state="missing"
    onRetry={() => { void refreshClassroomDirectory() }} />

  const checking = item.serverBacked && !verified && (loading || !resourceError)
  const unavailable = item.serverBacked && !verified && !checking

  return (
    <WorkspaceShell mode="home" hideClassShortcuts>
      <div className="class-files ui-container-standard ui-page">
        <Link to={'/student/classes/' + item.id} className="files-back">
          <ArrowLeft size={16} aria-hidden="true" /> {item.title}
        </Link>
        <header className="files-heading">
          <h1 className="ui-page-title">Class materials</h1>
          <Link to="/materials">All materials <ChevronRight size={16} aria-hidden="true" /></Link>
        </header>

        {!online && (
          <p role="status" className="files-offline">
            <WifiOff size={16} aria-hidden="true" /> You’re offline
          </p>
        )}

        <section className="files-panel" aria-label="Class resources">
          {(checking || verifiedResources.length > 0) && (
            <div className="files-toolbar">
              <label className="files-search">
                <span className="sr-only">Search class resources</span>
                <Search size={17} aria-hidden="true" />
                <input type="search" value={query} onChange={event => setQuery(event.target.value)}
                  placeholder="Search materials" />
              </label>
              {(types.length > 1 || type !== 'all') && (
                <select value={type} aria-label="Filter by material type"
                  onChange={event => setType(event.target.value)}>
                  <option value="all">All types</option>
                  {Object.entries(materialTypes).map(([id, info]) =>
                    (types.includes(id) || type === id) && <option key={id} value={id}>{info.label}</option>)}
                </select>
              )}
              {verified && (
                <span className="files-count" role="status">
                  {filtered.length !== verifiedResources.length && filtered.length + ' of '}
                  {verifiedResources.length} {verifiedResources.length === 1 ? 'material' : 'materials'}
                </span>
              )}
            </div>
          )}
          {checking ? (
            <p className="files-message" role="status">Checking your current access to class materials…</p>
          ) : unavailable ? (
            <div className="files-message" role="alert">
              <p>{accessRevoked ? 'You no longer have access to these class materials.' : 'Could not verify access to class materials.'}</p>
              <button type="button" onClick={() => setRetryCount(count => count + 1)}>Retry shared materials</button>
            </div>
          ) : filtered.length ? (
            <ul>
              {filtered.map(resource => {
                const { icon: Icon, label } = materialTypes[materialType(resource)]
                const state = offlineStates[resource.id]
                const disabled = !online && state !== 'downloaded' && state !== 'update-available'
                const [status, tone, detail] = fileStatus(resource, state, online)
                const content = (
                  <>
                    <Icon size={19} aria-hidden="true" />
                    <span className="files-info">
                      <span className="files-name" title={resource.name}>{readableStudentMaterialName(resource.name)}</span>
                      <span className="files-meta">{resource.meta || label}</span>
                    </span>
                    <span className={'files-access ' + (tone || 'text-muted')} title={detail}>{status}</span>
                    {!disabled && <ChevronRight size={16} aria-hidden="true" />}
                  </>
                )
                return (
                  <li key={resource.id}>
                    {disabled ? (
                      <div className="files-row" aria-disabled="true">{content}</div>
                    ) : (
                      <Link className="files-row"
                        to={'/student/resources/' + encodeURIComponent(resource.id) + '?class=' + encodeURIComponent(item.id)}>
                        {content}
                      </Link>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="files-message">
              {verifiedResources.length ? (
                <>
                  <p>No matching materials</p>
                  <button type="button" onClick={() => { setQuery(''); setType('all') }}>
                    <X size={15} aria-hidden="true" /> Clear filters
                  </button>
                </>
              ) : <p>No shared materials yet</p>}
            </div>
          )}
        </section>
      </div>
    </WorkspaceShell>
  )
}

export default StudentClassResourcesPage
