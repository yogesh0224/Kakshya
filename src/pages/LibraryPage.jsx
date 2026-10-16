import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Clock3,
  FileImage,
  FileText,
  Link2,
  Plus,
  Presentation,
  Search,
  Share2,
  UsersRound,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { classesPage } from '../data/classesPage'
import { libraryData } from '../data/libraryData'
import { getCreatedClasses } from '../lib/localClasses'
import { getLibraryResources, recentUseRank, saveLibraryResources } from '../lib/localLibrary'
import { getAuthSession } from '../lib/localAuth'
import { getTeachingClassIds } from '../lib/localMemberships'
import { shareResourceWithClass } from '../lib/localClassResources'
import { createClassResource } from '../lib/classResourcesApi'
import { fetchLibraryAssets, uploadLibraryAsset } from '../lib/libraryAssetsApi'
import { sortLibraryResources, validateLibraryUpload } from '../lib/resourceManagement'

const filters = [
  ['all', 'All'],
  ['recent', 'Recent'],
  ['pdf', 'PDFs'],
  ['slides', 'Slides'],
  ['image', 'Images'],
  ['link', 'Links'],
  ['live', 'Used live'],
]

function resolveTeachingClass(classId) {
  return [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId) || null
}

function ResourceIcon({ type }) {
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
    <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-[11px] ' + tone}>
      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

function TypeBadge({ item }) {
  return (
    <span className="inline-flex rounded-full bg-[#F2F4F7] px-2.5 py-1 ui-meta font-semibold text-[#526077]">
      {item.typeLabel}
    </span>
  )
}

function ShareMenu({ item, teachingClasses, onShare, onClose, sharingClassId = '' }) {
  const available = teachingClasses.filter((classItem) => !item.classes.includes(classItem.title))

  return (
    <div className="app-panel-enter mt-3 rounded-row border border-brand/20 bg-brand-soft/35 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="ui-label text-ink">Share to a teaching class</p>
          <p className="mt-0.5 ui-meta text-muted">
            The resource stays in My Library and can be reused elsewhere.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sharing menu"
          className="ui-icon-button focus-ring rounded-control text-muted hover:bg-white"
        >
          <X size={16} strokeWidth={1.8} />
        </button>
      </div>

      {available.length ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {available.map((classItem) => (
            <button
              key={classItem.id}
              type="button"
              onClick={() => onShare(classItem)}
              disabled={Boolean(sharingClassId)}
              className="focus-ring flex min-h-[44px] items-center justify-between rounded-control border border-line bg-white px-3 text-left ui-label text-[#42516A] hover:border-brand/25 hover:bg-brand-soft disabled:cursor-wait disabled:opacity-50"
            >
              <span className="truncate">{classItem.title}</span>
              <Plus size={14} strokeWidth={2} className="shrink-0 text-brand" />
            </button>
          ))}
        </div>
      ) : (
        <div className="mt-3 rounded-control border border-dashed border-line bg-white px-3 py-3">
          <p className="ui-meta text-muted">
            {teachingClasses.length
              ? 'This resource is already shared with all of your teaching classes.'
              : 'Create a teaching class before sharing resources.'}
          </p>
          {!teachingClasses.length ? (
            <Link to="/classes/new" className="focus-ring mt-2 inline-flex rounded-[6px] ui-label text-brand hover:underline">
              Create class
            </Link>
          ) : null}
        </div>
      )}
    </div>
  )
}

function ResourceRow({ item, shareOpen, teachingClasses, onToggleShare, onShare, sharingClassId }) {
  return (
    <div className="border-b border-line px-4 py-4 last:border-b-0">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px_minmax(210px,.85fr)_auto] sm:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <ResourceIcon type={item.type} />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="truncate text-[14px] font-semibold tracking-[-0.01em] text-ink">{item.name}</h3>
              <TypeBadge item={item} />
            </div>
            <p className="mt-0.5 truncate ui-meta text-muted">
              {item.subject} · {item.size}
            </p>
          </div>
        </div>

        <div className="ml-[56px] min-w-0 sm:ml-0">
          <p className="truncate ui-label text-[#42516A]">{item.lastUsed}</p>
          <p className="mt-0.5 ui-meta text-muted">Last used</p>
        </div>

        <div className="ml-[56px] min-w-0 sm:ml-0">
          <p className="flex items-center gap-1.5 ui-label text-[#42516A]">
            <UsersRound size={14} strokeWidth={1.8} className="shrink-0 text-muted" />
            {item.classes.length
              ? item.classes.length + (item.classes.length === 1 ? ' class' : ' classes')
              : 'Not shared yet'}
          </p>
          {item.classes.length ? (
            <p className="mt-0.5 truncate ui-meta text-muted">{item.classes.join(', ')}</p>
          ) : (
            <p className="mt-0.5 ui-meta text-muted">Available only in your Library</p>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleShare}
          aria-expanded={shareOpen}
          className={
            'ui-control ui-control-sm ui-button focus-ring ml-[56px] sm:ml-0 ' +
            (shareOpen
              ? 'border-brand bg-brand-soft text-brand'
              : 'bg-white text-brand hover:bg-brand-soft')
          }
        >
          <Share2 size={14.5} strokeWidth={1.8} />
          Share
        </button>
      </div>

      {shareOpen ? (
        <ShareMenu
          item={item}
          teachingClasses={teachingClasses}
          onShare={onShare}
          onClose={onToggleShare}
          sharingClassId={sharingClassId}
        />
      ) : null}
    </div>
  )
}

function AddLinkModal({ open, title, url, setTitle, setUrl, onClose, onAdd }) {
  if (!open) return null

  return (
    <div className="live-overlay-enter fixed inset-0 z-[80] grid place-items-center bg-[#0D1730]/25 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-link-title"
        className="live-sheet-enter w-full max-w-[460px] rounded-panel border border-line bg-surface p-5 shadow-[0_20px_60px_rgba(13,23,48,0.16)]"
      >
        <p className="ui-label text-muted">Library resource</p>
        <h2 id="add-link-title" className="mt-1 ui-section-title text-ink">Add a link</h2>
        <p className="mt-1 ui-body-sm text-muted">Save a web resource so you can reuse it across classes.</p>

        <label className="mt-4 block">
          <span className="ui-field-label">Resource name</span>
          <input
            id="link-title"
            type="text"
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
            id="link-url"
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://"
            className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
          />
        </label>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onAdd}
            disabled={!title.trim() || !url.trim()}
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong disabled:opacity-40"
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
  const [sort, setSort] = useState('recent')
  const [shareId, setShareId] = useState('')
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkTitle, setLinkTitle] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [shareError, setShareError] = useState('')
  const [libraryError, setLibraryError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [sharingKey, setSharingKey] = useState('')

  useEffect(() => {
    if (session?.authSource !== 'django') return undefined

    let active = true
    fetchLibraryAssets().then((result) => {
      if (!active) return
      if (!result.ok) {
        setLibraryError(result.error)
        return
      }

      setLibraryError('')
      setResources((current) => {
        const localLinks = current.filter((item) => !item.serverAsset && item.type === 'link')
        return [...result.assets, ...localLinks]
      })
    })

    return () => {
      active = false
    }
  }, [session?.authSource, session?.userId])

  const teachingClasses = useMemo(
    () =>
      getTeachingClassIds(session?.userId)
        .map(resolveTeachingClass)
        .filter((item) => item && !item.archived),
    [session?.userId],
  )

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

  const visibleResources = useMemo(
    () => sortLibraryResources(filtered, sort),
    [filtered, sort],
  )

  async function handleUpload(event) {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!files.length || uploading) return

    setLibraryError('')
    setUploading(true)
    const errors = []
    const accepted = []
    for (const file of files) {
      const valid = validateLibraryUpload(file)
      if (!valid.ok) {
        errors.push(file.name + ': ' + valid.error)
        continue
      }

      if (session?.authSource === 'django') {
        const result = await uploadLibraryAsset(file)
        if (!result.ok || !result.asset) {
          errors.push(file.name + ': ' + (result.error || 'Upload failed.'))
        } else {
          accepted.push(result.asset)
        }
      } else {
        accepted.push({
          id: 'local-' + Date.now() + '-' + accepted.length,
          name: file.name,
          type: valid.type,
          typeLabel: valid.type === 'slides' ? 'PPTX' : valid.type === 'image' ? 'Image' : 'PDF',
          size: Math.max(file.size / 1024 / 1024, 0.1).toFixed(1) + ' MB',
          subject: 'Unassigned',
          lastUsed: 'Not used yet',
          usedInLive: false,
          classes: [],
          added: 'Today',
          detail: 'Local listing only — upload using a Django account for a persistent file',
        })
      }
    }

    if (accepted.length) {
      setResources((current) => {
        const ids = new Set(accepted.map((asset) => asset.id))
        const next = [...accepted, ...current.filter((item) => !ids.has(item.id))]
        if (session?.authSource !== 'django') {
          saveLibraryResources(next, session?.userId)
        }
        return next
      })
      setShareId(accepted.length === 1 ? accepted[0].id : '')
      setFilter('all')
    }
    setLibraryError(errors.length
      ? errors.length + ' file(s) not added: ' + errors.slice(0, 3).join(' | ') +
        (errors.length > 3 ? ' | and ' + (errors.length - 3) + ' more.' : '')
      : '')
    setUploading(false)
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
    setShareId(linked.id)
    setFilter('all')
    setLinkTitle('')
    setLinkUrl('')
    setLinkOpen(false)
  }

  async function shareResourceToClass(resourceId, classItem) {
    const resource = resources.find((item) => item.id === resourceId)
    if (!resource || !classItem?.id) return

    setShareError('')
    const key = resourceId + ':' + classItem.id
    setSharingKey(key)

    const result = classItem.serverBacked
      ? await createClassResource(classItem.id, resource, 'class-visible')
      : shareResourceWithClass(classItem.id, resource, 'class-visible')

    setSharingKey('')
    if (!result.ok) {
      setShareError(result.error || 'Could not share this resource.')
      return
    }

    setResources((current) => {
      const next = current.map((item) =>
        item.id === resourceId && !item.classes.includes(classItem.title)
          ? { ...item, classes: [...item.classes, classItem.title] }
          : item,
      )
      if (!resource.serverAsset) {
        saveLibraryResources(
          next.filter((item) => !item.serverAsset),
          session?.userId,
        )
      }
      return next
    })
    setShareId('')
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-wide ui-page">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-muted">Teaching</p>
            <h1 className="mt-1 ui-page-title text-ink">My Library</h1>
            <p className="mt-1 ui-body text-muted">
              Keep reusable teaching resources here, then share them into any class you teach.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setLinkOpen(true)}
              className="ui-control ui-control-md ui-button focus-ring bg-white text-brand hover:bg-brand-soft"
            >
              <Link2 size={15.5} strokeWidth={1.8} />
              Add link
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-wait disabled:opacity-55"
            >
              <Plus size={16} strokeWidth={2} />
              {uploading ? 'Uploading files…' : 'Upload files'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.pptx,.png,.jpg,.jpeg,.webp"
              multiple
              onChange={handleUpload}
              className="hidden"
            />
          </div>
        </div>

        <p className="mt-2 text-[12px] text-muted">
          Upload multiple PDF, PPTX, PNG, JPG or WebP files. Legacy .ppt files cannot be previewed.
        </p>
        {shareError || libraryError ? (
          <div role="alert" className="mt-4 rounded-row border border-danger/20 bg-danger-soft px-3 py-2.5 ui-body-sm text-danger">
            {shareError || libraryError}
          </div>
        ) : null}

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
                placeholder="Search resources, subjects, or classes"
                className="ui-control ui-control-md ui-control-leading focus-ring w-full placeholder:text-muted"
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

        <section className="mt-3.5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-line px-4">
            <div>
              <h2 className="ui-panel-title text-ink">Your resources</h2>
              <p className="mt-0.5 ui-meta text-muted">
                {visibleResources.length} {visibleResources.length === 1 ? 'resource' : 'resources'}
              </p>
            </div>
            <label className="flex items-center gap-2 text-[12px] font-medium text-muted">
              <Clock3 size={14} strokeWidth={1.8} aria-hidden="true" />
              Sort by
              <select value={sort} onChange={(event) => setSort(event.target.value)}
                className="ui-control ui-control-sm focus-ring bg-white text-ink">
                <option value="recent">Recently used</option>
                <option value="added">Newest uploaded</option>
                <option value="name">Name A–Z</option>
                <option value="type">File type</option>
              </select>
            </label>
          </div>

          {visibleResources.length ? (
            <div>
              {visibleResources.map((item) => (
                <ResourceRow
                  key={item.id}
                  item={item}
                  shareOpen={shareId === item.id}
                  teachingClasses={teachingClasses}
                  onToggleShare={() => setShareId((current) => current === item.id ? '' : item.id)}
                  onShare={(classItem) => shareResourceToClass(item.id, classItem)}
                  sharingClassId={sharingKey.startsWith(item.id + ':') ? sharingKey.slice(item.id.length + 1) : ''}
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
              <p className="mx-auto mt-1.5 max-w-[430px] ui-body-sm text-muted">
                {resources.length
                  ? 'Try another search or filter.'
                  : 'Upload a teaching resource or add a link to start building reusable class material.'}
              </p>
              {!resources.length ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="ui-control ui-control-md ui-button focus-ring mt-4 border-brand bg-brand text-white hover:bg-brand-strong"
                >
                  <Plus size={16} strokeWidth={2} />
                  Upload first resource
                </button>
              ) : null}
            </div>
          )}
        </section>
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
