import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  FileText,
  Layers3,
  Search,
  X,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { classesPage } from '../data/classesPage'
import { libraryData } from '../data/libraryData'
import { getStudentClasses } from '../data/studentExperience'
import { getAssignments } from '../lib/localAssignments'
import { getCreatedClasses } from '../lib/localClasses'
import { getLibraryResources } from '../lib/localLibrary'

function buildTeacherItems() {
  const classItems = [...classesPage.classes, ...getCreatedClasses()].map((item) => ({
    id: 'class-' + item.id,
    type: 'Class',
    title: item.title,
    detail: item.subject || item.context || 'Class',
    target: '/classes/' + item.id,
    icon: Layers3,
  }))

  const resourceItems = getLibraryResources(libraryData.resources).map((item) => ({
    id: 'resource-' + item.id,
    type: 'Resource',
    title: item.name,
    detail: item.subject || item.typeLabel || 'Library resource',
    target: '/library',
    icon: BookOpen,
  }))

  const assignmentItems = getAssignments()
    .filter((item) => classIds.has(item.classId))
    .map((item) => ({
    id: 'assignment-' + item.id,
    type: 'Assignment',
    title: item.title,
    detail: classesPage.classes.find((classItem) => classItem.id === item.classId)?.title || 'Class assignment',
    target: '/classes/' + item.classId + '/assignments',
    icon: FileText,
  }))

  return [...classItems, ...resourceItems, ...assignmentItems]
}

function buildStudentItems() {
  const classes = getStudentClasses()
  const classIds = new Set(classes.map((item) => item.id))

  const classItems = classes.map((item) => ({
    id: 'student-class-' + item.id,
    type: 'Class',
    title: item.title,
    detail: item.teacher + ' · ' + item.subject,
    target: '/student/classes/' + item.id,
    icon: Layers3,
  }))

  const resourceItems = classes.flatMap((classItem) =>
    classItem.resources
      .filter((resource) => resource.access !== 'present-only')
      .map((resource) => ({
        id: 'student-resource-' + resource.id,
        type: 'Resource',
        title: resource.name,
        detail: classItem.title,
        target: '/student/resources/' + resource.id,
        icon: BookOpen,
      })),
  )

  const assignmentItems = getAssignments().map((item) => ({
    id: 'student-assignment-' + item.id,
    type: 'Task',
    title: item.title,
    detail: classes.find((classItem) => classItem.id === item.classId)?.title || 'Assignment',
    target: '/student/assignments/' + item.id,
    icon: FileText,
  }))

  return [...classItems, ...resourceItems, ...assignmentItems]
}

function GlobalSearchDialog({ open, role = 'teacher', onClose }) {
  const navigate = useNavigate()
  const inputRef = useRef(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!open) {
      setQuery('')
      return
    }

    const timer = window.setTimeout(() => inputRef.current?.focus(), 20)

    function onKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  const items = useMemo(
    () => (role === 'student' ? buildStudentItems() : buildTeacherItems()),
    [role, open],
  )

  const results = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return items.slice(0, 8)

    return items
      .filter((item) =>
        [item.title, item.detail, item.type].join(' ').toLowerCase().includes(term),
      )
      .slice(0, 12)
  }, [items, query])

  if (!open) return null

  function openResult(item) {
    onClose()
    navigate(item.target)
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex justify-center bg-[#0D1730]/40 px-3 pt-[9vh] sm:px-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="global-search-title"
        className="h-fit w-full max-w-[640px] overflow-hidden rounded-[14px] border border-line bg-surface shadow-[0_24px_70px_rgba(13,23,48,0.24)]"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={18} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={role === 'student' ? 'Search classes, resources and tasks…' : 'Search classes, resources and assignments…'}
            className="h-12 min-w-0 flex-1 bg-transparent text-[12px] text-ink outline-none placeholder:text-muted"
            aria-label="Search Kakshya"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="focus-ring grid h-8 w-8 shrink-0 place-items-center rounded-[7px] text-muted hover:bg-subtle"
          >
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>

        <div className="max-h-[440px] overflow-y-auto p-2">
          <p id="global-search-title" className="px-2 py-1.5 text-[8.5px] font-semibold uppercase tracking-[0.06em] text-muted">
            {query.trim() ? 'Search results' : 'Quick access'}
          </p>

          {results.length ? (
            <div className="space-y-1">
              {results.map((item) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openResult(item)}
                    className="focus-ring flex w-full items-center gap-3 rounded-[9px] px-2.5 py-2.5 text-left hover:bg-subtle"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                      <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10.5px] font-semibold text-ink">{item.title}</span>
                      <span className="mt-0.5 block truncate text-[8.8px] text-muted">{item.detail}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-[#F2F4F7] px-2 py-1 text-[8px] font-semibold text-muted">{item.type}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="px-4 py-10 text-center">
              <Search size={22} strokeWidth={1.7} className="mx-auto text-muted" aria-hidden="true" />
              <p className="mt-2 text-[10.5px] font-semibold text-ink">No results found</p>
              <p className="mt-1 text-[9px] text-muted">Try a class name, resource title or assignment.</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line bg-[#FCFDFE] px-4 py-2 text-[8px] text-muted">
          <span>Esc to close</span>
          <span>{results.length} result{results.length === 1 ? '' : 's'}</span>
        </div>
      </div>
    </div>
  )
}

export default GlobalSearchDialog
