import { useMemo, useRef, useState } from 'react'
import {
  Check,
  Clock3,
  FileImage,
  FileText,
  Link2,
  Plus,
  Presentation,
  Search,
  UsersRound,
} from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import { classesPage } from '../data/classesPage'
import { libraryData } from '../data/libraryData'
import { getCreatedClasses } from '../lib/localClasses'
import { getAuthSession } from '../lib/localAuth'
import { getLibraryResources, recentUseRank, saveLibraryResources } from '../lib/localLibrary'
import { getTeachingClassIds } from '../lib/localMemberships'

const filters = [
  ['all', 'All'],
  ['recent', 'Recent'],
  ['pdf', 'PDF'],
  ['slides', 'Slides'],
  ['image', 'Images'],
  ['link', 'Links'],
]

function resolveTeachingClass(classId) {
  return [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId) || null
}

function typePresentation(type) {
  if (type === 'slides') return { icon: Presentation, label: 'Slides', tone: 'bg-[#FFF0E6] text-[#E0561B]' }
  if (type === 'image') return { icon: FileImage, label: 'Image', tone: 'bg-success-soft text-success-strong' }
  if (type === 'link') return { icon: Link2, label: 'Link', tone: 'bg-secondary-soft text-secondary' }
  return { icon: FileText, label: 'PDF', tone: 'bg-danger-soft text-danger' }
}

function ResourceRow({ item, selected, onSelect }) {
  const type = typePresentation(item.type)
  const Icon = type.icon

  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      aria-pressed={selected}
      className={
        'app-row-interactive focus-ring grid w-full gap-3 border-b border-line px-4 py-3.5 text-left last:border-b-0 sm:grid-cols-[minmax(0,1fr)_130px_140px] sm:items-center ' +
        (selected ? 'bg-brand-soft/35' : 'hover:bg-subtle/60')
      }
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-[11px] ' + type.tone}>
          <Icon size={19} strokeWidth={1.8} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-semibold text-ink">{item.name}</span>
          <span className="mt-0.5 block truncate ui-meta text-muted">{item.subject}</span>
        </span>
      </span>

      <span className="ml-[56px] sm:ml-0">
        <span className="inline-flex rounded-full bg-[#F2F4F7] px-2.5 py-1 ui-meta font-semibold text-[#526077]">
          {item.typeLabel || type.label}
        </span>
      </span>

      <span className="ml-[56px] min-w-0 sm:ml-0">
        <span className="block truncate ui-label text-[#42516A]">{item.lastUsed}</span>
        <span className="mt-0.5 block ui-meta text-muted">
          {item.classes.length
            ? item.classes.length + (item.classes.length === 1 ? ' class' : ' classes')
            : 'Not shared yet'}
        </span>
      </span>
    </button>
  )
}

function SelectedResource({ item, shareTargets, onShareClass }) {
  if (!item) {
    return (
      <section className="app-panel-enter rounded-panel border border-line bg-surface p-5 shadow-panel xl:sticky xl:top-[84px]">
        <span className="grid h-11 w-11 place-items-center rounded-[11px] bg-brand-soft text-brand">
          <FileText size={20} strokeWidth={1.8} />
        </span>
        <h2 className="mt-3 ui-panel-title text-ink">No resource selected</h2>
        <p className="mt-1 ui-body-sm text-muted">
          Upload a file or add a link to start your reusable teaching library.
        </p>
      </section>
    )
  }

  const type = typePresentation(item.type)
  const Icon = type.icon
  const availableTargets = shareTargets.filter((className) => !item.classes.includes(className))

  return (
    <section className="app-panel-enter rounded-panel border border-line bg-surface p-4 shadow-panel xl:sticky xl:top-[84px]">
      <div className="flex items-start gap-3">
        <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-[11px] ' + type.tone}>
          <Icon size={19} strokeWidth={1.8} />
        </span>
        <div className="min-w-0">
          <p className="ui-meta font-semibold text-muted">Selected resource</p>
          <h2 className="mt-0.5 truncate text-[16px] font-semibold tracking-[-0.015em] text-ink">{item.name}</h2>
          <p className="mt-0.5 ui-meta text-muted">{item.size} · {item.typeLabel || type.label}</p>
        </div>
      </div>

      <dl className="mt-4 divide-y divide-line rounded-row border border-line bg-[#FCFDFE] px-3.5">
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="ui-meta text-muted">Subject</dt>
          <dd className="truncate ui-label text-[#34415B]">{item.subject}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="ui-meta text-muted">Last used</dt>
          <dd className="truncate ui-label text-[#34415B]">{item.lastUsed}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-3">
          <dt className="ui-meta text-muted">Added</dt>
          <dd className="ui-label text-[#34415B]">{item.added}</dd>
        </div>
      </dl>

      <div className="mt-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="ui-label text-ink">Shared to classes</h3>
            <p className="mt-0.5 ui-meta text-muted">Reuse the same resource without uploading again.</p>
          </div>
        </div>

        {item.classes.length ? (
          <div className="mt-2.5 space-y-2">
            {item.classes.map((className) => (
              <div key={className} className="flex items-center gap-2.5 rounded-control border border-line bg-[#FCFDFE] px-3 py-2.5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-success-soft text-success">
                  <Check size={13} strokeWidth={2} />
                </span>
                <span className="min-w-0 flex-1 truncate ui-label text-ink">{className}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-2.5 rounded-control border border-dashed border-line px-3 py-3 ui-meta text-muted">
            Not shared to a class yet.
          </div>
        )}

        {availableTargets.length ? (
          <div className="mt-3">
            <p className="ui-meta font-semibold text-muted">Share to</p>
            <div className="mt-2 space-y-1.5">
              {availableTargets.slice(0, 4).map((className) => (
                <button
                  key={className}
                  type="button"
                  onClick={() => onShareClass(className)}
                  className="ui-control ui-control-sm focus-ring flex w-full items-center justify-between bg-white text-left ui-label text-[#42516A] hover:bg-brand-soft hover:text-brand"
                >
                  <span className="truncate">{className}</span>
                  <Plus size={14} strokeWidth={2} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="mt-3 ui-meta text-muted">
            {shareTargets.length ? 'Already shared to all of your teaching classes.' : 'Create a teaching class to share this resource.'}
          </p>
        )}
      </div>
    </section>
  )
}

function AddLinkModal({ open, title, url, setTitle, setUrl, onClose, onAdd }) {
  if (!open) return null

  const ready = Boolean(title.trim() && url.trim())

  return (
    <div className="live-overlay-enter fixed inset-0 z-[80] grid place-items-center bg-[#0D1730]/30 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-link-title"
        className="live-sheet-enter w-full max-w-[460px] rounded-panel border border-line bg-surface p-5 shadow-[0_20px_60px_rgba(13,23,48,0.16)]"
      >
        <p className="ui-label text-muted">Library resource</p>
        <h2 id="add-link-title" className="mt-1 ui-section-title text-ink">Add a link</h2>
        <p className="mt-1 ui-body-sm text-muted">Save a web resource for reuse across teaching classes.</p>

        <label className="mt-4 block">
          <span className="ui-field-label">Resource name</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. SQL Practice Playground"
            className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
            autoFocus
          />
        </label>

        <label className="mt-3 block">
          <span className="ui-field-label">URL</span>
          <input
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://"
            className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
          />
        </label>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
            Cancel
          </button>
          <button
            type="button"
            onClick={onAdd}
            disabled={!ready}
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
          >
            Add to Library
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
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkTitle, setLinkTitle] = useState('')
  const [linkUrl, setLinkUrl] = useState('')

  const teachingClasses = useMemo(
    () =>
      getTeachingClassIds(session?.userId)
        .map((classId) => resolveTeachingClass(classId))
        .filter(Boolean),
    [session?.userId],
  )

  const shareTargets = useMemo(
    () => [...new Set(teachingClasses.map((item) => item.title))],
    [teachingClasses],
  )

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()

    return resources
      .filter((item) => {
        const typeMatch =
          filter === 'all' ||
          (filter === 'recent' && recentUseRank(item) < 999) ||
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

  const selected =
    filtered.find((item) => item.id === selectedId) ||
    filtered[0] ||
    resources.find((item) => item.id === selectedId) ||
    resources[0]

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

    setResources((currentItems) => {
      const next = [uploaded, ...currentItems]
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

    setResources((currentItems) => {
      const next = [linked, ...currentItems]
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

    setResources((currentItems) => {
      const next = currentItems.map((resource) =>
        resource.id === selected.id && !resource.classes.includes(className)
          ? { ...resource, classes: [...resource.classes, className] }
          : resource,
      )
      saveLibraryResources(next, session?.userId)
      return next
    })
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-wide ui-page">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-muted">Teaching resources</p>
            <h1 className="mt-1 ui-page-title text-ink">My Library</h1>
            <p className="mt-1 ui-body text-muted">
              Keep reusable teaching material in one place.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setLinkOpen(true)}
              className="ui-control ui-control-md ui-button focus-ring bg-white text-brand hover:bg-brand-soft"
            >
              <Link2 size={15.5} strokeWidth={1.9} />
              Add link
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
            >
              <Plus size={16} strokeWidth={2} />
              Upload resource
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

        <section className="app-panel-interactive mt-5 rounded-panel border border-line bg-surface p-3.5 shadow-panel">
          <div className="grid gap-3 xl:grid-cols-[minmax(280px,1fr)_auto] xl:items-center">
            <label className="relative">
              <span className="sr-only">Search your library</span>
              <Search
                size={16}
                strokeWidth={1.8}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search resources"
                className="ui-control ui-control-md focus-ring w-full pl-9 placeholder:text-muted"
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
                    'focus-ring rounded-full border px-3 py-2 ui-label transition-colors ' +
                    (filter === id
                      ? 'border-brand bg-brand-soft text-brand'
                      : 'border-line bg-white text-muted hover:bg-subtle hover:text-ink')
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <div className="mt-3.5 grid gap-3.5 xl:grid-cols-[minmax(0,1fr)_330px] xl:items-start">
          <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
            <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-line px-4">
              <div>
                <h2 className="ui-panel-title text-ink">Resources</h2>
                <p className="mt-0.5 ui-meta text-muted">
                  {filtered.length} {filtered.length === 1 ? 'resource' : 'resources'}
                </p>
              </div>
              <span className="hidden items-center gap-1.5 ui-meta text-muted sm:inline-flex">
                <Clock3 size={13.5} strokeWidth={1.8} />
                Recent first
              </span>
            </div>

            {filtered.length ? (
              <div>
                {filtered.map((item) => (
                  <ResourceRow
                    key={item.id}
                    item={item}
                    selected={selected?.id === item.id}
                    onSelect={setSelectedId}
                  />
                ))}
              </div>
            ) : (
              <div className="px-5 py-11 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-[12px] bg-brand-soft text-brand">
                  <FileText size={22} strokeWidth={1.8} />
                </span>
                <h2 className="mt-3 ui-panel-title text-ink">
                  {resources.length ? 'No resources match this view' : 'Your Library is empty'}
                </h2>
                <p className="mx-auto mt-1.5 max-w-[420px] ui-body-sm text-muted">
                  {resources.length
                    ? 'Try another search or filter.'
                    : 'Upload a file or add a link to start building your reusable teaching library.'}
                </p>
              </div>
            )}
          </section>

          <SelectedResource
            item={selected}
            shareTargets={shareTargets}
            onShareClass={shareSelectedToClass}
          />
        </div>
      </main>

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
