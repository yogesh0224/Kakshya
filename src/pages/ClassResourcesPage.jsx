import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Eye,
  FileImage,
  FileText,
  Link2,
  Lock,
  Presentation,
  Plus,
  Pencil,
  ChevronLeft,
  ChevronRight,
  X,
  ZoomIn,
  ZoomOut,
  Search,
  UsersRound,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { deleteServerResource, hydrateClassResources, renameServerClassResource, updateServerResourceVisibility } from '../lib/classResourcesApi'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'
import ClassMaterialComposer from '../components/ClassMaterialComposer'
import ResourceDocumentSurface from '../components/ResourceDocumentSurface'
import { resourceVisibilityOptions, visibilityHint } from '../lib/resourceVisibility'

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
    visibilityLabel: 'Shared with students',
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
    visibilityLabel: 'Shared with students',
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
    <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-[11px] ' + tone}>
      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

function VisibilityBadge({ item }) {
  if (item.visibility === 'teacher-private') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F4F7] px-2.5 py-1 ui-meta font-semibold text-[#526077]">
        <Lock size={12.5} strokeWidth={1.8} />
        Private
      </span>
    )
  }

  if (item.visibility === 'present-only') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-attention-soft px-2.5 py-1 ui-meta font-semibold text-attention-strong">
        <Eye size={12.5} strokeWidth={1.8} />
        Present only
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 ui-meta font-semibold text-success-strong">
      <UsersRound size={12.5} strokeWidth={1.8} />
      Students
    </span>
  )
}

function ResourceRow({ item, classId, canEdit = false, canTeach = true, busy = false, onVisibility, onRemove, onRename, onPreview }) {
  const [manageOpen, setManageOpen] = useState(false)

  return (
    <div className="app-row-interactive border-b border-line px-4 py-4 last:border-b-0 hover:bg-subtle/60">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(140px,.65fr)_130px_auto] sm:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <ResourceGlyph type={item.type} />
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold tracking-[-0.01em] text-ink">{item.name}</p>
            <p className="mt-0.5 truncate ui-meta text-muted">{item.meta}</p>
          </div>
        </div>

        <div className="ml-[56px] min-w-0 sm:ml-0">
          <p className="truncate ui-label text-[#42516A]">{item.lastUsed}</p>
          <p className="mt-0.5 ui-meta text-muted">Last used</p>
        </div>

        <div className="ml-[56px] sm:ml-0">
          <VisibilityBadge item={item} />
        </div>

        <div className="ml-[56px] flex flex-wrap gap-2 sm:ml-0">
          {item.serverBacked && item.type !== 'link' ? (
            <button type="button" onClick={() => onPreview(item)}
              className="ui-control ui-control-sm ui-button focus-ring border-line bg-white text-brand">
              <Eye size={14} aria-hidden="true" /> Preview
            </button>
          ) : null}
          {canTeach ? (
            <Link to={'/classes/' + classId + '/start'}
              className="ui-control ui-control-sm ui-button focus-ring bg-white text-brand hover:bg-brand-soft">
              <Presentation size={14.5} strokeWidth={1.8} /> Use in class
            </Link>
          ) : null}
          {canEdit ? (
            <button type="button" disabled={busy}
              aria-label={'Manage ' + item.name}
              aria-expanded={manageOpen}
              aria-controls={'material-settings-' + item.id}
              onClick={() => setManageOpen((open) => !open)}
              className={'ui-control ui-control-sm ui-button focus-ring border-line bg-white ' +
                (manageOpen ? 'text-brand' : 'text-[#42516A] hover:bg-subtle')}>
              Manage
            </button>
          ) : null}
        </div>
      </div>

      {canEdit && manageOpen ? (
        <div id={'material-settings-' + item.id} role="group"
          aria-label={'Management options for ' + item.name}
          className="mt-3 flex flex-wrap items-end gap-3 rounded-[10px] border border-line bg-[#FAFBFD] p-3">
          <label className="min-w-[180px] flex-1 sm:max-w-[330px]">
            <span className="ui-field-label">Student access</span>
            <select aria-label={'Student visibility for ' + item.name}
              value={item.visibility || 'teacher-private'} disabled={busy}
              onChange={(event) => {
                const requested = event.currentTarget.value
                // Keep the shown access level tied to verified server state.
                // A cancelled confirmation or failed write must not look saved.
                event.currentTarget.value = item.visibility || 'teacher-private'
                onVisibility(item, requested)
              }}
              className="ui-control ui-control-md focus-ring mt-1 w-full border-line bg-white text-ink">
              {resourceVisibilityOptions.map((option) =>
                <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <span className="ui-field-help">{visibilityHint(item.visibility || 'teacher-private')}</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => onRename(item)}
              className="ui-control ui-control-sm ui-button focus-ring border-line bg-white text-ink">
              <Pencil size={13.5} aria-hidden="true" /> Rename
            </button>
            <button type="button" disabled={busy} onClick={() => onRemove(item)}
              className="ui-control ui-control-sm ui-button focus-ring border-line bg-white text-danger">
              {busy ? 'Saving…' : 'Remove from class'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function ClassResourcesPage() {
  const { classId } = useParams()
  const [resourceError, setResourceError] = useState('')
  const [resourceLoading, setResourceLoading] = useState(false)
  const [verifiedClassId, setVerifiedClassId] = useState('')
  const [resourceRetry, setResourceRetry] = useState(0)
  const [composerOpen, setComposerOpen] = useState(false)
  const [busyResourceId, setBusyResourceId] = useState('')
  const busyRef = useRef(false)
  const modalRef = useRef(null)
  const returnFocusRef = useRef(null)
  const [notice, setNotice] = useState('')
  const [editingResource, setEditingResource] = useState(null)
  const [renameName, setRenameName] = useState('')
  const [renameError, setRenameError] = useState('')
  const [previewResource, setPreviewResource] = useState(null)
  const [previewPage, setPreviewPage] = useState(1)
  const [previewPageCount, setPreviewPageCount] = useState(1)
  const [previewPdfZoom, setPreviewPdfZoom] = useState(1)
  const handlePreviewInfo = useCallback((info) => setPreviewPageCount(info.pageCount || 1), [])
  const [, setResourceRevision] = useState(0)
  const item = resolveClassWorkspace(classId)

  useEffect(() => {
    setEditingResource(null)
    setPreviewResource(null)
    setComposerOpen(false)
    setNotice('')
  }, [classId])

  useEffect(() => {
    if (!editingResource && !previewResource) return undefined
    function handleDialogKeys(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (previewResource) setPreviewResource(null)
        else setEditingResource(null)
        return
      }
      if (event.key !== 'Tab') return
      const buttons = [...(modalRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ) || [])].filter((node) => node.getClientRects().length > 0)
      if (!buttons.length) return
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', handleDialogKeys)
    return () => window.removeEventListener('keydown', handleDialogKeys)
  }, [editingResource, previewResource])

  useEffect(() => {
    if (editingResource || previewResource || !returnFocusRef.current) return undefined
    const frame = window.requestAnimationFrame(() => returnFocusRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [editingResource, previewResource])

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassResourceChanges(() => {
      setResourceRevision((current) => current + 1)
    })

    if (item.serverBacked) {
      setResourceLoading(true)
      setResourceError('')
      setVerifiedClassId('')
      hydrateClassResources(classId).then((result) => {
        if (!active) return
        setResourceLoading(false)
        setResourceError(result.ok ? '' : result.error || 'Could not load class resources.')
        if (result.ok) setVerifiedClassId(classId)
      })
    }

    return () => {
      active = false
      unsubscribe()
    }
  }, [classId, item.serverBacked, resourceRetry])
  const resources = (item.serverBacked && (resourceLoading || resourceError || verifiedClassId !== classId))
    ? [] : item.resources?.length
    ? item.resources.map((source) => {
        const preset = fallbackResources.find((resource) => resource.id === source.id)
        return preset
          ? { ...preset, ...source, meta: preset.meta }
          : {
              ...source,
              meta: source.meta || source.type?.toUpperCase() || 'Resource',
              visibility: source.visibility || 'class-visible',
              visibilityLabel: source.visibilityLabel || 'Shared with students',
              lastUsed: source.lastUsed || 'Not presented yet',
            }
      })
    : item.id === 'dbms-tuition'
      ? fallbackResources
      : []

  async function updateVisibility(resource, visibility) {
    if (busyRef.current || visibility === resource.visibility) return
    if (!window.confirm('Change ' + resource.name + ' for ' + item.name + '? ' + visibilityHint(visibility))) return
    busyRef.current = true
    setBusyResourceId(resource.id)
    setResourceError('')
    try {
      const result = await updateServerResourceVisibility(item.id, resource.id, visibility)
      if (!result.ok) setResourceError(result.error || 'Could not update visibility.')
      else setNotice(resource.name + ' visibility updated to ' +
        (resourceVisibilityOptions.find((opt) => opt.value === visibility)?.label || visibility) + '.')
    } finally { busyRef.current = false; setBusyResourceId('') }
  }

  function openRename(resource) {
    returnFocusRef.current = document.activeElement
    setRenameName(resource.name)
    setRenameError('')
    setEditingResource(resource)
  }

  function openPreview(resource) {
    returnFocusRef.current = document.activeElement
    setPreviewPage(1)
    setPreviewPageCount(1)
    setPreviewPdfZoom(1)
    setPreviewResource(resource)
  }

  async function submitRename(event) {
    event.preventDefault()
    if (!editingResource || busyRef.current) return
    busyRef.current = true
    setBusyResourceId(editingResource.id)
    setRenameError('')
    try {
      const result = await renameServerClassResource(item.id, editingResource.id, renameName)
      if (!result.ok) setRenameError(result.error || 'Could not rename this class material.')
      else {
        setNotice('Renamed class material to ' + result.resource.name + '.')
        setEditingResource(null)
      }
    } finally {
      busyRef.current = false
      setBusyResourceId('')
    }
  }

  async function removeResource(resource) {
    if (busyRef.current || !window.confirm('Remove ' + resource.name + ' from this class? The Library file will remain.')) return
    busyRef.current = true
    setBusyResourceId(resource.id)
    setResourceError('')
    try {
      const result = await deleteServerResource(item.id, resource.id)
      if (!result.ok) setResourceError(result.error || 'Could not remove this resource.')
      else setNotice(resource.name + ' removed from this class.')
    } finally { busyRef.current = false; setBusyResourceId('') }
  }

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
  const privateCount = resources.length - sharedCount - presentOnlyCount
  const managedClass = Boolean(item.serverBacked && item.organizationId)
  const materialsVerified = !item.serverBacked || (!resourceLoading && !resourceError && verifiedClassId === classId)

  return (
    <WorkspaceShell>
      <ClassWorkspaceHeader item={item} />

      <main className="app-page-enter ui-container-wide ui-page">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-muted">Class workspace</p>
            <h2 className="mt-1 ui-section-title text-ink">Resources</h2>
            <p className="mt-1 ui-body text-muted">
              Your teaching materials are personal to your account, even when other teachers share this class. Choose what students can access.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {item.serverBacked && item.operationalStatus === 'active' ? (
              <button type="button" onClick={() => setComposerOpen((value) => !value)}
                disabled={!materialsVerified || Boolean(busyResourceId)}
                aria-expanded={composerOpen && materialsVerified} aria-controls="class-resource-composer"
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white">
                <Plus size={16} /> Add class material
              </button>
            ) : null}
            <Link to="/library"
              className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand">
              <FileText size={15.5} /> My Library
            </Link>
          </div>
        </div>

        {managedClass && <section className="mt-4 rounded-xl border border-line bg-white p-4" aria-label="Room board material preparation">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="ui-panel-title text-ink">Prepare for the room board</h3>
              <p className="mt-1 ui-body-sm text-muted">Only your attached presentation or student-shared materials appear during your authorized board turn. Private files stay off the board.</p>
            </div>
            <Link to={'/institution-workspace/' + encodeURIComponent(item.organizationId)}
              className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand">Board access &amp; PIN</Link>
          </div>
          {materialsVerified && <p className="mt-3 ui-body-sm font-semibold text-ink" role="status">
            {presentOnlyCount + sharedCount} {presentOnlyCount + sharedCount === 1 ? 'material' : 'materials'} with board-eligible visibility
          </p>}
          {materialsVerified && presentOnlyCount + sharedCount === 0 && <p className="mt-1 ui-body-sm text-muted">Add a material and choose Present during class, or share it with students if they should also have access.</p>}
          <p className="mt-2 ui-body-sm text-muted">Actual board access still depends on your current class assignment, PIN and room session.</p>
        </section>}
        {composerOpen && materialsVerified && item.serverBacked && item.operationalStatus === 'active' ? (
          <div id="class-resource-composer">
            <ClassMaterialComposer key={classId} classItem={item} onClose={() => setComposerOpen(false)}
              onAdded={(resource) => {
                setComposerOpen(false)
                setNotice(resource.name + ' added to this class.')
              }} />
          </div>
        ) : null}
        {notice ? <p role="status" className="mt-3 ui-body-sm text-success-strong">{notice}</p> : null}
        {resourceError ? (
          <div role="alert" className="mt-4 rounded-row border border-danger/20 bg-danger-soft px-3 py-2.5 ui-body-sm text-danger">
            {resourceError}
            <button type="button" className="focus-ring ml-2 font-semibold underline"
              onClick={() => setResourceRetry((count) => count + 1)}>Retry resources</button>
          </div>
        ) : null}
        {item.serverBacked && resourceLoading ? <p role="status" className="mt-3 ui-body-sm text-muted">Loading class materials…</p> : null}
        {item.serverBacked && item.operationalStatus !== 'active' ?
          <p role="status" className="mt-3 ui-body-sm text-attention-strong">
            This class is {item.operationalStatus}. Materials cannot be changed right now.
          </p> : null}

        {materialsVerified && <div className="mt-4 flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-success-soft px-3 py-1.5 ui-meta font-semibold text-success-strong">
            <UsersRound size={13.5} strokeWidth={1.8} />
            {sharedCount} shared
          </span>
          <span className="inline-flex items-center gap-2 rounded-full bg-attention-soft px-3 py-1.5 ui-meta font-semibold text-attention-strong">
            <Eye size={13.5} strokeWidth={1.8} />
            {presentOnlyCount} present only
          </span>
          <span className="inline-flex items-center gap-2 rounded-full bg-[#F2F4F7] px-3 py-1.5 ui-meta font-semibold text-[#526077]">
            <Lock size={13.5} strokeWidth={1.8} />
            {privateCount} private
          </span>
        </div>}

        <section className="app-panel-interactive mt-4 rounded-panel border border-line bg-surface p-3.5 shadow-panel">
          <div className="grid gap-3 lg:grid-cols-[minmax(260px,1fr)_auto] lg:items-center">
            <label className="relative block">
              <span className="sr-only">Search class resources</span>
              <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search class resources"
                className="ui-control ui-control-md ui-control-leading focus-ring w-full placeholder:text-muted"
              />
            </label>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter class resources by type">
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
              <h3 className="ui-panel-title text-ink">Class materials</h3>
              <p className="mt-0.5 ui-meta text-muted">
                {filtered.length} {filtered.length === 1 ? 'resource' : 'resources'}
              </p>
            </div>
          </div>

          {item.serverBacked && (resourceLoading || resourceError || verifiedClassId !== classId) ? (
            <div role="status" className="px-5 py-10 ui-body-sm text-muted">
              {resourceError ? 'Class materials could not be verified.' : 'Checking the class materials…'}
            </div>
          ) : filtered.length ? (
            <div>
              {filtered.map((resource) => (
                <ResourceRow key={resource.id} item={resource} classId={item.id}
                  canEdit={materialsVerified && item.serverBacked && item.operationalStatus === 'active'}
                  canTeach={(!item.operationalStatus || item.operationalStatus === 'active') && !(item.serverBacked && item.organizationId)}
                  busy={busyResourceId === resource.id || Boolean(busyResourceId)}
                  onVisibility={updateVisibility} onRemove={removeResource}
                  onRename={openRename} onPreview={openPreview} />
              ))}
            </div>
          ) : (
            <div className="px-5 py-11 text-center">
              <FileText size={24} strokeWidth={1.7} className="mx-auto text-muted" />
              <h3 className="mt-2 ui-panel-title text-ink">No resources found</h3>
              <p className="mt-1 ui-body-sm text-muted">Try another search or file type.</p>
            </div>
          )}
        </section>
        {editingResource ? (
          <div className="fixed inset-0 z-[90] grid place-items-center bg-black/60 px-4">
            <form ref={modalRef} role="dialog" aria-modal="true" aria-label="Rename class material"
              onSubmit={submitRename}
              className="w-full max-w-[480px] rounded-[14px] bg-white p-5 shadow-xl">
              <h3 className="ui-panel-title text-ink">Rename class material</h3>
              <p className="mt-2 ui-body-sm text-muted">
                This changes the class-specific label, not the uploaded file or saved lesson.
              </p>
              <label htmlFor="class-material-rename" className="mt-4 block ui-label text-ink">Material name</label>
              <input id="class-material-rename" autoFocus required maxLength={180}
                disabled={Boolean(busyResourceId)}
                value={renameName} onChange={(event) => setRenameName(event.target.value)}
                className="ui-control ui-control-md focus-ring mt-1 w-full" />
              {renameError ? <p role="alert" className="mt-2 ui-body-sm text-danger">{renameError}</p> : null}
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" onClick={() => setEditingResource(null)}
                  disabled={Boolean(busyResourceId)}
                  className="ui-control ui-control-sm ui-button border-line">Cancel</button>
                <button type="submit" disabled={Boolean(busyResourceId) || !renameName.trim()}
                  className="ui-control ui-control-sm ui-button bg-brand text-white disabled:opacity-40">
                  {busyResourceId ? 'Saving…' : 'Save name'}
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {previewResource ? (
          <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-2 sm:p-5">
            <section ref={modalRef} role="dialog" aria-modal="true" aria-label={'Preview ' + previewResource.name}
              className="flex max-h-[94dvh] w-full max-w-[1024px] flex-col overflow-hidden rounded-[12px] bg-white shadow-xl">
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line p-3 sm:px-5">
                <h3 className="min-w-0 truncate ui-panel-title text-ink">{previewResource.name}</h3>
                <button type="button" autoFocus onClick={() => setPreviewResource(null)}
                  aria-label="Close class material preview" className="focus-ring rounded-[8px] border border-line p-2">
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-auto bg-subtle p-3 sm:p-5">
                <ResourceDocumentSurface key={previewResource.id} resourceId={previewResource.id}
                  resourceName={previewResource.name} resourceKind={previewResource.type}
                  page={previewPage} onDocumentInfo={handlePreviewInfo} pdfZoom={previewPdfZoom} />
              </div>
              <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line p-3">
                <span className="ui-meta text-muted">Preview only — no lesson started</span>
                <div className="flex items-center gap-2">
                  {previewResource.type === 'pdf' ? (
                    <div className="mr-2 flex items-center gap-1 border-r border-line pr-3">
                      <button type="button" disabled={previewPdfZoom <= 0.5}
                        aria-label="Zoom out PDF" title="Zoom out"
                        onClick={() => setPreviewPdfZoom((value) => Math.max(0.5, Math.round((value - 0.25) * 100) / 100))}
                        className="focus-ring rounded-[7px] border border-line p-2 disabled:opacity-40">
                        <ZoomOut size={17} aria-hidden="true" />
                      </button>
                      <button type="button" aria-label="Reset PDF zoom" title="Reset zoom"
                        onClick={() => setPreviewPdfZoom(1)}
                        className="focus-ring min-w-[48px] rounded-[7px] border border-line px-2 py-2 ui-meta tabular-nums">
                        {Math.round(previewPdfZoom * 100)}%
                      </button>
                      <button type="button" disabled={previewPdfZoom >= 2.5}
                        aria-label="Zoom in PDF" title="Zoom in"
                        onClick={() => setPreviewPdfZoom((value) => Math.min(2.5, Math.round((value + 0.25) * 100) / 100))}
                        className="focus-ring rounded-[7px] border border-line p-2 disabled:opacity-40">
                        <ZoomIn size={17} aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                  <button type="button" disabled={previewPage <= 1}
                    aria-label="Previous preview page"
                    onClick={() => setPreviewPage((value) => Math.max(1, value - 1))}
                    className="focus-ring rounded-[7px] border border-line p-2 disabled:opacity-40">
                    <ChevronLeft size={17} aria-hidden="true" />
                  </button>
                  <span className="ui-meta tabular-nums">{previewPage} / {previewPageCount}</span>
                  <button type="button" disabled={previewPage >= previewPageCount}
                    aria-label="Next preview page"
                    onClick={() => setPreviewPage((value) => Math.min(previewPageCount, value + 1))}
                    className="focus-ring rounded-[7px] border border-line p-2 disabled:opacity-40">
                    <ChevronRight size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </main>
    </WorkspaceShell>
  )
}

export default ClassResourcesPage
