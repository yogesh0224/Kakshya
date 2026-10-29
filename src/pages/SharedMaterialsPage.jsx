import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  ChevronRight,
  FileImage,
  FileText,
  FolderOpen,
  Layers3,
  Presentation,
  School,
  Search,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getStudentClass, getStudentVisibleResources } from '../data/studentExperience'
import { getAuthSession } from '../lib/localAuth'
import { getLearningClassIds } from '../lib/localMemberships'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'
import { verifyOfflineResource } from '../lib/localDownloads'
import { useClassroomDirectory } from '../lib/useClassroomDirectory'

const typeFilters = [
  ['all', 'All'],
  ['pdf', 'PDF'],
  ['slides', 'Slides'],
  ['image', 'Images'],
]

function iconFor(resource) {
  if (resource.type === 'slides') return Presentation
  if (resource.type === 'image') return FileImage
  return FileText
}

function typeLabel(resource) {
  if (resource.type === 'slides') return 'Slides'
  if (resource.type === 'image') return 'Image'
  return 'PDF'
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
  const classKey = classIds.join('|')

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
            ? failures.length + ' class material list(s) could not be verified. Unconfirmed links are hidden.'
            : '',
          verifiedClassIds: serverIds.filter((id, index) => results[index].ok),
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
    [classKey, revision, directoryVerified],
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

  const filtered = materials.filter((item) => {
    const needle = query.trim().toLowerCase()
    const textMatch =
      !needle ||
      [item.name, item.classTitle, item.meta, item.type]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))

    const typeMatch = typeFilter === 'all' || item.type === typeFilter
    const classMatch = classFilter === 'all' || item.classId === classFilter

    return textMatch && typeMatch && classMatch
  })

  // Group materials by class for a dedicated, structured class-wise layout
  const classGroups = useMemo(() => {
    const relevantClasses = classFilter === 'all'
      ? classes
      : classes.filter((c) => c.id === classFilter)

    const groups = []
    const processedClassIds = new Set()

    relevantClasses.forEach((classItem) => {
      processedClassIds.add(classItem.id)
      const classMaterials = filtered.filter((item) => item.classId === classItem.id)
      if (classMaterials.length > 0) {
        groups.push({
          classItem,
          classId: classItem.id,
          classTitle: classItem.title,
          subject: classItem.subject || '',
          institution: classItem.institution || '',
          materials: classMaterials,
        })
      }
    })

    // Handle any materials that belong to classes outside the current directory list
    filtered.forEach((item) => {
      if (!processedClassIds.has(item.classId)) {
        processedClassIds.add(item.classId)
        groups.push({
          classItem: { id: item.classId, title: item.classTitle },
          classId: item.classId,
          classTitle: item.classTitle,
          subject: '',
          institution: '',
          materials: filtered.filter((m) => m.classId === item.classId),
        })
      }
    })

    return groups
  }, [classes, filtered, classFilter])

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-muted">Learning</p>
            <h1 className="mt-1 ui-page-title text-ink">Materials</h1>
            <p className="mt-1 ui-body text-muted">
              Find everything your classes have shared with you, organized class by class.
            </p>
          </div>

          <Link
            to="/join"
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
          >
            <BookOpen size={15.5} strokeWidth={1.8} />
            Join another class
          </Link>
        </div>

        {materialStatus.error ? (
          <div role="alert" className="mt-4 rounded-lg border border-danger/20 bg-danger-soft p-3 text-[12px] text-danger">
            Could not verify all shared materials: {materialStatus.error}
            <button type="button" onClick={() => setReload((value) => value + 1)}
              className="focus-ring ml-2 font-semibold underline">Retry loading</button>
          </div>
        ) : null}

        {/* Filter & Search Bar */}
        <section className="app-panel-interactive mt-5 rounded-panel border border-line bg-surface p-3.5 shadow-panel">
          <div className="grid gap-3 lg:grid-cols-[minmax(260px,1fr)_220px] lg:items-center">
            <label className="relative block">
              <span className="sr-only">Search materials or classes</span>
              <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search materials or classes"
                className="ui-control ui-control-md ui-control-leading focus-ring w-full placeholder:text-muted"
              />
            </label>

            <label>
              <span className="sr-only">Filter materials by class</span>
              <select
                value={classFilter}
                onChange={(event) => setClassFilter(event.target.value)}
                className="ui-control ui-control-md focus-ring w-full"
              >
                <option value="all">All classes</option>
                {classes.map((classItem) => (
                  <option key={classItem.id} value={classItem.id}>
                    {classItem.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Filter materials by type">
            {typeFilters.map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={typeFilter === key}
                onClick={() => setTypeFilter(key)}
                className={
                  'focus-ring rounded-full border px-3 py-1.5 ui-label transition-colors ' +
                  (typeFilter === key
                    ? 'border-brand bg-brand-soft text-brand'
                    : 'border-line bg-white text-muted hover:bg-subtle hover:text-ink')
                }
              >
                {label}
              </button>
            ))}
          </div>

          {/* Quick Class Navigator Pills */}
          {classes.length > 1 ? (
            <div className="mt-3.5 border-t border-line/70 pt-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[13px] font-semibold uppercase tracking-wider text-muted">
                  Class filter
                </span>
                {classFilter !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => setClassFilter('all')}
                    className="focus-ring text-[13px] font-medium text-brand hover:underline"
                  >
                    Reset to all classes
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Class selection tabs">
                <button
                  type="button"
                  role="tab"
                  aria-selected={classFilter === 'all'}
                  onClick={() => setClassFilter('all')}
                  className={
                    'focus-ring inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-[13px] font-medium transition-colors ' +
                    (classFilter === 'all'
                      ? 'border-brand bg-brand-soft text-brand font-semibold shadow-xs'
                      : 'border-line bg-white text-[#42516A] hover:bg-subtle hover:text-ink')
                  }
                >
                  <Layers3 size={13} aria-hidden="true" />
                  <span>All classes</span>
                  <span className="rounded-full bg-black/5 px-1.5 py-0.2 text-[12px]">
                    {materials.length}
                  </span>
                </button>
                {classes.map((c) => {
                  const count = materials.filter((m) => m.classId === c.id).length
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={classFilter === c.id}
                      onClick={() => setClassFilter(c.id)}
                      className={
                        'focus-ring inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-[13px] font-medium transition-colors ' +
                        (classFilter === c.id
                          ? 'border-brand bg-brand-soft text-brand font-semibold shadow-xs'
                          : 'border-line bg-white text-[#42516A] hover:bg-subtle hover:text-ink')
                      }
                    >
                      <School size={13} aria-hidden="true" />
                      <span className="max-w-[150px] truncate">{c.title}</span>
                      <span className="rounded-full bg-black/5 px-1.5 py-0.2 text-[12px]">
                        {count}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}
        </section>

        {/* Section Header */}
        <div className="mt-5 flex min-h-[44px] items-center justify-between gap-3 px-1">
          <div>
            <h2 className="ui-panel-title text-ink">Shared with you</h2>
            <p className="mt-0.5 ui-meta text-muted">
              {filtered.length} {filtered.length === 1 ? 'material' : 'materials'}
              {classFilter !== 'all' ? ' in this class' : classGroups.length > 0 ? ` across ${classGroups.length} ${classGroups.length === 1 ? 'class' : 'classes'}` : ''}
            </p>
          </div>
        </div>

        {/* Class-wise Content */}
        {classGroups.length ? (
          <div className="mt-3 space-y-4">
            {classGroups.map((group) => (
              <section
                key={group.classId}
                aria-label={`Materials for ${group.classTitle}`}
                className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel"
              >
                {/* Class Group Header */}
                <div className="flex flex-col gap-2.5 border-b border-line bg-subtle/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand shadow-xs">
                      <School size={18} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          to={'/student/classes/' + group.classId}
                          className="focus-ring rounded-[6px] text-[15px] font-semibold text-ink hover:text-brand transition-colors truncate"
                        >
                          {group.classTitle}
                        </Link>
                        {group.subject ? (
                          <span className="inline-flex rounded-full bg-surface px-2 py-0.5 text-[12px] font-medium text-muted border border-line">
                            {group.subject}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[13px] text-muted truncate">
                        {group.institution ? `${group.institution} · ` : ''}
                        {group.materials.length} {group.materials.length === 1 ? 'material' : 'materials'} in this class
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                    <Link
                      to={'/student/classes/' + group.classId + '/resources'}
                      className="focus-ring inline-flex min-h-10 items-center gap-1.5 rounded-[7px] border border-line bg-white px-3 text-[13px] font-medium text-[#42516A] hover:bg-subtle hover:text-ink transition-colors"
                    >
                      <FolderOpen size={14} strokeWidth={1.8} aria-hidden="true" />
                      <span>Class files</span>
                    </Link>
                    <Link
                      to={'/student/classes/' + group.classId}
                      className="focus-ring inline-flex min-h-10 items-center gap-1 rounded-[7px] border border-brand/20 bg-brand-soft px-3 text-[13px] font-semibold text-brand hover:bg-brand-soft/80 transition-colors"
                    >
                      <span>Open class</span>
                      <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                {/* Materials List for this Class */}
                <div className="divide-y divide-line">
                  {group.materials.map((resource) => {
                    const Icon = iconFor(resource)
                    const offlineState = offlineStates[resource.classId + ':' + resource.id]
                    const offlineReady = offlineState === 'downloaded' || offlineState === 'update-available'
                    const materialHref = '/student/resources/' + encodeURIComponent(resource.id) +
                      '?class=' + encodeURIComponent(resource.classId)
                    const offlineUnavailable = !online && !offlineReady

                    return (
                      <div
                        key={resource.classId + ':' + resource.id}
                        className="app-row-interactive grid gap-3 px-4 py-3.5 hover:bg-subtle/60 sm:grid-cols-[minmax(0,1fr)_190px_110px_auto] sm:items-center"
                      >
                        <Link
                          to={offlineUnavailable ? '#' : materialHref}
                          onClick={(event) => { if (offlineUnavailable) event.preventDefault() }}
                          aria-disabled={offlineUnavailable}
                          className="focus-ring group flex min-w-0 items-center gap-3 rounded-[8px]"
                        >
                          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
                            <Icon size={19} strokeWidth={1.8} />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-[14px] font-semibold text-ink group-hover:text-brand">
                              {resource.name}
                            </span>
                            <span className="mt-0.5 block truncate ui-meta text-muted">
                              From {resource.classTitle} · {resource.meta || typeLabel(resource)}
                            </span>
                          </span>
                        </Link>

                        <Link
                          to={'/student/classes/' + resource.classId}
                          className="focus-ring ml-[56px] truncate rounded-[6px] ui-label text-[#42516A] hover:text-brand sm:ml-0"
                        >
                          {resource.classTitle}
                        </Link>

                        <div className="ml-[56px] sm:ml-0">
                          <span role="status" className="inline-flex rounded-full bg-[#F2F4F7] px-2.5 py-1 ui-meta font-semibold text-[#526077]">
                            {offlineState === 'downloaded' ? 'Saved on this device'
                              : offlineState === 'update-available' ? 'Saved · update available'
                                : offlineState === 'unavailable' ? 'Saved file missing'
                                  : offlineState === undefined ? 'Checking offline file…'
                                    : !online ? 'Unavailable offline' : 'Online only'}
                          </span>
                        </div>

                        <Link
                          to={offlineUnavailable ? '#' : materialHref}
                          onClick={(event) => { if (offlineUnavailable) event.preventDefault() }}
                          aria-disabled={offlineUnavailable}
                          className="ui-control ui-control-sm ui-button focus-ring ml-[56px] border-line bg-white text-brand hover:bg-brand-soft sm:ml-0"
                        >
                          Open
                        </Link>
                      </div>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <section className="mt-3.5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
            <div className="px-5 py-11 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-[12px] bg-brand-soft text-brand">
                <FileText size={22} strokeWidth={1.8} />
              </span>
              <h2 className="mt-3 ui-panel-title text-ink">
                {materials.length ? 'No materials match these filters' :
                  !directoryVerified || materialStatus.loading ? 'Checking shared materials…'
                    : materialStatus.error ? 'Shared materials unavailable' : 'No shared materials yet'}
              </h2>
              <p className="mx-auto mt-1.5 max-w-[420px] ui-body-sm text-muted">
                {materials.length
                  ? 'Try a different search, class, or file type.'
                  : !directoryVerified || materialStatus.loading
                    ? 'Loading and verifying your joined classes and shared files.'
                    : materialStatus.error
                      ? 'Django could not confirm the current materials. Try again when connected.'
                      : 'Resources shared in your learning classes will appear here automatically.'}
              </p>
              {!materials.length && directoryVerified && !materialStatus.loading && !materialStatus.error ? (
                <Link
                  to="/join"
                  className="ui-control ui-control-md ui-button focus-ring mt-4 border-brand bg-brand text-white hover:bg-brand-strong"
                >
                  <BookOpen size={15.5} strokeWidth={1.8} />
                  Join a class
                </Link>
              ) : null}
            </div>
          </section>
        )}
      </main>
    </WorkspaceShell>
  )
}

export default SharedMaterialsPage
