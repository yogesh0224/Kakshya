import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, FileImage, FileText, Link2, Plus, Presentation, Search, WifiOff } from 'lucide-react'
import '../styles/StudentClassResources.css'
import '../styles/SharedMaterials.css'
import { readableStudentMaterialName } from '../lib/studentClassOverview'
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getStudentClass, getStudentVisibleResources } from '../data/studentExperience'
import { getAuthSession } from '../lib/localAuth'
import { getLearningClassIds } from '../lib/localMemberships'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'
import { verifyOfflineResource } from '../lib/localDownloads'
import { retryClassroomDirectory, useClassroomDirectory } from '../lib/useClassroomDirectory'

const types = {
  pdf: ['PDF', FileText],
  slides: ['Slides', Presentation],
  image: ['Image', FileImage],
  link: ['Link', Link2],
  other: ['Other', FileText],
}

function materialType(resource) {
  const type = String(resource.type || '').toLowerCase()
  if (type === 'pptx' || type === 'ppt') return 'slides'
  return Object.hasOwn(types, type) ? type : 'other'
}

function MaterialRow({ resource, state, online }) {
  const [label, Icon] = types[materialType(resource)]
  const materialHref = '/student/resources/' + encodeURIComponent(resource.id) +
    '?class=' + encodeURIComponent(resource.classId)
  const saved = state === 'downloaded' || state === 'update-available'
  const disabled = !online && !saved
  let status = online ? 'Online only' : 'Unavailable offline'
  let tone = 'text-muted'
  if (state === 'downloaded') {
    status = 'Offline ready'
    tone = 'text-success-strong'
  } else if (state === 'update-available' || state === 'unavailable') {
    status = state === 'unavailable' ? 'Saved file missing' : 'Saved · update available'
    tone = 'text-attention-strong'
  } else if (!state && resource.access === 'downloadable') {
    status = 'Checking offline copy…'
  }

  const content = (
    <>
      <Icon size={19} aria-hidden="true" />
      <span className="files-info">
        <span className="files-name" title={resource.name}>{readableStudentMaterialName(resource.name)}</span>
        <span className="files-meta">{resource.meta || label}</span>
        <span className="sr-only">From {resource.classTitle}</span>
      </span>
      <span className={'files-access ' + tone}>{status}</span>
      {!disabled && <ChevronRight size={16} aria-hidden="true" />}
    </>
  )
  return (
    <li>
      {disabled
        ? <div className="files-row" aria-disabled="true">{content}</div>
        : <Link className="files-row" to={materialHref}>{content}</Link>}
    </li>
  )
}

function SharedMaterialsPage() {
  const directory = useClassroomDirectory()
  const session = getAuthSession()
  const directoryVerified = session?.authSource !== 'django' ||
    (directory.status === 'ready' && directory.userId === session?.userId)
  const [revision, setRevision] = useState(0)
  const [reload, setReload] = useState(0)
  const [materialStatus, setMaterialStatus] = useState({
    loading: true, error: '', verifiedClassIds: [],
  })
  const [offlineStates, setOfflineStates] = useState({})
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine)
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [classFilter, setClassFilter] = useState('all')
  const classIds = getLearningClassIds(session?.userId)
  const classKey = directoryVerified ? classIds.join('|') : ''
  const directoryError = !directoryVerified && directory.status === 'error'

  useEffect(() => {
    function sync() { setOnline(navigator.onLine) }
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassResourceChanges(() => {
      if (active) setRevision((value) => value + 1)
    })
    const serverIds = classKey.split('|').filter(Boolean)
      .filter((id) => getStudentClass(id)?.serverBacked)
    let checking = false
    async function refreshMaterials() {
      if (document.hidden || checking) return
      checking = true
      setMaterialStatus({ loading: serverIds.length > 0, error: '', verifiedClassIds: [] })
      try {
        if (!serverIds.length) {
          if (active) setMaterialStatus({ loading: false, error: '', verifiedClassIds: [] })
          return
        }
        const results = await Promise.all(serverIds.map((id) => hydrateClassResources(id)))
        if (!active) return
        const failures = results.filter((result) => !result.ok)
        setMaterialStatus({
          loading: false,
          error: failures.length
            ? 'Could not verify materials for ' + failures.length + (failures.length === 1 ? ' class.' : ' classes.') + ' Unconfirmed links are hidden.'
            : '',
          verifiedClassIds: serverIds.filter((id, index) => results[index].ok),
        })
      } catch {
        if (active) setMaterialStatus({
          loading: false, error: 'Could not verify shared materials. Unconfirmed links are hidden.', verifiedClassIds: [],
        })
      } finally { checking = false }
    }

    setMaterialStatus({ loading: serverIds.length > 0, error: '', verifiedClassIds: [] })
    void refreshMaterials()
    const timer = window.setInterval(refreshMaterials, 45000)
    document.addEventListener('visibilitychange', refreshMaterials)
    return () => {
      active = false
      unsubscribe()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshMaterials)
    }
  }, [classKey, session?.userId, reload])

  const classes = useMemo(
    () => directoryVerified
      ? classIds.map((classId) => getStudentClass(classId)).filter(Boolean)
      : [],
    [classKey, revision, directoryVerified, directory.revision],
  )

  const materials = useMemo(() => {
    const rows = []

    classes.forEach((classItem) => {
      if (classItem.serverBacked && !materialStatus.verifiedClassIds.includes(classItem.id)) return
      getStudentVisibleResources(classItem.id).forEach((resource) => {
        rows.push({
          ...resource,
          classId: classItem.id,
          classTitle: classItem.title,
        })
      })
    })

    return rows.sort((a, b) => {
      const classCompare = String(a.classTitle).localeCompare(String(b.classTitle))
      if (classCompare !== 0) return classCompare
      return String(a.name).localeCompare(String(b.name))
    })
  }, [classes, revision, materialStatus.verifiedClassIds])

  useEffect(() => {
    let active = true
    async function checkFiles() {
      const result = await Promise.all(materials.map(async (resource) => ({
        key: resource.classId + ':' + resource.id,
        status: await verifyOfflineResource(resource),
      })))
      if (active) setOfflineStates(Object.fromEntries(result.map((entry) => [entry.key, entry.status.state])))
    }
    void checkFiles()
    return () => { active = false }
  }, [materials])

  const needle = query.trim().toLowerCase()
  const selectedClass = classes.some(item => item.id === classFilter) ? classFilter : 'all'
  const filtering = Boolean(needle || typeFilter !== 'all' || selectedClass !== 'all')
  const checking = !directoryVerified || materialStatus.loading
  const error = directoryError ? 'Could not load your classes.' : materialStatus.error
  const availableTypes = new Set()
  const groups = new Map()
  let count = 0
  for (const item of materials) {
    const type = materialType(item)
    availableTypes.add(type)
    if (selectedClass !== 'all' && selectedClass !== item.classId) continue
    if (typeFilter !== 'all' && typeFilter !== type) continue
    if (needle && ![item.name, readableStudentMaterialName(item.name), item.classTitle, item.meta, item.type, type]
      .some(value => String(value || '').toLowerCase().includes(needle))) continue
    if (!groups.has(item.classId)) groups.set(item.classId, [])
    groups.get(item.classId).push(item)
    count++
  }

  function clearFilters() {
    setQuery('')
    setClassFilter('all')
    setTypeFilter('all')
  }

  return (
    <WorkspaceShell>
      <div className="shared-materials class-files ui-container-standard ui-page">
        <header className="files-heading">
          <h1 className="ui-page-title">Shared Materials</h1>
          <Link to="/join"><Plus size={16} aria-hidden="true" /> Join a class</Link>
        </header>
        {!online && <p role="status" className="files-offline"><WifiOff size={16} aria-hidden="true" /> You’re offline</p>}

        <section className="files-panel" aria-label="Shared materials">
          {(classes.length > 0 || filtering) && (
            <div className="files-toolbar">
              <label className="files-search">
                <Search size={17} aria-hidden="true" />
                <input type="search" value={query} onChange={event => setQuery(event.target.value)}
                  aria-label="Search materials or classes" placeholder="Search materials or classes" />
              </label>
              {classes.length > 1 && (
                <select aria-label="Filter materials by class" value={selectedClass}
                  onChange={event => setClassFilter(event.target.value)}>
                  <option value="all">All classes</option>
                  {classes.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
              )}
              <select aria-label="Filter materials by type" value={typeFilter}
                onChange={event => setTypeFilter(event.target.value)}>
                <option value="all">All types</option>
                {Object.entries(types).map(([id, [label]]) =>
                  (availableTypes.has(id) || typeFilter === id) && <option key={id} value={id}>{label}</option>)}
              </select>
              {filtering && <button type="button" onClick={clearFilters}>Clear filters</button>}
              {!checking && !error && (
                <span className="files-count" role="status">
                  {count !== materials.length && count + ' of '}
                  {materials.length} {materials.length === 1 ? 'material' : 'materials'}
                </span>
              )}
            </div>
          )}
          {error && (
            <div role="alert" className="files-message">
              <p>{error}</p>
              <button type="button" onClick={() => directoryError ? retryClassroomDirectory() : setReload(value => value + 1)}>
                Retry loading
              </button>
            </div>
          )}
          {classes.map(item => {
            const rows = groups.get(item.id)
            if (!rows) return null
            const path = '/student/classes/' + encodeURIComponent(item.id)
            const context = [item.subject, item.institution].filter(value => value && value !== item.title).join(' · ')
            return (
              <section key={item.id} aria-label={'Materials for ' + item.title} className="shared-group">
                <header>
                  <div>
                    <h2><Link to={path}>{item.title}</Link></h2>
                    {context && <p>{context}</p>}
                  </div>
                  <Link to={path + '/resources'} aria-label={'Class files for ' + item.title}>
                    Class files <ChevronRight size={15} aria-hidden="true" />
                  </Link>
                </header>
                <ul>
                  {rows.map(resource => (
                    <MaterialRow key={resource.id} resource={resource} online={online}
                      state={offlineStates[resource.classId + ':' + resource.id]} />
                  ))}
                </ul>
              </section>
            )
          })}
          {!count && !error && (
            <p className="files-message" role="status">
              {checking ? 'Checking shared materials…' : filtering ? 'No matching materials' : 'No shared materials yet'}
            </p>
          )}
        </section>
      </div>
    </WorkspaceShell>
  )
}

export default SharedMaterialsPage
