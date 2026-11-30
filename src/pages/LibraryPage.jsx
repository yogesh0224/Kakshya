import { useEffect, useMemo, useRef, useState } from 'react'
import {
  FileImage,
  FileText,
  Link2,
  Plus,
  Presentation,
  Search,
  Settings2,
  Share2,
  Trash2,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { ClassroomLoadNotice } from '../components/ClassroomLoadNotice'
import { useClassroomDirectory } from '../lib/useClassroomDirectory'
import { classesPage } from '../data/classesPage'
import { libraryData } from '../data/libraryData'
import { getCreatedClasses } from '../lib/localClasses'
import { getLibraryResources, recentUseRank, saveLibraryResources } from '../lib/localLibrary'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { getTeachingClassIds } from '../lib/localMemberships'
import { shareResourceWithClass } from '../lib/localClassResources'
import { createClassResource, deleteServerResource } from '../lib/classResourcesApi'
import { deleteLibraryAsset, fetchLibraryAssets, fetchLibraryStorageUsage, uploadLibraryAsset, libraryQuotaWarning } from '../lib/libraryAssetsApi'
import { resourceVisibilityOptions, visibilityHint } from '../lib/resourceVisibility'
import { safeExternalHttpUrl } from '../lib/safeExternalHttpUrl'
import { validateLibraryUpload } from '../lib/resourceFileValidation'

const quickFilters = [
  ['all', 'All'],
  ['unshared', 'Not in class'],
  ['shared', 'In classes'],
  ['recent', 'Recent'],
]

const moreFilters = [
  ['pdf', 'PDFs'],
  ['slides', 'Slides'],
  ['image', 'Images'],
  ['link', 'Links'],
  ['live', 'Used live'],
]

function validLibraryLink(value) {
  return Boolean(safeExternalHttpUrl(value))
}

function formatLibraryBytes(bytes) {
  const amount = Math.max(Number(bytes) || 0, 0)
  if (amount >= 1024 ** 3) return (amount / (1024 ** 3)).toFixed(2) + ' GiB'
  if (amount >= 1024 ** 2) return (amount / (1024 ** 2)).toFixed(1) + ' MiB'
  return (amount / 1024).toFixed(0) + ' KiB'
}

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
    <span className={'grid h-10 w-10 shrink-0 place-items-center rounded-[10px] ' + tone}>
      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

function ShareMenu({ item, teachingClasses, directoryStatus, onShare, onClose, error = '', sharingClassId = '' }) {
  const [visibility, setVisibility] = useState('teacher-private')
  const [classId, setClassId] = useState('')
  const available = teachingClasses.filter((classItem) =>
    Array.isArray(item.classIds)
      ? !item.classIds.map(String).includes(String(classItem.id))
      : !(item.classes || []).includes(classItem.title))
  const selectedClass = available.find((classItem) => String(classItem.id) === classId)

  return (
    <div className="live-overlay-enter fixed inset-0 z-[90] grid place-items-center bg-[#0D1730]/40 px-4 py-6">
      <div role="dialog" aria-modal="true" aria-labelledby="library-share-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !sharingClassId) { event.preventDefault(); onClose() }
          if (event.key !== 'Tab') return
          const controls = [...event.currentTarget.querySelectorAll('select:not([disabled]), button:not([disabled]), a[href]')]
          if (!controls.length) return
          if (event.shiftKey && document.activeElement === controls[0]) {
            event.preventDefault(); controls[controls.length - 1].focus()
          } else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) {
            event.preventDefault(); controls[0].focus()
          }
        }}
        className="live-sheet-enter w-full max-w-[480px] rounded-panel border border-line bg-surface p-5 shadow-[0_24px_64px_rgba(13,23,48,0.22)]">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="library-share-title" className="ui-section-title text-ink">Add to a class</h2>
            <p className="mt-1 truncate ui-body-sm text-muted" title={item.name}>{item.name}</p>
          </div>
          <button type="button" onClick={onClose} disabled={Boolean(sharingClassId)}
            aria-label="Close add to class"
            className="ui-icon-button focus-ring rounded-control text-muted hover:bg-subtle">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {error ? (
          <div role="alert" className="mt-4 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2.5 ui-body-sm text-danger">
            {error}
          </div>
        ) : null}
        {available.length ? (
          <>
            <label className="mt-5 block">
              <span className="ui-field-label">Choose a class</span>
              <select autoFocus className="ui-control ui-control-md focus-ring mt-1 w-full"
                value={classId} onChange={(event) => setClassId(event.target.value)}>
                <option value="">Choose class…</option>
                {available.map((classItem) => (
                  <option key={classItem.id} value={String(classItem.id)}>
                    {classItem.title}{classItem.subject ? ' · ' + classItem.subject : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-4 block">
              <span className="ui-field-label">Who can open this file?</span>
              <select className="ui-control ui-control-md focus-ring mt-1 w-full" value={visibility}
                onChange={(event) => setVisibility(event.target.value)}>
                {resourceVisibilityOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <p className="mt-2 rounded-lg bg-subtle px-3 py-2 ui-meta text-muted">
              {visibilityHint(visibility)}
            </p>
            <button type="button" onClick={() => onShare(selectedClass, visibility)}
              disabled={!selectedClass || Boolean(sharingClassId)}
              className="ui-control ui-control-md ui-button focus-ring mt-5 w-full justify-center border-brand bg-brand text-white hover:bg-brand-strong disabled:opacity-45">
              <Plus size={16} aria-hidden="true" />
              {sharingClassId ? 'Adding file…' : 'Add to class'}
            </button>
          </>
        ) : (
          <div className="mt-5 rounded-control border border-dashed border-line bg-subtle px-4 py-4">
            <p className="ui-body-sm text-muted">
              {directoryStatus === 'loading'
                ? 'Checking your classes…'
                : directoryStatus === 'error' && !teachingClasses.length
                  ? 'Class directory unavailable. Retry from Classes.'
                  : teachingClasses.length
                    ? 'This file is already in every teaching class.'
                    : 'Create a teaching class first.'}
            </p>
            {!teachingClasses.length && directoryStatus !== 'loading' ? (
              <Link to="/classes/new" onClick={onClose}
                className="focus-ring mt-3 inline-flex ui-label text-brand hover:underline">
                Create class
              </Link>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}

function ResourceRow({ item, onToggleShare, onManage }) {
  return (
    <div className="border-b border-line px-4 py-3 transition-colors hover:bg-subtle/30 last:border-b-0 sm:px-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <ResourceIcon type={item.type} />
          <div className="min-w-0">
            <h3 className="truncate text-[14px] font-semibold tracking-[-0.01em] text-ink"
              title={item.name}>{item.name}</h3>
            <p className="mt-1 truncate text-[12px] text-muted">
              {item.size}{item.size ? ' · ' : ''}{item.classes.length
                ? item.classes.slice(0, 2).join(', ') + (item.classes.length > 2 ? ' +' + (item.classes.length - 2) : '')
                : 'Not in a class'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 pl-[52px] md:pl-0">
          <button type="button" onClick={onToggleShare}
            aria-label={'Add ' + item.name + ' to class'}
            className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-white px-3 text-[13px] font-semibold text-ink hover:border-brand/50 hover:text-brand">
            <Share2 size={15} aria-hidden="true" />
            Add to class
          </button>
          <button type="button" onClick={onManage}
            aria-label={'Manage ' + item.name}
            className="focus-ring inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-muted hover:bg-subtle hover:text-ink">
            <Settings2 size={15} aria-hidden="true" />
            Manage
          </button>
        </div>
      </div>
    </div>
  )
}

function ManageResourceModal({ item, busy, error, onClose, onDetach, onDelete }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const links = Array.isArray(item.classLinks) ? item.classLinks : []
  const classCount = item.serverAsset
    ? Math.max(links.length, (item.classIds || []).length, (item.classes || []).length)
    : (item.classes || []).length
  const canDelete = !item.serverAsset || classCount === 0

  return (
    <div className="live-overlay-enter fixed inset-0 z-[90] grid place-items-center bg-[#0D1730]/40 px-4 py-6">
      <div role="dialog" aria-modal="true" aria-labelledby="library-manage-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !busy) { event.preventDefault(); onClose() }
          if (event.key !== 'Tab') return
          const controls = [...event.currentTarget.querySelectorAll('button:not([disabled]), a[href]')]
          if (!controls.length) return
          if (event.shiftKey && document.activeElement === controls[0]) {
            event.preventDefault(); controls[controls.length - 1].focus()
          } else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) {
            event.preventDefault(); controls[0].focus()
          }
        }}
        className="live-sheet-enter w-full max-w-[520px] rounded-panel border border-line bg-surface p-5 shadow-[0_24px_64px_rgba(13,23,48,0.22)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="library-manage-title" className="ui-section-title text-ink">Manage resource</h2>
            <p className="mt-1 break-words ui-body-sm text-muted">{item.name}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} autoFocus
            aria-label="Close resource management"
            className="ui-icon-button focus-ring rounded-control text-muted hover:bg-subtle">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {error ? <div role="alert" className="mt-4 rounded-lg border border-danger/20 bg-danger-soft p-3 ui-body-sm text-danger">{error}</div> : null}
        <section className="mt-5 rounded-xl border border-line bg-subtle/40 p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="ui-label text-ink">Used in classes</h3>
            <span className="ui-meta text-muted">{classCount} {classCount === 1 ? 'class' : 'classes'}</span>
          </div>
          {links.length ? (
            <div className="mt-3 space-y-2">
              {links.map((link) => (
                <div key={link.resourceId} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2">
                  <div className="min-w-0">
                    <Link to={'/classes/' + link.classId + '/resources'} onClick={onClose}
                      className="focus-ring block truncate rounded ui-body-sm font-medium text-brand hover:underline"
                      title={'Open materials for ' + link.className}>
                      {link.className}
                    </Link>
                    <p className="mt-0.5 ui-meta text-muted">
                      {resourceVisibilityOptions.find((option) => option.value === link.visibility)?.label || 'Visibility unavailable'}
                    </p>
                  </div>
                  <button type="button" disabled={busy} onClick={() => onDetach(link)}
                    className="focus-ring shrink-0 rounded-lg px-2 py-1.5 ui-label text-brand hover:bg-brand-soft disabled:opacity-50">
                    Remove from class
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 ui-body-sm text-muted">
              {classCount ? 'Manage this demo resource from its class materials.' : 'Not currently attached to any class.'}
            </p>
          )}
        </section>
        <div className="mt-4 border-t border-line pt-4">
          <h3 className="ui-label text-ink">Delete uploaded file</h3>
          <p className="mt-1 ui-body-sm text-muted">
            {!item.serverAsset
              ? 'Removes this device-only entry. Existing class materials remain.'
              : canDelete
                ? 'Permanently deletes the uploaded file. This cannot be undone.'
                : 'Remove from all classes first. Files in saved lessons cannot be deleted.'}
          </p>
          {canDelete && confirmDelete ? (
            <div className="mt-3 rounded-lg border border-danger/20 bg-danger-soft/50 p-3">
              <p className="ui-body-sm font-medium text-ink">Permanently delete “{item.name}”?</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={onDelete}
                  className="ui-control ui-control-sm ui-button focus-ring border-danger bg-danger text-white disabled:opacity-50">
                  <Trash2 size={14} aria-hidden="true" /> {busy ? 'Deleting…' : 'Yes, delete file'}
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirmDelete(false)}
                  className="ui-control ui-control-sm ui-button focus-ring bg-white text-ink">Cancel</button>
              </div>
            </div>
          ) : (
            <button type="button" disabled={!canDelete || busy}
              onClick={() => setConfirmDelete(true)}
              className="ui-control ui-control-sm ui-button focus-ring mt-3 border-danger/25 bg-white text-danger hover:bg-danger-soft disabled:cursor-not-allowed disabled:opacity-45">
              <Trash2 size={15} aria-hidden="true" />
              Delete from Library
            </button>
          )}
        </div>
      </div>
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
        onKeyDown={(event) => {
          if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
          if (event.key !== 'Tab') return
          const controls = [...event.currentTarget.querySelectorAll('input:not([disabled]), button:not([disabled])')]
          if (!controls.length) return
          if (event.shiftKey && document.activeElement === controls[0]) {
            event.preventDefault()
            controls[controls.length - 1].focus()
          } else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) {
            event.preventDefault()
            controls[0].focus()
          }
        }}
        className="live-sheet-enter w-full max-w-[460px] rounded-panel border border-line bg-surface p-5 shadow-[0_20px_60px_rgba(13,23,48,0.16)]"
      >
        <h2 id="add-link-title" className="ui-section-title text-ink">Add a link</h2>
        <p className="mt-1 text-[12px] text-muted">Saved on this device. Class attachments are separate.</p>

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
  const directory = useClassroomDirectory()
  const fileInputRef = useRef(null)
  const linkButtonRef = useRef(null)
  const [session, setSession] = useState(() => getAuthSession())
  const [resources, setResources] = useState(() => getLibraryResources(libraryData.resources, session?.userId))
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [shareId, setShareId] = useState('')
  const [manageId, setManageId] = useState('')
  const [manageError, setManageError] = useState('')
  const [busyResourceId, setBusyResourceId] = useState('')
  const [storageUsage, setStorageUsage] = useState(null)
  const [storageUsageStatus, setStorageUsageStatus] = useState('loading')
  const storageUsageRequest = useRef(0)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkTitle, setLinkTitle] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [shareError, setShareError] = useState('')
  const [libraryError, setLibraryError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [sharingKey, setSharingKey] = useState('')
  const [uploadProgress, setUploadProgress] = useState('')
  const [shareNotice, setShareNotice] = useState('')
  const uploadLock = useRef(false)
  const shareLock = useRef(false)
  const manageLock = useRef(false)
  const authVersion = useRef(0)

  useEffect(() => subscribeToAuthChanges(() => {
    // Clear the previous user's file names and dialogs synchronously with
    // the auth event; every pending network operation must also be fenced.
    authVersion.current += 1
    storageUsageRequest.current += 1
    setStorageUsageStatus('loading')
    const nextSession = getAuthSession()
    setSession(nextSession)
    setResources([])
    setStorageUsage(null)
    setShareId('')
    setManageId('')
    setLinkOpen(false)
    setLinkTitle('')
    setLinkUrl('')
    setLibraryError('')
    setShareError('')
    setShareNotice('')
    setUploadProgress('')
    setManageError(''); setBusyResourceId(''); setSharingKey(''); setUploading(false)
    uploadLock.current = false; shareLock.current = false; manageLock.current = false
  }), [])

  useEffect(() => {
    // The Library component can survive account changes on the same device.
    // Never carry a previous teacher's links into the new teacher's state.
    const ownLocal = getLibraryResources(libraryData.resources, session?.userId)
    if (session?.authSource !== 'django') {
      setResources(ownLocal)
      setStorageUsage(null)
      return undefined
    }
    setResources(ownLocal.filter((item) => !item.serverAsset))
    setStorageUsage(null)
    let active = true
    const accountId = session.userId
    const startedVersion = authVersion.current
    void refreshOriginalStorageUsage()
    fetchLibraryAssets().then((result) => {
      if (!active || startedVersion !== authVersion.current
          || getAuthSession()?.userId !== accountId) return
      if (!result.ok) {
        setLibraryError(result.error)
        return
      }

      setLibraryError('')
      const localLinks = getLibraryResources([], accountId)
        .filter((item) => !item.serverAsset && item.type === 'link')
      setResources([...result.assets, ...localLinks])
    })

    return () => { active = false; storageUsageRequest.current += 1 }
  }, [session])

  async function refreshLiveLibrary() {
    const ownerId = getAuthSession()?.userId
    const startedVersion = authVersion.current
    const result = await fetchLibraryAssets()
    if (ownerId !== getAuthSession()?.userId || startedVersion !== authVersion.current) {
      return { ok: false, error: 'Your account changed; reload the Library.' }
    }
    if (result.ok) {
      const links = getLibraryResources([], ownerId)
        .filter((item) => !item.serverAsset && item.type === 'link')
      setResources([...result.assets, ...links])
    }
    return result
  }

  function invalidateStorageUsage() {
    storageUsageRequest.current += 1
    setStorageUsage(null)
    setStorageUsageStatus('loading')
  }

  async function refreshOriginalStorageUsage() {
    if (getAuthSession()?.authSource !== 'django') return
    const ownerId = getAuthSession()?.userId
    const startedVersion = authVersion.current
    invalidateStorageUsage()
    const request = storageUsageRequest.current
    const result = await fetchLibraryStorageUsage()
    if (request !== storageUsageRequest.current || ownerId !== getAuthSession()?.userId ||
        startedVersion !== authVersion.current) return
    setStorageUsage(result.ok ? result.usage : null)
    setStorageUsageStatus(result.ok ? 'ready' : 'unavailable')
  }

  async function handleDetachClassLink(link) {
    const resource = resources.find((item) => item.id === manageId)
    if (!resource?.serverAsset || !link?.resourceId || manageLock.current) return
    if (!window.confirm('Remove “' + resource.name + '” from ' + link.className +
      '? Saved lessons cannot lose materials they already used.')) return
    const startedVersion = authVersion.current
    manageLock.current = true
    setBusyResourceId(resource.id)
    setManageError('')
    try {
      const result = await deleteServerResource(link.classId, link.resourceId)
      if (startedVersion !== authVersion.current) return
      if (!result.ok) {
        setManageError(result.error || 'Could not detach this class material.')
        return
      }
      const refreshed = await refreshLiveLibrary()
      if (startedVersion !== authVersion.current) return
      if (!refreshed.ok) setManageError(refreshed.error)
      else setShareNotice('Removed from ' + link.className + '. The Library original is still available.')
    } finally {
      if (startedVersion === authVersion.current) {
        manageLock.current = false
        setBusyResourceId('')
      }
    }
  }

  async function handleDeleteLibraryItem() {
    const item = resources.find((resource) => resource.id === manageId)
    if (!item || manageLock.current || uploadLock.current) return
    if (item.serverAsset && ((item.classIds || []).length || (item.classes || []).length)) {
      setManageError('Remove this material from its classes first.')
      return
    }
    const startedVersion = authVersion.current
    manageLock.current = true
    setBusyResourceId(item.id)
    setManageError('')
    try {
      if (item.serverAsset) {
        invalidateStorageUsage()
        const result = await deleteLibraryAsset(item.assetId)
        if (startedVersion !== authVersion.current) return
        if (!result.ok) {
          setManageError(result.error || 'The file could not be deleted.')
          return
        }
        const refreshed = await refreshLiveLibrary()
        if (startedVersion !== authVersion.current) return
        if (!refreshed.ok) setLibraryError(refreshed.error)
      } else {
        const remaining = resources.filter((resource) => resource.id !== item.id)
        saveLibraryResources(remaining.filter((resource) => !resource.serverAsset), session?.userId)
        setResources(remaining)
      }
      setManageId('')
      setShareId('')
      setShareNotice(item.name + ' removed from your Library.')
    } finally {
      if (startedVersion === authVersion.current) {
        manageLock.current = false
        setBusyResourceId('')
        if (item.serverAsset) void refreshOriginalStorageUsage()
      }
    }
  }

  const teachingClasses = useMemo(
    () =>
      getTeachingClassIds(session?.userId)
        .map(resolveTeachingClass)
        .filter((item) => item && !item.archived),
    [session?.userId, directory.revision],
  )

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()

    return resources
      .filter((item) => {
        const typeMatch =
          filter === 'all' ||
          (filter === 'recent' && recentUseRank(item) < 999) ||
          (filter === 'unshared' && !(item.classes || []).length) ||
          (filter === 'shared' && Boolean(item.classes?.length)) ||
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

  async function handleUpload(event) {
    const selected = [...(event.target.files || [])]
    if (!selected.length || uploadLock.current || manageLock.current) return
    event.target.value = ''

    if (session?.authSource === 'django') {
      const startedVersion = authVersion.current
      uploadLock.current = true
      invalidateStorageUsage()
      setUploading(true)
      setLibraryError('')
      setUploadProgress('')
      const errors = []
      const additions = []
      const knownNames = resources.filter((item) => item.serverAsset).map((item) => item.name)
      try {
        for (const [index, file] of selected.entries()) {
          setUploadProgress('Uploading ' + (index + 1) + ' of ' + selected.length + ': ' + file.name)
          const validation = validateLibraryUpload(file, knownNames)
          if (validation) { errors.push(file.name + ': ' + validation); continue }
          const result = await uploadLibraryAsset(file)
          if (startedVersion !== authVersion.current) return
          if (!result.ok || !result.asset) {
            errors.push(file.name + ': ' + (result.error || 'Upload failed.'))
            continue
          }
          additions.push(result.asset)
          knownNames.push(result.asset.name)
        }
        if (additions.length) {
          setResources((current) => startedVersion !== authVersion.current ? current : [
            ...additions,
            ...current.filter((item) => !additions.some((asset) => asset.id === item.id)),
          ])
          setShareId(additions[additions.length - 1].id)
          setFilter('all')
        }
        setShareNotice(additions.length
          ? additions.length + ' file(s) saved in My Library. Select a class and its visibility to share.'
          : '')
        if (errors.length) setLibraryError(errors.join(' | '))
      } finally {
        if (startedVersion === authVersion.current) {
          uploadLock.current = false
          setUploading(false)
          setUploadProgress('')
          // Even a rejected or uncertain response can leave usage changed.
          // Read the authoritative total, never infer it from local additions.
          void refreshOriginalStorageUsage()
        }
      }
      return
    }

    // Local demo mode persists only Library metadata, never claims a server upload.
    const file = selected[0]
    const validation = validateLibraryUpload(file, resources.map((item) => item.name))
    if (validation) { setLibraryError(validation); return }
    setLibraryError('')
    const extension = file.name.split('.').pop()?.toLowerCase()
    const type = extension === 'pptx'
      ? 'slides'
      : ['png', 'jpg', 'jpeg', 'webp'].includes(extension)
        ? 'image' : 'pdf'
    const uploaded = {
      id: 'local-' + Date.now(),
      name: file.name, type,
      typeLabel: type === 'slides' ? 'PPTX' : type === 'image' ? 'Image' : 'PDF',
      size: file.size ? Math.max(file.size / 1024 / 1024, 0.1).toFixed(1) + ' MB' : 'Local file',
      subject: 'Unassigned', lastUsed: 'Not used yet', usedInLive: false,
      classes: [], added: 'Today', detail: 'Demo-only file metadata',
    }
    setResources((current) => {
      const next = [uploaded, ...current]
      saveLibraryResources(next, session?.userId)
      return next
    })
    setShareId(uploaded.id)
    setFilter('all')
    setShareNotice('Demo-only file entry saved. The actual bytes were not uploaded.')
  }

  function handleAddLink() {
    const name = linkTitle.trim()
    const url = linkUrl.trim()
    if (!name || !validLibraryLink(url)) {
      setLibraryError('Enter a title and an HTTP(S) link without embedded credentials.')
      return
    }
    setLibraryError('')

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
    linkButtonRef.current?.focus()
  }

  async function shareResourceToClass(resourceId, classItem, visibility) {
    const resource = resources.find((item) => item.id === resourceId)
    if (!resource || !classItem?.id || shareLock.current) return
    // Class-visible sharing changes student access. Keep an explicit
    // confirmation for that choice; private sharing has no extra popup.
    if (visibility === 'class-visible' &&
        !window.confirm('Allow students in ' + classItem.title + ' to open “' + resource.name + '”?')) return
    const startedVersion = authVersion.current
    shareLock.current = true
    setShareError('')
    setShareNotice('')
    const key = resourceId + ':' + classItem.id
    setSharingKey(key)
    try {
      const result = classItem.serverBacked
        ? await createClassResource(classItem.id, resource, visibility)
        : shareResourceWithClass(classItem.id, resource, visibility)
      if (startedVersion !== authVersion.current) return
      if (!result.ok) {
        setShareError(result.error || 'Could not share this resource.')
        return
      }
      setResources((current) => {
        if (startedVersion !== authVersion.current) return current
        const next = current.map((item) =>
          item.id === resourceId
            ? { ...item,
                classes: [...new Set([...(item.classes || []), classItem.title])],
                classIds: [...new Set([...(item.classIds || []), String(classItem.id)])] }
            : item)
        if (!resource.serverAsset) {
          saveLibraryResources(next.filter((item) => !item.serverAsset), session?.userId)
        }
        return next
      })
      if (resource.serverAsset) void refreshLiveLibrary()
      setShareNotice(resource.name + ' attached to ' + classItem.title + '. ' + visibilityHint(visibility))
      setShareId('')
    } finally {
      if (startedVersion === authVersion.current) {
        shareLock.current = false
        setSharingKey('')
      }
    }
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-wide ui-page">
        <ClassroomLoadNotice directory={directory} compact />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[27px] font-semibold tracking-tight text-ink">My Library</h1>
            <p className="mt-1 text-[13px] text-muted">Files and links for your classes</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              ref={linkButtonRef}
              type="button"
              onClick={() => setLinkOpen(true)}
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-white px-3 text-[13px] font-semibold text-ink hover:bg-subtle"
            >
              <Link2 size={16} aria-hidden="true" />
              Add link
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white hover:bg-brand-strong disabled:cursor-wait disabled:opacity-55"
            >
              <Plus size={16} aria-hidden="true" />
              {uploading ? 'Uploading…' : 'Upload files'}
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

        {session?.authSource === 'django' && storageUsage ? (
          <details className="mt-2 w-fit max-w-full text-[12px] text-muted"
            aria-label="Library original file storage budget">
            <summary className="focus-ring cursor-pointer rounded-md py-1.5 font-medium hover:text-ink">
              Storage · {formatLibraryBytes(storageUsage.used)} of {formatLibraryBytes(storageUsage.quota)}
            </summary>
            <div className="mt-1 w-[min(320px,80vw)] rounded-lg border border-line bg-surface p-3">
              <p>{storageUsage.count} uploaded {storageUsage.count === 1 ? 'file' : 'files'}</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle"
                role="progressbar" aria-label="Original upload storage used"
                aria-valuemin={0} aria-valuemax={100}
                aria-valuenow={Math.min(100, Math.round(100 * storageUsage.used / Math.max(1, storageUsage.quota)))}>
                <div className="h-full rounded-full bg-brand transition-all"
                  style={{ width: Math.min(100, 100 * storageUsage.used / Math.max(1, storageUsage.quota)) + '%' }} />
              </div>
              <p className="mt-2 text-[11px] text-muted">{formatLibraryBytes(storageUsage.remaining)} available · Original uploads only</p>
              <p className="mt-1 text-[11px] text-muted">Excludes generated PDFs, lesson history, backups and bandwidth. Usage is a snapshot; the server checks each upload.</p>
              <button type="button" className="focus-ring mt-2 rounded text-ink underline"
                disabled={uploading || Boolean(busyResourceId)}
                onClick={() => { if (!uploadLock.current && !manageLock.current) void refreshOriginalStorageUsage() }}>
                Refresh usage
              </button>
            </div>
          </details>
        ) : session?.authSource === 'django' ? (
          <p role="status" className="mt-2 text-[12px] text-muted">
            {storageUsageStatus === 'loading' ? 'Checking original upload usage…' : 'Original upload usage unavailable.'}
            {storageUsageStatus === 'unavailable' ? (
              <button type="button" className="focus-ring ml-2 rounded text-ink underline"
                disabled={uploading || Boolean(busyResourceId)}
                onClick={() => { if (!uploadLock.current && !manageLock.current) void refreshOriginalStorageUsage() }}>
                Retry
              </button>
            ) : null}
          </p>
        ) : null}
        {session?.authSource === 'django' && libraryQuotaWarning(storageUsage) ? (
          <p role="status" className="mt-2 text-[12px] font-medium text-ink">{libraryQuotaWarning(storageUsage)}</p>
        ) : null}
        {uploadProgress ? <p role="status" className="mt-3 ui-body-sm text-muted">{uploadProgress}</p> : null}
        {shareNotice ? <p role="status" className="mt-3 ui-body-sm text-success-strong">{shareNotice}</p> : null}
        {shareError || libraryError ? (
          <div role="alert" className="mt-4 rounded-row border border-danger/20 bg-danger-soft px-3 py-2.5 ui-body-sm text-danger">
            {shareError || libraryError}
          </div>
        ) : null}

        <section className="mt-5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:px-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex shrink-0 items-baseline gap-2">
              <h2 className="text-[16px] font-semibold text-ink">Resources</h2>
              <span className="text-[12px] text-muted">{filtered.length} of {resources.length}</span>
            </div>
            {resources.length > 0 && <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center xl:justify-end">
              <label className="relative min-w-0 flex-1 sm:max-w-[280px]">
                <span className="sr-only">Search your library</span>
                <Search size={16} aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"/>
                <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search resources" className="ui-control ui-control-md ui-control-leading focus-ring w-full placeholder:text-muted"/>
              </label>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Library filters">
                {quickFilters.map(([id, label]) => <button key={id} type="button"
                  onClick={() => setFilter(id)} aria-pressed={filter === id}
                  className={'focus-ring min-h-10 shrink-0 rounded-lg px-2.5 text-[12px] font-medium transition-colors ' +
                    (filter === id ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-subtle hover:text-ink')}>
                  {label}
                </button>)}
                <label>
                  <span className="sr-only">More resource filters</span>
                  <select value={moreFilters.some(([id]) => id === filter) ? filter : ''}
                    onChange={(event) => setFilter(event.target.value)}
                    className="focus-ring min-h-10 rounded-lg border border-line bg-white px-2 text-[12px] font-medium text-ink">
                    <option value="" disabled>More filters</option>
                    {moreFilters.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </label>
              </div>
            </div>}
          </div>

          {filtered.length ? (
            <div>
              {filtered.map((item) => (
                <ResourceRow key={item.id} item={item}
                  onToggleShare={() => { setManageId(''); setShareError(''); setShareId(item.id) }}
                  onManage={() => { setShareId(''); setManageError(''); setManageId(item.id) }}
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
                  : 'Upload a file or add a link.'}
              </p>

            </div>
          )}
        </section>
      </main>

      {shareId && resources.find((item) => item.id === shareId) ? (
        <ShareMenu key={shareId} item={resources.find((item) => item.id === shareId)}
          teachingClasses={teachingClasses} directoryStatus={directory.status}
          onShare={(classItem, visibility) => shareResourceToClass(shareId, classItem, visibility)}
          error={shareError}
          onClose={() => { setShareId(''); setShareError('') }}
          sharingClassId={sharingKey.startsWith(shareId + ':') ? sharingKey.slice(shareId.length + 1) : ''}
        />
      ) : null}
      {manageId && resources.find((item) => item.id === manageId) ? (
        <ManageResourceModal key={manageId} item={resources.find((item) => item.id === manageId)}
          busy={busyResourceId === manageId} error={manageError}
          onClose={() => { if (!manageLock.current) { setManageId(''); setManageError('') } }}
          onDetach={handleDetachClassLink} onDelete={handleDeleteLibraryItem}
        />
      ) : null}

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
          linkButtonRef.current?.focus()
        }}
        onAdd={handleAddLink}
      />
    </WorkspaceShell>
  )
}

export default LibraryPage
