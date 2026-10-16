import { useEffect, useMemo, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  FileImage,
  FileText,
  Link2,
  Lock,
  Pencil,
  Presentation,
  X,
  Search,
  UsersRound,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { hydrateClassResources, renameServerClassResource, updateServerResourceVisibility } from '../lib/classResourcesApi'
import ResourceDocumentSurface from '../components/ResourceDocumentSurface'
import { renameLocalClassResource, setClassResourceVisibility } from '../lib/localClassResources'
import { validateResourceName } from '../lib/resourceManagement'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'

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
      Shared
    </span>
  )
}

function MaterialPreviewDialog({ resource, page, total, onPage, onInfo, onClose }) {
  if (!resource) return null
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0D1730]/65 p-3 sm:p-6">
      <section role="dialog" aria-modal="true" aria-labelledby="resource-preview-heading"
        className="flex max-h-[94vh] w-full max-w-[1100px] flex-col overflow-hidden rounded-[14px] bg-surface shadow-[0_24px_70px_rgba(0,0,0,0.35)]">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line p-4">
          <div className="min-w-0">
            <h2 id="resource-preview-heading" className="truncate text-[16px] font-semibold text-ink">{resource.name}</h2>
            <p className="mt-1 text-[12px] text-muted">Preview before you teach · {resource.typeLabel || resource.type}</p>
          </div>
          <button type="button" onClick={onClose} autoFocus aria-label="Close resource preview"
            className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-control border border-line hover:bg-subtle">
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-[#F1F4F9] p-3 sm:p-6">
          <div className="mx-auto w-full max-w-[920px]">
            <ResourceDocumentSurface
              resourceId={resource.id}
              resourceName={resource.name}
              resourceKind={resource.type}
              page={page}
              reading={resource.type === 'image'}
              onDocumentInfo={onInfo}
            />
          </div>
        </div>
        {resource.type === 'pdf' || resource.type === 'slides' ? (
          <div className="flex shrink-0 items-center justify-center gap-4 border-t border-line px-4 py-3">
            <button type="button" onClick={() => onPage(Math.max(1, page - 1))}
              disabled={page <= 1} aria-label="Previous page"
              className="focus-ring grid h-9 w-9 place-items-center rounded-control border border-line disabled:opacity-40">
              <ChevronLeft size={17} aria-hidden="true" />
            </button>
            <span className="min-w-[115px] text-center text-[12px] font-semibold tabular-nums text-ink">
              {resource.type === 'slides' ? 'Slide ' : 'Page '}{page} of {total}
            </span>
            <button type="button" onClick={() => onPage(Math.min(total, page + 1))}
              disabled={page >= total} aria-label="Next page"
              className="focus-ring grid h-9 w-9 place-items-center rounded-control border border-line disabled:opacity-40">
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </section>
    </div>
  )
}

function RenameMaterialDialog({ resource, value, onChange, busy, onClose, onSave }) {
  if (!resource) return null
  return (
    <div className="fixed inset-0 z-[85] grid place-items-center bg-[#0D1730]/60 px-4">
      <form onSubmit={(event) => { event.preventDefault(); onSave() }}
        role="dialog" aria-modal="true" aria-labelledby="rename-material-title"
        className="w-full max-w-[460px] rounded-[14px] bg-white p-5 shadow-[0_24px_70px_rgba(0,0,0,0.3)]">
        <h2 id="rename-material-title" className="text-[18px] font-semibold text-ink">Rename class material</h2>
        <p className="mt-1 text-[12px] leading-5 text-muted">
          Change its label in this class. The original uploaded file and Class Memory links stay unchanged.
        </p>
        <label className="mt-4 block">
          <span className="ui-field-label">Material name</span>
          <input autoFocus required maxLength={180} value={value} onChange={(event) => onChange(event.target.value)}
            className="ui-control ui-control-md focus-ring mt-1 w-full" />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose}
            className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-ink">Cancel</button>
          <button type="submit" disabled={busy || !value.trim()}
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white disabled:opacity-50">
            {busy ? 'Saving…' : 'Save name'}
          </button>
        </div>
      </form>
    </div>
  )
}

function ResourceRow({ item, classId, managed, busy, onPreview, onRename, onVisibility }) {
  return (
    <div className="app-row-interactive grid gap-3 border-b border-line px-4 py-4 last:border-b-0 hover:bg-subtle/60 sm:grid-cols-[minmax(0,1.3fr)_minmax(180px,.75fr)_140px_auto] sm:items-center">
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

      <div className="ml-[56px] flex flex-wrap items-center gap-2 sm:ml-0">
        {managed ? (
          <>
            <label className="sr-only" htmlFor={'visibility-' + item.id}>Visibility for {item.name}</label>
            <select id={'visibility-' + item.id} value={item.visibility}
              disabled={busy} onChange={(event) => onVisibility(item, event.target.value)}
              className="ui-control ui-control-sm focus-ring max-w-[170px] bg-white text-[12px] text-ink"
              title="Who can access this material">
              <option value="class-visible">Shared with class</option>
              <option value="present-only">Present only</option>
              <option value="teacher-private">Private</option>
            </select>
            <button type="button" onClick={() => onRename(item)} disabled={busy}
              className="ui-control ui-control-sm ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle disabled:opacity-50">
              <Pencil size={13.5} aria-hidden="true" /> Rename
            </button>
          </>
        ) : null}
        {item.serverBacked ? (
          <button type="button" onClick={() => onPreview(item)}
            className="ui-control ui-control-sm ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
            <Eye size={14} aria-hidden="true" /> Preview
          </button>
        ) : null}
        <Link to={'/classes/' + classId + '/start'}
          className="ui-control ui-control-sm ui-button focus-ring bg-white text-brand hover:bg-brand-soft">
          <Presentation size={14.5} strokeWidth={1.8} />
          Use in class
        </Link>
      </div>
    </div>
  )
}

function ClassResourcesPage() {
  const { classId } = useParams()
  const [resourceError, setResourceError] = useState('')
  const [resourceNotice, setResourceNotice] = useState('')
  const [busyResourceId, setBusyResourceId] = useState('')
  const [previewResource, setPreviewResource] = useState(null)
  const [previewPage, setPreviewPage] = useState(1)
  const [previewTotal, setPreviewTotal] = useState(1)
  const [renameResource, setRenameResource] = useState(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [, setResourceRevision] = useState(0)
  const item = resolveClassWorkspace(classId)

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassResourceChanges(() => {
      setResourceRevision((current) => current + 1)
    })

    if (item.serverBacked) {
      hydrateClassResources(classId).then((result) => {
        if (active) setResourceError(result.ok ? '' : result.error)
      })
    }

    return () => {
      active = false
      unsubscribe()
    }
  }, [classId, item.serverBacked])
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
  const privateCount = resources.length - sharedCount - presentOnlyCount

  function openPreview(resource) {
    setPreviewPage(1)
    setPreviewTotal(1)
    setPreviewResource(resource)
  }

  function startRename(resource) {
    setRenameResource(resource)
    setRenameDraft(resource.name)
    setResourceError('')
    setResourceNotice('')
  }

  async function saveRename() {
    if (!renameResource || busyResourceId) return
    const valid = validateResourceName(renameDraft)
    if (!valid.ok) { setResourceError(valid.error); return }
    if (valid.name === renameResource.name) { setRenameResource(null); return }
    setBusyResourceId(renameResource.id)
    const result = item.serverBacked
      ? await renameServerClassResource(item.id, renameResource.id, valid.name)
      : renameLocalClassResource(item.id, renameResource.id, valid.name)
    setBusyResourceId('')
    if (!result.ok) { setResourceError(result.error); return }
    setRenameResource(null)
    setResourceError('')
    setResourceNotice('Material renamed in this class.')
    setResourceRevision((current) => current + 1)
  }

  async function changeVisibility(resource, visibility) {
    if (busyResourceId || visibility === resource.visibility) return
    setBusyResourceId(resource.id)
    setResourceError('')
    const result = item.serverBacked
      ? await updateServerResourceVisibility(item.id, resource.id, visibility)
      : setClassResourceVisibility(item.id, resource.id, visibility)
    setBusyResourceId('')
    if (!result.ok) { setResourceError(result.error); return }
    setResourceNotice('Material access updated.')
    setResourceRevision((current) => current + 1)
  }

  return (
    <WorkspaceShell>
      <ClassWorkspaceHeader item={item} />

      <main className="app-page-enter ui-container-wide ui-page">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-muted">Class workspace</p>
            <h2 className="mt-1 ui-section-title text-ink">Resources</h2>
            <p className="mt-1 ui-body text-muted">
              Prepare what you teach with and decide what learners can keep afterward.
            </p>
          </div>

          <Link
            to="/library"
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
          >
            <FileText size={15.5} strokeWidth={1.8} />
            Open My Library
          </Link>
        </div>

        {resourceError ? (
          <div role="alert" className="mt-4 rounded-row border border-danger/20 bg-danger-soft px-3 py-2.5 ui-body-sm text-danger">
            {resourceError}
          </div>
        ) : resourceNotice ? (
          <p role="status" className="mt-4 text-[12px] font-medium text-success-strong">{resourceNotice}</p>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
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
        </div>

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

          {filtered.length ? (
            <div>
              {filtered.map((resource) => (
                <ResourceRow key={resource.id} item={resource} classId={item.id}
                  managed={Boolean(item.serverBacked)} busy={busyResourceId === resource.id}
                  onPreview={openPreview} onRename={startRename} onVisibility={changeVisibility} />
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
      </main>
      <MaterialPreviewDialog
        resource={previewResource}
        page={previewPage}
        total={previewTotal}
        onPage={setPreviewPage}
        onInfo={(info) => setPreviewTotal((current) => current === info.pageCount ? current : info.pageCount)}
        onClose={() => setPreviewResource(null)}
      />
      <RenameMaterialDialog
        resource={renameResource}
        value={renameDraft}
        onChange={setRenameDraft}
        busy={Boolean(busyResourceId)}
        onClose={() => setRenameResource(null)}
        onSave={saveRename}
      />
    </WorkspaceShell>
  )
}

export default ClassResourcesPage
