import { useMemo, useState } from 'react'
import {
  Check,
  EllipsisVertical,
  Eye,
  FileText,
  Lock,
  Plus,
  Presentation,
  Search,
  UsersRound,
} from 'lucide-react'
import { useParams } from 'react-router-dom'
import AppShell from '../components/AppShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { teacherHome } from '../data/teacherHome'
import { resolveClassWorkspace } from '../lib/classWorkspace'

const filters = [
  ['all', 'All'],
  ['pdf', 'PDFs'],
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
    visibilityLabel: 'Class-visible',
    lastUsed: 'Last taught at page 14',
    detail: '42 pages · Added 12 Apr 2025',
  },
  {
    id: 'normalization-slides',
    name: 'Normalization Slides.pptx',
    type: 'slides',
    meta: '5.1 MB · PPTX',
    visibility: 'present-only',
    visibilityLabel: 'Present-only',
    lastUsed: 'Last taught at slide 14',
    detail: '28 slides · Added 20 Apr 2025',
  },
  {
    id: 'er-diagram',
    name: 'ER Diagram (Full).png',
    type: 'image',
    meta: '1.2 MB · PNG',
    visibility: 'class-visible',
    visibilityLabel: 'Class-visible',
    lastUsed: 'Used in last class',
    detail: '1920 × 1080 · Added 18 Apr 2025',
  },
  {
    id: 'sql-reference',
    name: 'SQL Practice Reference',
    type: 'link',
    meta: 'Reference link',
    visibility: 'teacher-private',
    visibilityLabel: 'Teacher-private',
    lastUsed: 'Not presented yet',
    detail: 'Added 21 Apr 2025',
  },
]

function ResourceArtwork({ type, large = false }) {
  const frame = large ? 'h-[220px] w-full' : 'h-[54px] w-[74px]'

  if (type === 'image') {
    return (
      <div className={frame + ' relative overflow-hidden rounded-[9px] border border-line bg-[#F8FBFF]'}>
        <span className="absolute left-[14%] top-[22%] h-[22%] w-[28%] rounded-[3px] border border-brand/40 bg-white" />
        <span className="absolute right-[14%] top-[22%] h-[22%] w-[28%] rounded-[3px] border border-brand/40 bg-white" />
        <span className="absolute bottom-[17%] left-1/2 h-[22%] w-[30%] -translate-x-1/2 rounded-[3px] border border-brand/40 bg-white" />
        <span className="absolute left-[42%] top-[33%] h-px w-[16%] bg-brand/40" />
        <span className="absolute left-1/2 top-[44%] h-[39%] w-px -translate-x-1/2 bg-brand/40" />
      </div>
    )
  }

  if (type === 'link') {
    return (
      <div className={frame + ' grid place-items-center rounded-[9px] border border-line bg-[#F7F9FF]'}>
        <span className="text-[20px] text-brand" aria-hidden="true">↗</span>
      </div>
    )
  }

  const slide = type === 'slides'
  return (
    <div className={frame + ' overflow-hidden rounded-[9px] border border-line ' + (slide ? 'bg-[#FFF7F2]' : 'bg-[#FFF8F7]')}>
      <div className={large ? 'mx-auto mt-7 w-[74%] rounded-[8px] border border-line bg-white p-5 shadow-sm' : 'm-2 rounded-[6px] border border-line bg-white p-1.5'}>
        <div className={'text-[8px] font-semibold ' + (slide ? 'text-[#E0561B]' : 'text-ink')}>
          {slide ? '2.3 Normalization' : 'Database Notes'}
        </div>
        <div className="mt-2 h-1.5 w-4/5 rounded-full bg-line" />
        <div className="mt-1 h-1.5 w-full rounded-full bg-subtle" />
        <div className="mt-1 h-1.5 w-3/4 rounded-full bg-subtle" />
      </div>
    </div>
  )
}

function VisibilityBadge({ item }) {
  const config = {
    'teacher-private': [Lock, 'bg-[#F2F4F7] text-[#596579]'],
    'present-only': [Eye, 'bg-attention-soft text-attention-strong'],
    'class-visible': [UsersRound, 'bg-success-soft text-success-strong'],
  }
  const [Icon, className] = config[item.visibility] || config['class-visible']

  return (
    <span className={'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-semibold ' + className}>
      <Icon size={12} strokeWidth={1.9} aria-hidden="true" />
      {item.visibilityLabel}
    </span>
  )
}

function ResourceRow({ item, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      className={
        'ui-transition focus-ring grid w-full grid-cols-[74px_minmax(0,1fr)_auto] items-center gap-3 rounded-row border px-3 py-2.5 text-left ' +
        (selected ? 'border-brand/30 bg-brand-soft/40' : 'border-line bg-surface hover:bg-subtle')
      }
    >
      <ResourceArtwork type={item.type} />

      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="truncate text-[12.5px] font-semibold text-ink">{item.name}</span>
          {selected ? (
            <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-brand text-white">
              <Check size={11} strokeWidth={2.2} aria-hidden="true" />
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block text-[10px] text-muted">{item.meta}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-2">
          <VisibilityBadge item={item} />
          <span className="text-[9.5px] text-muted">{item.lastUsed}</span>
        </span>
      </span>

      <span className="flex items-center gap-1.5">
        <span className="hidden h-8 items-center rounded-control border border-line px-3 text-[10.5px] font-semibold text-brand sm:inline-flex">
          Open
        </span>
        <span className="hidden h-8 items-center gap-1.5 rounded-control bg-brand px-3 text-[10.5px] font-semibold text-white md:inline-flex">
          <Presentation size={14} strokeWidth={1.9} aria-hidden="true" />
          Present
        </span>
        <span className="grid h-8 w-8 place-items-center text-muted">
          <EllipsisVertical size={16} strokeWidth={1.8} aria-hidden="true" />
        </span>
      </span>
    </button>
  )
}

function PreviewPanel({ item }) {
  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel xl:sticky xl:top-[84px]">
      <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">Selected resource</p>
      <h2 className="mt-1 truncate text-[16px] font-semibold text-ink">{item.name}</h2>
      <p className="mt-0.5 text-[10.5px] text-muted">{item.meta}</p>

      <div className="mt-4">
        <ResourceArtwork type={item.type} large />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" className="focus-ring h-10 rounded-control border border-line text-[11.5px] font-semibold text-brand hover:bg-subtle">
          Open
        </button>
        <button type="button" className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-brand text-[11.5px] font-semibold text-white hover:bg-brand-strong">
          <Presentation size={15} strokeWidth={1.9} aria-hidden="true" />
          Present
        </button>
      </div>

      <div className="mt-4 rounded-row border border-line bg-[#FCFDFE] p-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.045em] text-muted">Teaching context</p>
        <p className="mt-1.5 text-[11px] font-semibold text-ink">{item.lastUsed}</p>
        <p className="mt-1 text-[10px] text-muted">{item.detail}</p>
      </div>

      <div className="mt-4">
        <p className="text-[10.5px] font-semibold text-ink">Visibility</p>
        <div className="mt-2"><VisibilityBadge item={item} /></div>
        <p className="mt-2 text-[9.8px] leading-[15px] text-muted">
          {item.visibility === 'teacher-private'
            ? 'Only you can see this resource until you change its visibility.'
            : item.visibility === 'present-only'
              ? 'Students can see it while you present, but it is not available afterward.'
              : 'Students can open this material from the class after it is shared.'}
        </p>
      </div>
    </section>
  )
}

function ClassResourcesPage() {
  const { classId } = useParams()
  const item = resolveClassWorkspace(classId)
  const resources = item.resources?.length
    ? fallbackResources.map((preset) => {
        const source = item.resources.find((resource) => resource.id === preset.id)
        return source ? { ...preset, ...source, meta: preset.meta } : preset
      })
    : fallbackResources

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(resources[0].id)

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return resources.filter((resource) => {
      const typeMatch = filter === 'all' || resource.type === filter
      const textMatch = !term || (resource.name + ' ' + resource.meta + ' ' + resource.lastUsed).toLowerCase().includes(term)
      return typeMatch && textMatch
    })
  }, [resources, query, filter])

  const selected = resources.find((resource) => resource.id === selectedId) || resources[0]

  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      <ClassWorkspaceHeader item={item} />

      <div className="mx-auto max-w-[1500px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[21px] font-semibold tracking-[-0.025em] text-ink">Resources</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">
              Open, present and control access to material used in this class.
            </p>
          </div>

          <div className="flex gap-2">
            <button type="button" className="focus-ring inline-flex h-10 items-center gap-2 rounded-control border border-line bg-surface px-4 text-[11.5px] font-semibold text-brand hover:bg-subtle">
              <Presentation size={15} strokeWidth={1.9} aria-hidden="true" />
              Present selected
            </button>
            <button type="button" className="focus-ring inline-flex h-10 items-center gap-2 rounded-control bg-brand px-4 text-[11.5px] font-semibold text-white hover:bg-brand-strong">
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              Add Resource
            </button>
          </div>
        </div>

        <section className="mt-4 rounded-panel border border-line bg-surface p-3 shadow-panel">
          <div className="grid gap-3 xl:grid-cols-[minmax(280px,1fr)_auto] xl:items-center">
            <label className="relative">
              <Search size={17} strokeWidth={1.8} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search class resources…"
                className="focus-ring h-10 w-full rounded-control border border-line pl-10 pr-4 text-[11.5px] outline-none placeholder:text-muted"
              />
            </label>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Resource filters">
              {filters.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  aria-pressed={filter === id}
                  className={
                    'focus-ring h-9 rounded-full border px-3.5 text-[10.5px] font-semibold ' +
                    (filter === id ? 'border-brand bg-brand-soft text-brand' : 'border-line text-[#4A5870] hover:bg-subtle')
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <div className="mt-4 grid gap-3.5 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,.72fr)] xl:items-start">
          <section className="rounded-panel border border-line bg-surface p-3 shadow-panel">
            <div className="px-1 pb-2">
              <h3 className="text-[14px] font-semibold text-ink">Class materials</h3>
              <p className="mt-0.5 text-[10px] text-muted">{filtered.length} resources</p>
            </div>

            <div className="space-y-2">
              {filtered.length ? (
                filtered.map((resource) => (
                  <ResourceRow
                    key={resource.id}
                    item={resource}
                    selected={selected.id === resource.id}
                    onSelect={setSelectedId}
                  />
                ))
              ) : (
                <div className="rounded-row border border-dashed border-line-strong bg-subtle px-5 py-10 text-center">
                  <FileText size={24} strokeWidth={1.7} className="mx-auto text-muted" aria-hidden="true" />
                  <p className="mt-2 text-[12px] font-semibold text-ink">No resources match this view.</p>
                  <p className="mt-1 text-[10.5px] text-muted">Try another file type or search term.</p>
                </div>
              )}
            </div>
          </section>

          <PreviewPanel item={selected} />
        </div>
      </div>
    </AppShell>
  )
}

export default ClassResourcesPage
