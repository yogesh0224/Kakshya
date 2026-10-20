import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  FileImage,
  FileText,
  Presentation,
  Search,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getStudentClass, getStudentVisibleResources } from '../data/studentExperience'
import { getAuthSession } from '../lib/localAuth'
import { getLearningClassIds } from '../lib/localMemberships'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'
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
  useClassroomDirectory()
  const session = getAuthSession()
  const [revision, setRevision] = useState(0)
  const [reload, setReload] = useState(0)
  const [materialStatus, setMaterialStatus] = useState({ loading: true, error: '' })
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [classFilter, setClassFilter] = useState('all')
  const classIds = getLearningClassIds(session?.userId)
  const classKey = classIds.join('|')

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassResourceChanges(() => {
      if (active) setRevision((value) => value + 1)
    })
    const serverIds = classKey.split('|').filter(Boolean).filter((id) => getStudentClass(id)?.serverBacked)

    async function refreshMaterials() {
      if (document.hidden) return
      if (!serverIds.length) {
        if (active) setMaterialStatus({ loading: false, error: '' })
        return
      }
      const results = await Promise.all(serverIds.map((id) => hydrateClassResources(id)))
      if (!active) return
      const failure = results.find((result) => !result.ok)
      setMaterialStatus({
        loading: false,
        error: failure?.error || '',
      })
    }

    setMaterialStatus({ loading: serverIds.length > 0, error: '' })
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
    () =>
      classIds
        .map((classId) => getStudentClass(classId))
        .filter(Boolean),
    [classKey, revision],
  )

  const materials = useMemo(() => {
    const rows = []

    classes.forEach((classItem) => {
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
  }, [classes, revision])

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

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-muted">Learning</p>
            <h1 className="mt-1 ui-page-title text-ink">Materials</h1>
            <p className="mt-1 ui-body text-muted">
              Find everything your classes have shared with you.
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
            Could not refresh shared materials: {materialStatus.error}
            <button type="button" onClick={() => setReload((value) => value + 1)}
              className="focus-ring ml-2 font-semibold underline">Retry loading</button>
          </div>
        ) : null}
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
                  'focus-ring rounded-full border px-3 py-2 ui-label transition-colors ' +
                  (typeFilter === key
                    ? 'border-brand bg-brand-soft text-brand'
                    : 'border-line bg-white text-muted hover:bg-subtle hover:text-ink')
                }
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        <section className="mt-3.5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-line px-4">
            <div>
              <h2 className="ui-panel-title text-ink">Shared with you</h2>
              <p className="mt-0.5 ui-meta text-muted">
                {filtered.length} {filtered.length === 1 ? 'material' : 'materials'}
                {classFilter !== 'all' ? ' in this class' : ''}
              </p>
            </div>
          </div>

          {filtered.length ? (
            <div className="divide-y divide-line">
              {filtered.map((resource) => {
                const Icon = iconFor(resource)

                return (
                  <div
                    key={resource.classId + ':' + resource.id}
                    className="app-row-interactive grid gap-3 px-4 py-3.5 hover:bg-subtle/60 sm:grid-cols-[minmax(0,1fr)_190px_110px_auto] sm:items-center"
                  >
                    <Link
                      to={'/student/resources/' + resource.id}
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
                          {resource.meta || typeLabel(resource)}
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
                      <span className="inline-flex rounded-full bg-[#F2F4F7] px-2.5 py-1 ui-meta font-semibold text-[#526077]">
                        {typeLabel(resource)}
                      </span>
                    </div>

                    <Link
                      to={'/student/resources/' + resource.id}
                      className="ui-control ui-control-sm ui-button focus-ring ml-[56px] border-line bg-white text-brand hover:bg-brand-soft sm:ml-0"
                    >
                      Open
                    </Link>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="px-5 py-11 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-[12px] bg-brand-soft text-brand">
                <FileText size={22} strokeWidth={1.8} />
              </span>
              <h2 className="mt-3 ui-panel-title text-ink">
                {materials.length ? 'No materials match these filters' : materialStatus.loading ? 'Checking shared materials…' : materialStatus.error ? 'Shared materials unavailable' : 'No shared materials yet'}
              </h2>
              <p className="mx-auto mt-1.5 max-w-[420px] ui-body-sm text-muted">
                {materials.length
                  ? 'Try a different search, class, or file type.'
                  : materialStatus.loading
                    ? 'Loading the latest materials from your classrooms.'
                    : materialStatus.error
                      ? 'Django could not confirm the current materials. Try again when connected.'
                      : 'Resources shared in your learning classes will appear here automatically.'}
              </p>
              {!materials.length ? (
                <Link
                  to="/join"
                  className="ui-control ui-control-md ui-button focus-ring mt-4 border-brand bg-brand text-white hover:bg-brand-strong"
                >
                  <BookOpen size={15.5} strokeWidth={1.8} />
                  Join a class
                </Link>
              ) : null}
            </div>
          )}
        </section>
      </main>
    </WorkspaceShell>
  )
}

export default SharedMaterialsPage
