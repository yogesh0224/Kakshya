import { useMemo, useState } from 'react'
import {
  Eye,
  FileImage,
  FileText,
  Link2,
  Lock,
  Presentation,
  Search,
  UsersRound,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { resolveClassWorkspace } from '../lib/classWorkspace'

const filters = [
  ['all', 'All'],
  ['pdf', 'PDF'],
  ['slides', 'Slides'],
  ['image', 'Images'],
  ['link', 'Links'],
]

const fallbackResources = [
  {
    id: 'dbms-notes',
    name: 'DBMS Notes (Units 1–3).pdf',
    type: 'pdf',
    meta: '2.4 MB · PDF',
    visibility: 'class-visible',
    visibilityLabel: 'Shared with class',
    lastUsed: 'Last taught at page 14',
  },
  {
    id: 'normalization-slides',
    name: 'Normalization Slides.pptx',
    type: 'slides',
    meta: '5.1 MB · PPTX',
    visibility: 'present-only',
    visibilityLabel: 'Present only',
    lastUsed: 'Last taught at slide 14',
  },
  {
    id: 'er-diagram',
    name: 'ER Diagram (Full).png',
    type: 'image',
    meta: '1.2 MB · PNG',
    visibility: 'class-visible',
    visibilityLabel: 'Shared with class',
    lastUsed: 'Used in last class',
  },
  {
    id: 'sql-reference',
    name: 'SQL Practice Reference',
    type: 'link',
    meta: 'Reference link',
    visibility: 'teacher-private',
    visibilityLabel: 'Private',
    lastUsed: 'Not presented yet',
  },
]

function ResourceGlyph({ type }) {
  const map = {
    pdf: FileText,
    slides: Presentation,
    image: FileImage,
    link: Link2,
  }
  const Icon = map[type] || FileText
  const tone =
    type === 'slides'
      ? 'bg-[#FFF0E6] text-[#E0561B]'
      : type === 'image'
        ? 'bg-success-soft text-success-strong'
        : type === 'link'
          ? 'bg-secondary-soft text-secondary'
          : 'bg-danger-soft text-danger'

  return (
    <span className={'grid h-10 w-10 shrink-0 place-items-center rounded-[10px] ' + tone}>
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

function VisibilityBadge({ item }) {
  if (item.visibility === 'teacher-private') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F4F7] px-2.5 py-1 text-[10px] font-semibold text-[#526077]">
        <Lock size={12} strokeWidth={1.8} />
        Private
      </span>
    )
  }

  if (item.visibility === 'present-only') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-attention-soft px-2.5 py-1 text-[10px] font-semibold text-attention-strong">
        <Eye size={12} strokeWidth={1.8} />
        Present only
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-[10px] font-semibold text-success-strong">
      <UsersRound size={12} strokeWidth={1.8} />
      Shared
    </span>
  )
}

function ResourceRow({ item, classId }) {
  return (
    <div className="app-row-interactive grid gap-3 border-b border-line px-4 py-3.5 last:border-b-0 hover:bg-subtle/60 sm:grid-cols-[minmax(0,1.35fr)_minmax(160px,.7fr)_130px_auto] sm:items-center">
      <div className="flex min-w-0 items-center gap-3">
        <ResourceGlyph type={item.type} />
        <div className="min-w-0">
          <p className="truncate text-[12.5px] font-semibold text-ink">{item.name}</p>
          <p className="mt-0.5 truncate text-[10.8px] text-muted">{item.meta}</p>
        </div>
      </div>

      <div className="ml-[52px] min-w-0 sm:ml-0">
        <p className="truncate text-[10.8px] font-medium text-[#42516A]">{item.lastUsed}</p>
      </div>

      <div className="ml-[52px] sm:ml-0">
        <VisibilityBadge item={item} />
      </div>

      <Link
        to={'/classes/' + classId + '/start'}
        className="focus-ring ml-[52px] inline-flex h-8 items-center justify-center gap-1.5 rounded-control border border-line bg-white px-3 text-[10.5px] font-semibold text-brand hover:bg-brand-soft sm:ml-0"
      >
        <Presentation size={13.5} strokeWidth={1.8} />
        Use in class
      </Link>
    </div>
  )
}

function ClassResourcesPage() {
  const { classId } = useParams()
  const item = resolveClassWorkspace(classId)
  const resources = item.resources?.length
    ? item.resources.map((source) => {
        const preset = fallbackResources.find((resource) => resource.id === source.id)
        return preset
          ? { ...preset, ...source, meta: preset.meta }
          : {
              ...source,
              meta: source.meta || source.type?.toUpperCase() || 'Resource',
              visibility: source.visibility || 'class-visible',
              visibilityLabel: source.visibilityLabel || 'Shared with class',
              lastUsed: source.lastUsed || 'Not presented yet',
            }
      })
    : item.id === 'dbms-tuition'
      ? fallbackResources
      : []

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()

    return resources.filter((resource) => {
      const typeMatch = filter === 'all' || resource.type === filter
      const textMatch =
        !term ||
        [resource.name, resource.meta, resource.lastUsed, resource.visibilityLabel]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term))

      return typeMatch && textMatch
    })
  }, [resources, query, filter])

  const sharedCount = resources.filter((resource) => resource.visibility === 'class-visible').length
  const presentOnlyCount = resources.filter((resource) => resource.visibility === 'present-only').length

  return (
    <WorkspaceShell>
      <ClassWorkspaceHeader item={item} />

      <div className="app-page-enter mx-auto max-w-[1360px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[21px] font-semibold tracking-[-0.025em] text-ink">Resources</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">
              Prepare what you teach with and what students can keep afterward.
            </p>
          </div>

          <Link
            to="/library"
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-control bg-brand px-4 text-[11px] font-semibold text-white hover:bg-brand-strong"
          >
            <FileText size={15.5} strokeWidth={1.8} />
            Open My Library
          </Link>
        </div>

        <section className="app-panel-interactive mt-4 rounded-panel border border-line bg-surface p-3.5 shadow-panel">
          <div className="grid gap-3 lg:grid-cols-[minmax(240px,1fr)_auto] lg:items-center">
            <label className="relative block">
              <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search resources"
                className="focus-ring h-10 w-full rounded-control border border-line bg-white pl-9 pr-3 text-[11px] text-ink placeholder:text-muted"
              />
            </label>

            <div className="flex flex-wrap gap-1.5">
              {filters.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  aria-pressed={filter === id}
                  className={
                    'focus-ring h-9 rounded-full border px-3 text-[10.5px] font-semibold ' +
                    (filter === id
                      ? 'border-brand bg-brand-soft text-brand'
                      : 'border-line bg-white text-[#526077] hover:bg-subtle')
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <div className="mt-3.5 grid gap-3.5 xl:grid-cols-[minmax(0,1fr)_250px] xl:items-start">
          <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div>
                <h3 className="text-[14px] font-semibold text-ink">Class materials</h3>
                <p className="mt-0.5 text-[10.5px] text-muted">
                  {filtered.length} {filtered.length === 1 ? 'resource' : 'resources'}
                </p>
              </div>
            </div>

            {filtered.length ? (
              <div>
                {filtered.map((resource) => (
                  <ResourceRow key={resource.id} item={resource} classId={item.id} />
                ))}
              </div>
            ) : (
              <div className="px-5 py-10 text-center">
                <FileText size={24} strokeWidth={1.7} className="mx-auto text-muted" />
                <p className="mt-2 text-[11.5px] font-semibold text-ink">No resources found</p>
                <p className="mt-1 text-[10.8px] text-muted">Try another filter or search.</p>
              </div>
            )}
          </section>

          <aside className="app-panel-enter rounded-panel border border-line bg-surface p-4 shadow-panel xl:sticky xl:top-[84px]">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-muted">Access</p>
            <div className="mt-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10.8px] text-muted">Shared after class</span>
                <span className="text-[13px] font-semibold text-ink">{sharedCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10.8px] text-muted">Present only</span>
                <span className="text-[13px] font-semibold text-ink">{presentOnlyCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10.8px] text-muted">Private</span>
                <span className="text-[13px] font-semibold text-ink">
                  {resources.length - sharedCount - presentOnlyCount}
                </span>
              </div>
            </div>

            <div className="mt-4 border-t border-line pt-3">
              <p className="text-[10.5px] leading-[16px] text-muted">
                Shared resources stay available to students. Present-only material disappears after class.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default ClassResourcesPage
