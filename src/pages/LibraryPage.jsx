import { useMemo, useRef, useState } from 'react'
import {
  Check,
  Clock3,
  EllipsisVertical,
  Eye,
  FileText,
  Link2,
  Plus,
  Presentation,
  Search,
  UsersRound,
} from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import { libraryData } from '../data/libraryData'
import { getLibraryResources, recentUseRank, saveLibraryResources } from '../lib/localLibrary'
import { getAuthSession } from '../lib/localAuth'

const filters = [
  ['all', 'All'],
  ['recent', 'Recent'],
  ['pdf', 'PDFs'],
  ['slides', 'Slides'],
  ['image', 'Images'],
  ['link', 'Links'],
  ['live', 'Used in live class'],
]

function ResourceArtwork({ type, large = false }) {
  const frame = large ? 'h-[190px] w-full' : 'h-[76px] w-[104px]'

  if (type === 'image') {
    return (
      <div className={frame + ' relative overflow-hidden rounded-[10px] border border-line bg-[#F8FBFF]'}>
        <span className="absolute left-[13%] top-[20%] h-[24%] w-[28%] rounded-[4px] border border-brand/40 bg-white" />
        <span className="absolute right-[13%] top-[20%] h-[24%] w-[28%] rounded-[4px] border border-brand/40 bg-white" />
        <span className="absolute bottom-[15%] left-1/2 h-[25%] w-[32%] -translate-x-1/2 rounded-[4px] border border-brand/40 bg-white" />
        <span className="absolute left-[41%] top-[32%] h-px w-[18%] bg-brand/40" />
        <span className="absolute left-1/2 top-[44%] h-[41%] w-px -translate-x-1/2 bg-brand/40" />
      </div>
    )
  }

  if (type === 'link') {
    return (
      <div className={frame + ' grid place-items-center rounded-[10px] border border-line bg-[#F7F9FF]'}>
        <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-soft text-brand">
          <Link2 size={19} strokeWidth={1.9} aria-hidden="true" />
        </span>
      </div>
    )
  }

  const slides = type === 'slides'
  return (
    <div className={frame + ' overflow-hidden rounded-[10px] border border-line ' + (slides ? 'bg-[#FFF7F2]' : 'bg-[#FFF9F8]')}>
      <div className={large ? 'mx-auto mt-6 w-[76%] rounded-[9px] border border-line bg-white p-5 shadow-sm' : 'm-2.5 rounded-[7px] border border-line bg-white p-2'}>
        <div className={'text-[10.5px] font-semibold ' + (slides ? 'text-[#E0561B]' : 'text-ink')}>
          {slides ? 'Teaching Slides' : 'Lecture Notes'}
        </div>
        <div className="mt-2 h-1.5 w-4/5 rounded-full bg-line" />
        <div className="mt-1 h-1.5 w-full rounded-full bg-subtle" />
        <div className="mt-1 h-1.5 w-3/4 rounded-full bg-subtle" />
        <div className={'mt-3 rounded-[4px] px-2 py-1 text-[10.5px] font-semibold ' + (slides ? 'bg-[#FFF0E6] text-[#E0561B]' : 'bg-brand-soft text-brand')}>
          {slides ? 'Presentation' : 'Study material'}
        </div>
      </div>
    </div>
  )
}

function TypeBadge({ typeLabel }) {
  return (
    <span className="rounded-full bg-[#F2F4F7] px-2 py-1 text-[10.5px] font-semibold text-[#596579]">
      {typeLabel}
    </span>
  )
}

function ResourceCard({ item, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      className={
        'ui-transition focus-ring flex min-h-[128px] w-full gap-3 rounded-row border p-3 text-left ' +
        (selected
          ? 'border-brand/30 bg-brand-soft/40'
          : 'border-line bg-surface hover:border-brand/20 hover:bg-subtle')
      }
    >
      <ResourceArtwork type={item.type} />

      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block truncate text-[12.5px] font-semibold leading-5 text-ink">{item.name}</span>
            <span className="mt-0.5 block truncate text-[11px] leading-4 text-muted">{item.subject}</span>
          </span>
          <TypeBadge typeLabel={item.typeLabel} />
        </span>

        <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-muted">
          <span>{item.size}</span>
          <span>·</span>
          <span>{item.lastUsed}</span>
        </span>

        <span className="mt-2 flex items-center gap-1.5 text-[10.5px] text-[#506079]">
          <UsersRound size={12.5} strokeWidth={1.8} aria-hidden="true" />
          {item.classes.length
            ? 'Used in ' + item.classes.length + (item.classes.length === 1 ? ' class' : ' classes')
            : 'Not shared to a class yet'}
        </span>
      </span>
    </button>
  )
}

function ClassesUsing({ classes }) {
  if (!classes.length) {
    return (
      <div className="rounded-control border border-dashed border-line-strong bg-subtle px-3 py-3 text-[11px] text-muted">
        This resource is not currently attached to a class.
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {classes.map((className, index) => (
        <div key={className} className="flex items-center gap-2.5 rounded-control border border-line bg-[#FCFDFE] px-3 py-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
            <span className="text-[11px] font-semibold">{index + 1}</span>
          </span>
          <span className="min-w-0 flex-1 truncate text-[10.8px] font-semibold text-ink">{className}</span>
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-success-strong">
            <Check size={12} strokeWidth={2} aria-hidden="true" />
            Shared
          </span>
        </div>
      ))}
    </div>
  )
}

function PreviewPanel({ item, shareOpen, setShareOpen, onShareClass }) {
  if (!item) {
    return (
      <section className="rounded-panel border border-line bg-surface p-5 shadow-panel xl:sticky xl:top-[84px]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted">My Library</p>
        <h2 className="mt-1 text-[15px] font-semibold text-ink">No resource selected</h2>
        <p className="mt-1 text-[10.5px] leading-5 text-muted">
          Upload a teaching resource or add a link. Resources you own will stay separate from materials shared with you as a learner.
        </p>
      </section>
    )
  }

  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel xl:sticky xl:top-[84px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted">Selected resource</p>
          <h2 className="mt-1 truncate text-[16px] font-semibold leading-6 text-ink">{item.name}</h2>
          <p className="mt-0.5 text-[10.5px] text-muted">{item.size} · {item.typeLabel}</p>
        </div>
        <button
          type="button"
          aria-label="More resource actions"
          className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-control text-muted hover:bg-subtle"
        >
          <EllipsisVertical size={17} strokeWidth={1.8} />
        </button>
      </div>

      <div className="mt-4">
        <ResourceArtwork type={item.type} large />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control border border-line text-[11.5px] font-semibold text-brand hover:bg-subtle"
        >
          <Eye size={15} strokeWidth={1.9} aria-hidden="true" />
          Open
        </button>
        <button
          type="button"
          className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-brand text-[11.5px] font-semibold text-white hover:bg-brand-strong"
        >
          <Presentation size={15} strokeWidth={1.9} aria-hidden="true" />
          Present
        </button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 rounded-row border border-line bg-[#FCFDFE] p-3">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-muted">Last used</p>
          <p className="mt-1 text-[10.5px] font-semibold text-ink">{item.lastUsed}</p>
        </div>
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-muted">Added</p>
          <p className="mt-1 text-[10.5px] font-semibold text-ink">{item.added}</p>
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-[11.5px] font-semibold text-ink">Classes using this resource</h3>
            <p className="mt-0.5 text-[10.5px] text-muted">Reuse one resource across multiple classes.</p>
          </div>
          <button
            type="button"
            onClick={() => setShareOpen((value) => !value)}
            className="focus-ring shrink-0 rounded-[7px] px-2 py-1 text-[11px] font-semibold text-brand hover:bg-brand-soft"
          >
            Share
          </button>
        </div>

        <div className="mt-2.5">
          <ClassesUsing classes={item.classes} />
        </div>

        {shareOpen ? (
          <div className="mt-2.5 rounded-control border border-brand/20 bg-brand-soft/40 p-2.5">
            <p className="text-[11px] font-semibold text-ink">Share to another class</p>
            <div className="mt-2 space-y-1.5">
              {['C Programming Tuition', 'Web Tech Revision', 'Data Structures Lab']
                .filter((className) => !item.classes.includes(className))
                .slice(0, 3)
                .map((className) => (
                  <button
                    key={className}
                    type="button"
                    onClick={() => onShareClass(className)}
                    className="focus-ring flex h-8 w-full items-center justify-between rounded-[7px] bg-surface px-2.5 text-left text-[11px] font-medium text-[#42516A] hover:bg-subtle"
                  >
                    <span className="truncate">{className}</span>
                    <Plus size={13} strokeWidth={2} className="text-brand" aria-hidden="true" />
                  </button>
                ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}


function AddLinkModal({ open, title, url, setTitle, setUrl, onClose, onAdd }) {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-[#0D1730]/25 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-link-title"
        className="w-full max-w-[460px] rounded-panel border border-line bg-surface p-4 shadow-[0_20px_60px_rgba(13,23,48,0.16)]"
      >
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted">Library resource</p>
          <h2 id="add-link-title" className="mt-1 text-[18px] font-semibold text-ink">Add Link</h2>
          <p className="mt-1 text-[10.5px] leading-4 text-muted">Save a web resource so you can reuse it across classes.</p>
        </div>

        <div className="mt-4">
          <label htmlFor="link-title" className="mb-1.5 block text-[11px] font-semibold text-ink">Resource name</label>
          <input
            id="link-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. SQL Practice Playground"
            className="focus-ring h-10 w-full rounded-control border border-line px-3 text-[11.5px] outline-none placeholder:text-muted"
            autoFocus
          />
        </div>

        <div className="mt-3">
          <label htmlFor="link-url" className="mb-1.5 block text-[11px] font-semibold text-ink">URL</label>
          <input
            id="link-url"
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://"
            className="focus-ring h-10 w-full rounded-control border border-line px-3 text-[11.5px] outline-none placeholder:text-muted"
          />
        </div>

        <div className="mt-4 grid grid-cols-[1fr_120px] gap-2">
          <button
            type="button"
            onClick={onAdd}
            className="focus-ring h-10 rounded-control bg-brand text-[11.5px] font-semibold text-white hover:bg-brand-strong"
          >
            Add to Library
          </button>
          <button
            type="button"
            onClick={onClose}
            className="focus-ring h-10 rounded-control border border-line text-[11.5px] font-semibold text-[#42516A] hover:bg-subtle"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

function LibraryPage() {
  const fileInputRef = useRef(null)
  const session = getAuthSession()
  const [resources, setResources] = useState(() => getLibraryResources(libraryData.resources, session?.userId))
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(() => getLibraryResources(libraryData.resources, session?.userId)[0]?.id || '')
  const [shareOpen, setShareOpen] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkTitle, setLinkTitle] = useState('')
  const [linkUrl, setLinkUrl] = useState('')

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()

    return resources
      .filter((item) => {
        const typeMatch =
          filter === 'all' ||
          (filter === 'recent' && recentUseRank(item) < 999) ||
          (filter === 'live' && item.usedInLive) ||
          item.type === filter

        const textMatch =
          !term ||
          [item.name, item.subject, item.typeLabel, item.lastUsed, ...item.classes]
            .join(' ')
            .toLowerCase()
            .includes(term)

        return typeMatch && textMatch
      })
      .sort((a, b) => recentUseRank(a) - recentUseRank(b))
  }, [resources, query, filter])

  const selected = filtered.find((item) => item.id === selectedId) || filtered[0] || resources.find((item) => item.id === selectedId) || resources[0]

  function handleUpload(event) {
    const file = event.target.files?.[0]
    if (!file) return

    const extension = file.name.split('.').pop()?.toLowerCase()
    const type = ['ppt', 'pptx'].includes(extension)
      ? 'slides'
      : ['png', 'jpg', 'jpeg', 'webp'].includes(extension)
        ? 'image'
        : 'pdf'

    const typeLabel = type === 'slides' ? 'PPTX' : type === 'image' ? 'Image' : 'PDF'
    const uploaded = {
      id: 'local-' + Date.now(),
      name: file.name,
      type,
      typeLabel,
      size: file.size ? Math.max(file.size / 1024 / 1024, 0.1).toFixed(1) + ' MB' : 'Local file',
      subject: 'Unassigned',
      lastUsed: 'Not used yet',
      usedInLive: false,
      classes: [],
      added: 'Today',
      detail: 'New upload',
    }

    setResources((current) => {
      const next = [uploaded, ...current]
      saveLibraryResources(next, session?.userId)
      return next
    })
    setSelectedId(uploaded.id)
    setFilter('all')
    event.target.value = ''
  }


  function handleAddLink() {
    const name = linkTitle.trim()
    const url = linkUrl.trim()

    if (!name || !url) return

    const linked = {
      id: 'link-' + Date.now(),
      name,
      type: 'link',
      typeLabel: 'Link',
      size: 'External',
      subject: 'Unassigned',
      lastUsed: 'Not presented yet',
      usedInLive: false,
      classes: [],
      added: 'Today',
      detail: url,
    }

    setResources((current) => {
      const next = [linked, ...current]
      saveLibraryResources(next, session?.userId)
      return next
    })
    setSelectedId(linked.id)
    setFilter('all')
    setLinkTitle('')
    setLinkUrl('')
    setLinkOpen(false)
  }

  function shareSelectedToClass(className) {
    if (!selected) return
    setResources((current) => {
      const next = current.map((resource) =>
        resource.id === selected.id && !resource.classes.includes(className)
          ? { ...resource, classes: [...resource.classes, className] }
          : resource,
      )
      saveLibraryResources(next, session?.userId)
      return next
    })
    setShareOpen(false)
  }

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-[1500px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11.5px] font-medium text-muted">My teaching resources</p>
            <h1 className="mt-0.5 text-[29px] font-semibold leading-[36px] tracking-[-0.035em] text-ink">My Library</h1>
            <p className="mt-0.5 text-[12.5px] leading-5 text-muted">Resources you own and can reuse across the classes you teach.</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setLinkOpen(true)}
              className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control border border-line bg-surface px-4 text-[11.5px] font-semibold text-brand hover:bg-subtle"
            >
              <Link2 size={15} strokeWidth={1.9} aria-hidden="true" />
              Add Link
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-brand px-4 text-[11.5px] font-semibold text-white shadow-[0_5px_14px_rgba(21,94,239,0.14)] hover:bg-brand-strong"
            >
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              Upload Resource
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.ppt,.pptx,.png,.jpg,.jpeg,.webp"
              onChange={handleUpload}
              className="hidden"
            />
          </div>
        </div>

        <section className="mt-4 rounded-panel border border-line bg-surface p-3 shadow-panel">
          <div className="grid gap-3 xl:grid-cols-[minmax(300px,1fr)_auto] xl:items-center">
            <label className="relative">
              <Search
                size={17}
                strokeWidth={1.8}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search your library…"
                aria-label="Search library"
                className="focus-ring h-10 w-full rounded-control border border-line bg-surface pl-10 pr-4 text-[11.5px] text-ink outline-none placeholder:text-muted hover:border-line-strong"
              />
            </label>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Library filters">
              {filters.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  aria-pressed={filter === id}
                  className={
                    'focus-ring h-9 rounded-full border px-3.5 text-[10.5px] font-semibold ' +
                    (filter === id
                      ? 'border-brand bg-brand-soft text-brand'
                      : 'border-line bg-surface text-[#4A5870] hover:bg-subtle')
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <div className="mt-4 grid gap-3.5 xl:grid-cols-[minmax(0,1.55fr)_minmax(330px,.7fr)] xl:items-start">
          <section className="rounded-panel border border-line bg-surface p-3.5 shadow-panel">
            <div className="flex items-center justify-between gap-3 px-1 pb-3">
              <div>
                <h2 className="text-[14px] font-semibold text-ink">Your resources</h2>
                <p className="mt-0.5 text-[11px] text-muted">{filtered.length} resources</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                <Clock3 size={13.5} strokeWidth={1.8} aria-hidden="true" />
                Recently used first
              </span>
            </div>

            {filtered.length ? (
              <div className="grid gap-2.5 md:grid-cols-2">
                {filtered.map((item) => (
                  <ResourceCard
                    key={item.id}
                    item={item}
                    selected={selected?.id === item.id}
                    onSelect={(id) => {
                      setSelectedId(id)
                      setShareOpen(false)
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-row border border-dashed border-line-strong bg-subtle px-5 py-12 text-center">
                <FileText size={25} strokeWidth={1.7} className="mx-auto text-muted" aria-hidden="true" />
                <p className="mt-2 text-[12px] font-semibold text-ink">{resources.length ? 'No resources match this view.' : 'Your Library is empty.'}</p>
                <p className="mt-1 text-[10.5px] text-muted">{resources.length ? 'Try another filter or upload a new resource.' : 'Upload a teaching resource or add a link to start your reusable Library.'}</p>
              </div>
            )}
          </section>

          <PreviewPanel
            item={selected}
            shareOpen={shareOpen}
            setShareOpen={setShareOpen}
            onShareClass={shareSelectedToClass}
          />
        </div>
      </div>

      <AddLinkModal
        open={linkOpen}
        title={linkTitle}
        url={linkUrl}
        setTitle={setLinkTitle}
        setUrl={setLinkUrl}
        onClose={() => {
          setLinkOpen(false)
          setLinkTitle('')
          setLinkUrl('')
        }}
        onAdd={handleAddLink}
      />
    </WorkspaceShell>
  )
}

export default LibraryPage
