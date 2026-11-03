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
  Trash2,
  HardDrive,
  ArrowRight,
  UsersRound,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { createPortal } from 'react-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { ClassroomLoadNotice } from '../components/ClassroomLoadNotice'
import { useClassroomDirectory } from '../lib/useClassroomDirectory'
import { classesPage } from '../data/classesPage'
import { libraryData } from '../data/libraryData'
import { getCreatedClasses } from '../lib/localClasses'
import { getLibraryResources, recentUseRank, saveLibraryResources } from '../lib/localLibrary'
import { getAuthSession } from '../lib/localAuth'
import { getTeachingClassIds } from '../lib/localMemberships'
import { shareResourceWithClass } from '../lib/localClassResources'
import { createClassResource } from '../lib/classResourcesApi'
import { deleteLibraryAsset, fetchLibraryAssets, fetchLibraryStorageUsage, uploadLibraryAsset } from '../lib/libraryAssetsApi'
import { deleteServerResource } from '../lib/classResourcesApi'
import { resourceVisibilityOptions, visibilityHint } from '../lib/resourceVisibility'
import { validateLibraryUpload } from '../lib/resourceFileValidation'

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

function ShareMenu({ item, teachingClasses, directoryStatus, onShare, onClose, onDetach, onDelete, error = '', sharingClassId = '', deletingKey = '' }) {
  const [visibility, setVisibility] = useState('teacher-private')
  const [classId, setClassId] = useState('')
  // Class IDs, not display names, identify Django destinations. Two
  // different classes may legitimately have the same title.
  const available = teachingClasses.filter((classItem) =>
    Array.isArray(item.classIds)
      ? !item.classIds.map(String).includes(String(classItem.id))
      : !(item.classes || []).includes(classItem.title))
  const selectedClass = available.find((classItem) => String(classItem.id) === classId)

  return (
    <div
      role="dialog" aria-modal="true" aria-labelledby="library-resource-dialog-title"
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
        if (event.key !== 'Tab') return
        const controls = [...event.currentTarget.querySelectorAll('button:not([disabled]),select:not([disabled])')]
        if (!controls.length) return
        if (event.shiftKey && document.activeElement === controls[0]) {
          event.preventDefault(); controls[controls.length - 1].focus()
        } else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) {
          event.preventDefault(); controls[0].focus()
        }
      }}
      className="live-sheet-enter max-h-[90vh] w-full max-w-[560px] overflow-y-auto rounded-[20px] border border-line bg-white p-5 shadow-[0_28px_80px_rgba(13,23,48,.25)] sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="ui-label text-brand">Manage teaching material</p>
          <h2 id="library-resource-dialog-title" className="mt-1 truncate text-[19px] font-semibold text-ink">{item.name}</h2>
          <p className="mt-0.5 ui-meta text-muted">
            Add to a class, manage sharing or remove the original safely. Your saved lessons remain protected.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          autoFocus
          aria-label="Close resource manager"
          className="ui-icon-button focus-ring rounded-control text-muted hover:bg-white"
        >
          <X size={16} strokeWidth={1.8} />
        </button>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-control border border-danger/20 bg-danger-soft p-3 ui-body-sm text-danger">
          {error}
        </p>
      ) : null}
      <p className="mt-5 ui-label font-semibold text-ink">Add to a class</p>
      {available.length ? <label className="mt-3 block">
        <span className="ui-field-label">Class</span>
        <select className="ui-control ui-control-md focus-ring w-full" value={classId}
          onChange={(event) => setClassId(event.target.value)}>
          <option value="">Select a teaching class</option>
          {available.map((classItem) => (
            <option key={classItem.id} value={String(classItem.id)}>
              {classItem.title}{classItem.subject ? ' · ' + classItem.subject : ''}
            </option>
          ))}
        </select>
      </label> : null}
      {available.length ? <label className="mt-3 block">
        <span className="ui-field-label">Student access in this class</span>
        <select value={visibility} onChange={(event) => setVisibility(event.target.value)}
          className="ui-control ui-control-md focus-ring w-full">
          {resourceVisibilityOptions.map((option) =>
            <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <span role="status" className="ui-field-help">{visibilityHint(visibility)}</span>
      </label> : null}
      {available.length ? (
        <button type="button" onClick={() => onShare(selectedClass, visibility)}
          disabled={!selectedClass || Boolean(sharingClassId)}
          className="ui-control ui-control-md ui-button focus-ring mt-3 w-full justify-center border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-45">
          <Plus size={15} aria-hidden="true" />
          {sharingClassId ? 'Adding to class…' : 'Add to selected class'}
        </button>
      ) : (
        <div className="mt-3 rounded-control border border-dashed border-line bg-white px-3 py-3">
          <p className="ui-meta text-muted">
            {directoryStatus === 'loading'
              ? 'Checking your teaching classes…'
              : directoryStatus === 'error' && !teachingClasses.length
                ? 'Could not refresh teaching classes. Retry the class directory above.'
                : teachingClasses.length
                  ? 'This resource is already attached to all of your teaching classes.'
                  : 'Create a teaching class before adding resources.'}
          </p>
          {!teachingClasses.length && directoryStatus !== 'loading' && directoryStatus !== 'error' ? (
            <Link to="/classes/new" className="focus-ring mt-2 inline-flex rounded-[6px] ui-label text-brand hover:underline">
              Create class
            </Link>
          ) : null}
        </div>
      )}
      {item.serverAsset ? (
        <div className="mt-5 border-t border-line pt-4">
          <p className="ui-label font-semibold text-ink">Currently used in</p>
          {item.attachments?.length ? (
            <div className="mt-2 space-y-2">
              {item.attachments.map((attachment) => (
                <div key={attachment.id} className="flex items-center justify-between gap-2 rounded-control bg-subtle px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate ui-body-sm font-medium text-ink">{attachment.className}</p>
                    <p className="ui-meta text-muted">{attachment.visibility === 'class-visible' ? 'Students can view' : 'Restricted access'}</p>
                  </div>
                  <button type="button" disabled={Boolean(deletingKey)} onClick={() => onDetach(attachment)}
                    className="focus-ring shrink-0 rounded-control border border-line bg-white px-3 py-2 ui-label text-danger hover:bg-danger-soft disabled:opacity-50">
                    {deletingKey === attachment.id ? 'Removing…' : 'Remove from class'}
                  </button>
                </div>
              ))}
            </div>
          ) : <p className="mt-1 ui-body-sm text-muted">Not attached to any class.</p>}
          <div className="mt-4 rounded-control border border-danger/15 bg-danger-soft/30 p-3">
            <p className="ui-body-sm font-medium text-ink">Remove the original file</p>
            <p className="mt-1 ui-meta text-muted">
              Delete from Library only after removing class attachments. Files used in recorded lessons cannot be removed, so students can still replay them.
            </p>
            <button type="button" onClick={onDelete}
              disabled={Boolean(deletingKey) || Boolean(item.attachments?.length)}
              className="focus-ring mt-3 inline-flex items-center gap-2 rounded-control border border-danger/30 bg-white px-3 py-2 ui-label font-semibold text-danger hover:bg-danger-soft disabled:cursor-not-allowed disabled:opacity-40">
              <Trash2 size={15} aria-hidden="true" />
              {deletingKey === item.id ? 'Deleting…' : 'Delete from Library'}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={onDelete}
          disabled={Boolean(item.classes?.length)}
          className="focus-ring mt-4 inline-flex items-center gap-2 rounded-control border border-danger/30 bg-white px-3 py-2 ui-label text-danger disabled:opacity-40">
          <Trash2 size={15} aria-hidden="true" /> Remove demo entry
        </button>
      )}
    </div>
  )
}

function ResourceRow({ item, shareOpen, teachingClasses, directoryStatus, onToggleShare, onShare, onDetach, onDelete, error, sharingClassId, deletingKey }) {
  const triggerRef = useRef(null)
  const close = () => { onToggleShare(); triggerRef.current?.focus() }
  return (
    <article className="border-b border-line px-4 py-4 transition-colors last:border-b-0 hover:bg-subtle/40 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <ResourceIcon type={item.type} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h3 className="max-w-full truncate text-[14px] font-semibold text-ink sm:max-w-[410px]" title={item.name}>{item.name}</h3>
              <TypeBadge item={item} />
            </div>
            <p className="mt-1 ui-meta text-muted">{item.size} · {item.lastUsed}</p>
            <p className="mt-1 flex items-center gap-1.5 truncate ui-meta text-muted">
              <UsersRound size={13} aria-hidden="true" />
              {item.classes.length ? 'Shared with ' + item.classes.join(', ') : 'Private in your Library'}
            </p>
          </div>
        </div>
        <button
          type="button"
          ref={triggerRef}
          onClick={onToggleShare}
          aria-expanded={shareOpen}
          aria-haspopup="dialog"
          aria-label={'Manage ' + item.name}
          className="ui-control ui-control-sm ui-button focus-ring self-start border-brand/30 bg-white text-brand hover:bg-brand-soft sm:self-auto"
        >
          <Share2 size={15} strokeWidth={1.8} aria-hidden="true" />
          Manage <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>
      {shareOpen && typeof document !== 'undefined' ? createPortal(
        <div className="fixed inset-0 z-[85] grid place-items-center bg-[#0D1730]/40 px-3 py-5 sm:px-6">
          <ShareMenu
            item={item}
            teachingClasses={teachingClasses}
            directoryStatus={directoryStatus}
            onShare={onShare}
            onDetach={onDetach}
            onDelete={onDelete}
            error={error}
            onClose={close}
            sharingClassId={sharingClassId}
            deletingKey={deletingKey}
          />
        </div>, document.body,
      ) : null}
    </article>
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
  const directory = useClassroomDirectory()
  const fileInputRef = useRef(null)
  const linkButtonRef = useRef(null)
  const session = getAuthSession()
  const [resources, setResources] = useState(() => getLibraryResources(libraryData.resources, session?.userId))
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [shareId, setShareId] = useState('')
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkTitle, setLinkTitle] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [shareError, setShareError] = useState('')
  const [libraryError, setLibraryError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [sharingKey, setSharingKey] = useState('')
  const [deletingKey, setDeletingKey] = useState('')
  const [storageUsage, setStorageUsage] = useState(null)
  const deleteLock = useRef(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [shareNotice, setShareNotice] = useState('')
  const uploadLock = useRef(false)
  const shareLock = useRef(false)

  useEffect(() => {
    // The Library component can survive account changes on the same device.
    // Never carry a previous teacher's links into the new teacher's state.
    const ownLocal = getLibraryResources(libraryData.resources, session?.userId)
    if (session?.authSource !== 'django') {
      setStorageUsage(null)
      setResources(ownLocal)
      return undefined
    }
    setResources(ownLocal.filter((item) => !item.serverAsset))
    setStorageUsage(null)
    let active = true
    const accountId = session.userId
    void fetchLibraryStorageUsage().then((result) => {
      if (active && getAuthSession()?.userId === accountId && result.ok)
        setStorageUsage(result.usage)
    })
    fetchLibraryAssets().then((result) => {
      if (!active || getAuthSession()?.userId !== accountId) return
      if (!result.ok) {
        setLibraryError(result.error)
        return
      }

      setLibraryError('')
      const localLinks = getLibraryResources([], accountId)
        .filter((item) => !item.serverAsset && item.type === 'link')
      setResources([...result.assets, ...localLinks])
    })

    return () => { active = false }
  }, [session?.authSource, session?.userId])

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
    if (!selected.length || uploadLock.current) return
    event.target.value = ''

    if (session?.authSource === 'django') {
      uploadLock.current = true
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
          if (!result.ok || !result.asset) {
            errors.push(file.name + ': ' + (result.error || 'Upload failed.'))
            continue
          }
          additions.push(result.asset)
          knownNames.push(result.asset.name)
        }
        if (additions.length) {
          setResources((current) => [
            ...additions,
            ...current.filter((item) => !additions.some((asset) => asset.id === item.id)),
          ])
          setShareId(additions[additions.length - 1].id)
          setFilter('all')
          void fetchLibraryStorageUsage().then((usage) => {
            if (getAuthSession()?.userId === session.userId && usage.ok)
              setStorageUsage(usage.usage)
          })
        }
        setShareNotice(additions.length
          ? additions.length + ' file(s) saved in My Library. Select a class and its visibility to share.'
          : '')
        if (errors.length) setLibraryError(errors.join(' | '))
      } finally {
        uploadLock.current = false
        setUploading(false)
        setUploadProgress('')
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
    if (!name || !/^https?:\/\/\S+$/i.test(url)) {
      setLibraryError('Enter a title and a valid https:// or http:// link.')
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

  async function detachResource(item, attachment) {
    if (!item?.serverAsset || !attachment?.id || deleteLock.current) return
    if (!window.confirm('Remove ' + item.name + ' from ' + attachment.className +
      '? Saved teaching history is protected and cannot be removed.')) return
    deleteLock.current = true
    const accountId = session?.userId
    setDeletingKey(attachment.id)
    setLibraryError('')
    setShareNotice('')
    try {
      const result = await deleteServerResource(attachment.classId, attachment.id)
      if (getAuthSession()?.userId !== accountId) return
      if (!result.ok) {
        setLibraryError(result.error || 'This material cannot be removed from that class.')
        return
      }
      setResources((current) => current.map((entry) => {
        if (entry.id !== item.id) return entry
        const attachments = (entry.attachments || []).filter((row) => row.id !== attachment.id)
        return {
          ...entry,
          attachments,
          classIds: [...new Set(attachments.map((row) => row.classId))],
          classes: [...new Set(attachments.map((row) => row.className))],
        }
      }))
      setShareNotice(item.name + ' removed from ' + attachment.className + '. Its original remains in your Library.')
    } finally {
      deleteLock.current = false
      setDeletingKey('')
    }
  }

  async function removeFromLibrary(item) {
    if (!item || deleteLock.current) return
    if (item.classes?.length || item.attachments?.length) {
      setLibraryError('Remove this file from its classes first. Previously taught material may be protected.')
      return
    }
    if (!window.confirm('Delete ' + item.name + ' from My Library? This permanently removes its original upload and cannot be undone.')) return
    deleteLock.current = true
    setDeletingKey(item.id)
    setLibraryError('')
    setShareNotice('')
    const accountId = session?.userId
    try {
      if (item.serverAsset) {
        const result = await deleteLibraryAsset(item.assetId)
        if (getAuthSession()?.userId !== accountId) return
        if (!result.ok) {
          setLibraryError(result.error || 'Could not delete the original upload.')
          return
        }
        void fetchLibraryStorageUsage().then((usage) => {
          if (getAuthSession()?.userId === accountId && usage.ok)
            setStorageUsage(usage.usage)
        })
      } else {
        saveLibraryResources(
          resources.filter((entry) => !entry.serverAsset && entry.id !== item.id),
          accountId,
        )
      }
      setResources((current) => current.filter((entry) => entry.id !== item.id))
      setShareId('')
      setShareNotice(item.name + ' removed from My Library.')
    } finally {
      deleteLock.current = false
      setDeletingKey('')
    }
  }

  async function shareResourceToClass(resourceId, classItem, visibility) {
    const resource = resources.find((item) => item.id === resourceId)
    if (!resource || !classItem?.id || shareLock.current) return
    if (!window.confirm('Attach ' + resource.name + ' to ' + classItem.title + '? ' + visibilityHint(visibility))) return
    shareLock.current = true
    setShareError('')
    setShareNotice('')
    const key = resourceId + ':' + classItem.id
    setSharingKey(key)
    try {
      const result = classItem.serverBacked
        ? await createClassResource(classItem.id, resource, visibility)
        : shareResourceWithClass(classItem.id, resource, visibility)
      if (!result.ok) {
        setShareError(result.error || 'Could not share this resource.')
        return
      }
      setResources((current) => {
        const next = current.map((item) =>
          item.id === resourceId
            ? { ...item,
                classes: [...new Set([...(item.classes || []), classItem.title])],
                classIds: [...new Set([...(item.classIds || []), String(classItem.id)])],
                attachments: item.serverAsset && result.resource
                  ? [...(item.attachments || []).filter((entry) =>
                    entry.classId !== String(classItem.id)), {
                    id: String(result.resource.id), classId: String(classItem.id),
                    className: classItem.title, visibility,
                  }]
                  : item.attachments,
              }
            : item)
        if (!resource.serverAsset) {
          saveLibraryResources(next.filter((item) => !item.serverAsset), session?.userId)
        }
        return next
      })
      setShareNotice(resource.name + ' attached to ' + classItem.title + '. ' + visibilityHint(visibility))
      setShareId('')
    } finally {
      shareLock.current = false
      setSharingKey('')
    }
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-wide ui-page">
        <ClassroomLoadNotice directory={directory} compact />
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
              ref={linkButtonRef}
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

        {uploadProgress ? <p role="status" className="mt-3 ui-body-sm text-muted">{uploadProgress}</p> : null}
        {shareNotice ? <p role="status" className="mt-3 ui-body-sm text-success-strong">{shareNotice}</p> : null}
        {shareError || libraryError ? (
          <div role="alert" className="mt-4 rounded-row border border-danger/20 bg-danger-soft px-3 py-2.5 ui-body-sm text-danger">
            {shareError || libraryError}
          </div>
        ) : null}

        {session?.authSource === 'django' && storageUsage ? (
          <section className="mt-5 rounded-panel border border-line bg-white p-4 shadow-panel" aria-label="Library storage used">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-control bg-brand-soft text-brand">
                  <HardDrive size={18} aria-hidden="true" />
                </span>
                <div>
                  <p className="ui-label font-semibold text-ink">Original file storage</p>
                  <p className="ui-meta text-muted">Uploaded files only · saved lesson ink and previews are separate</p>
                </div>
              </div>
              <p className="shrink-0 ui-label font-semibold text-ink">
                {(storageUsage.used / (1024 * 1024)).toFixed(1)} MB
                <span className="font-normal text-muted"> / {(storageUsage.quota / (1024 * 1024 * 1024)).toFixed(1)} GB</span>
              </p>
            </div>
            <div role="progressbar" aria-label="Original upload storage usage"
              aria-valuemin={0} aria-valuemax={100}
              aria-valuenow={Math.min(100, Math.round(storageUsage.used / Math.max(storageUsage.quota, 1) * 100))}
              className="mt-3 h-2 overflow-hidden rounded-full bg-subtle">
              <div className="h-full rounded-full bg-brand transition-all"
                style={{ width: Math.min(100, storageUsage.used / Math.max(storageUsage.quota, 1) * 100) + '%' }} />
            </div>
          </section>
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
                {filtered.length} {filtered.length === 1 ? 'resource' : 'resources'}
              </p>
            </div>
            <span className="hidden items-center gap-1.5 ui-meta text-muted sm:inline-flex">
              <Clock3 size={14} strokeWidth={1.8} />
              Recently used first
            </span>
          </div>

          {filtered.length ? (
            <div>
              {filtered.map((item) => (
                <ResourceRow
                  key={item.id}
                  item={item}
                  shareOpen={shareId === item.id}
                  teachingClasses={teachingClasses}
                  directoryStatus={directory.status}
                  onToggleShare={() => setShareId((current) => current === item.id ? '' : item.id)}
                  onShare={(classItem, visibility) => shareResourceToClass(item.id, classItem, visibility)}
                  onDetach={(attachment) => detachResource(item, attachment)}
                  onDelete={() => removeFromLibrary(item)}
                  error={shareError || libraryError}
                  deletingKey={deletingKey}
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
          linkButtonRef.current?.focus()
        }}
        onAdd={handleAddLink}
      />
    </WorkspaceShell>
  )
}

export default LibraryPage
