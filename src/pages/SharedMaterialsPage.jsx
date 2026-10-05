import { useMemo, useState } from 'react'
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

function iconFor(resource) {
  if (resource.type === 'slides') return Presentation
  if (resource.type === 'image') return FileImage
  return FileText
}

function SharedMaterialsPage() {
  const session = getAuthSession()
  const [query, setQuery] = useState('')
  const classIds = getLearningClassIds(session?.userId)

  const materials = useMemo(() => {
    const rows = []
    classIds.forEach((classId) => {
      const classItem = getStudentClass(classId)
      getStudentVisibleResources(classId).forEach((resource) => {
        rows.push({
          ...resource,
          classId,
          classTitle: classItem?.title || 'Class',
        })
      })
    })
    return rows
  }, [classIds.join('|')])

  const filtered = materials.filter((item) => {
    const needle = query.trim().toLowerCase()
    if (!needle) return true
    return [item.name, item.classTitle, item.meta, item.type]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(needle))
  })

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-[1180px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11.5px] font-medium leading-4 text-muted">Learning</p>
            <h1 className="mt-0.5 text-[25px] font-semibold leading-[31px] tracking-[-0.035em] text-ink">
              Materials
            </h1>
            <p className="mt-0.5 text-[12.5px] leading-5 text-muted">
              Everything shared with you, across your classes.
            </p>
          </div>

          <Link
            to="/join"
            className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-brand px-4 text-[11.5px] font-semibold text-white hover:bg-brand-strong"
          >
            <BookOpen size={15.5} strokeWidth={1.8} />
            Join another class
          </Link>
        </div>

        <div className="mt-5 rounded-panel border border-line bg-surface p-3 shadow-panel">
          <label className="relative block">
            <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search materials or classes"
              className="focus-ring h-10 w-full rounded-control border border-line bg-white pl-9 pr-3 text-[11.5px] text-ink placeholder:text-muted"
            />
          </label>
        </div>

        <section className="mt-3.5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="flex min-h-[54px] items-center justify-between border-b border-line px-4">
            <div>
              <h2 className="text-[13.5px] font-semibold text-ink">Shared with you</h2>
              <p className="mt-0.5 text-[10px] text-muted">{filtered.length} {filtered.length === 1 ? 'material' : 'materials'}</p>
            </div>
          </div>

          {filtered.length ? (
            <div className="divide-y divide-line">
              {filtered.map((resource) => {
                const Icon = iconFor(resource)
                return (
                  <div
                    key={resource.classId + ':' + resource.id}
                    className="grid gap-3 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_190px_auto] sm:items-center"
                  >
                    <Link
                      to={'/student/resources/' + resource.id}
                      className="focus-ring group flex min-w-0 items-center gap-3 rounded-[8px]"
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
                        <Icon size={18} strokeWidth={1.8} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[12px] font-semibold text-ink group-hover:text-brand">{resource.name}</span>
                        <span className="mt-0.5 block truncate text-[10px] text-muted">{resource.meta || resource.type}</span>
                      </span>
                    </Link>

                    <Link
                      to={'/student/classes/' + resource.classId}
                      className="focus-ring ml-[52px] truncate rounded-[6px] text-[10.5px] font-medium text-[#42516A] hover:text-brand sm:ml-0"
                    >
                      {resource.classTitle}
                    </Link>

                    <Link
                      to={'/student/resources/' + resource.id}
                      className="focus-ring ml-[52px] inline-flex h-8 items-center rounded-[8px] border border-line px-3 text-[10px] font-semibold text-brand hover:bg-brand-soft sm:ml-0"
                    >
                      Open
                    </Link>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="px-5 py-10 text-center">
              <FileText size={24} strokeWidth={1.7} className="mx-auto text-muted" />
              <p className="mt-2 text-[11.5px] font-semibold text-ink">
                {materials.length ? 'No materials match your search' : 'No shared materials yet'}
              </p>
              <p className="mx-auto mt-1 max-w-[360px] text-[10.5px] leading-5 text-muted">
                {materials.length
                  ? 'Try another title or class name.'
                  : 'Resources shared in your learning classes will appear here automatically.'}
              </p>
            </div>
          )}
        </section>
      </div>
    </WorkspaceShell>
  )
}

export default SharedMaterialsPage
