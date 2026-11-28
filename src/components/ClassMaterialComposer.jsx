import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { FilePlus2, Link2, UploadCloud, X } from 'lucide-react'
import { createClassResource } from '../lib/classResourcesApi'
import { safeExternalHttpUrl } from '../lib/safeExternalHttpUrl'
import { fetchLibraryAssets, uploadLibraryAsset } from '../lib/libraryAssetsApi'
import { resourceVisibilityOptions, visibilityHint } from '../lib/resourceVisibility'

const supportedFile = /\.(pdf|pptx|png|jpe?g|webp)$/i

// Inline class-scoped composer, not a second Library workflow. Never declares
// a material shared until Django has confirmed the write.
export default function ClassMaterialComposer({ classItem, onClose, onAdded }) {
  const headingRef = useRef(null)
  const busyRef = useRef(false)
  const generation = useRef(0)
  const owner = useRef(getAuthSession()?.userId || '')
  const [scopeLost, setScopeLost] = useState(false)
  const isCurrent = (ticket) => ticket === generation.current && Boolean(owner.current) && owner.current === getAuthSession()?.userId
  useLayoutEffect(() => {
    const unsubscribe = subscribeToAuthChanges(() => {
      if (owner.current === getAuthSession()?.userId) return
      generation.current += 1
      owner.current = ''
      setAssets([]); setAssetId(''); setFile(null); setTitle(''); setUrl(''); setScopeLost(true)
    })
    return () => { generation.current += 1; unsubscribe() }
  }, [])
  const [mode, setMode] = useState('existing')
  const [assets, setAssets] = useState([])
  const [assetsBusy, setAssetsBusy] = useState(true)
  const [assetId, setAssetId] = useState('')
  const [file, setFile] = useState(null)
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [visibility, setVisibility] = useState('teacher-private')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    headingRef.current?.focus()
    let active = true
    const ticket = generation.current
    fetchLibraryAssets().then((result) => {
      if (!active || !isCurrent(ticket)) return
      setAssetsBusy(false)
      if (!result.ok) setError(result.error || 'Could not load your Library.')
      else {
        // Preserve any upload acknowledged while the directory was loading.
        // The initial selection is empty; never reset a deliberate selection.
        setAssets((current) => [...current, ...result.assets.filter((item) =>
          !current.some((known) => known.assetId === item.assetId))])
      }
    })
    return () => { active = false }
  }, [])

  async function save(event) {
    event.preventDefault()
    const ticket = generation.current
    if (busyRef.current || !isCurrent(ticket) || scopeLost || !classItem.serverBacked || classItem.operationalStatus !== 'active') return
    if (mode === 'existing' && !assetId) { setError('Choose a Library file first.'); return }
    if (mode === 'upload' && (!file || !supportedFile.test(file.name))) {
      setError('Choose a PDF, PPTX, PNG, JPG or WebP file. Legacy PPT is not supported.')
      return
    }
    if (mode === 'link' && (!title.trim() || !safeExternalHttpUrl(url))) {
      setError('Enter a name and an HTTP(S) link without embedded credentials.')
      return
    }

    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      let resource
      if (mode === 'link') {
        resource = { type: 'link', name: title.trim(), sourceUrl: url.trim() }
      } else if (mode === 'upload') {
        const upload = await uploadLibraryAsset(file)
        if (!isCurrent(ticket)) return
        if (!upload.ok || !upload.asset) { setError(upload.error || 'File upload failed.'); return }
        resource = upload.asset
        // Upload and class attachment are separate server writes. Keep the
        // acknowledged original selected so a failed attach never reuploads.
        setAssets((current) => [resource, ...current.filter((item) => item.assetId !== resource.assetId)])
        setAssetId(resource.assetId); setMode('existing'); setFile(null)
      } else {
        resource = assets.find((item) => item.assetId === assetId)
        if (!resource) { setError('The selected Library file is unavailable. Refresh and try again.'); return }
      }
      if (!isCurrent(ticket)) return
      const created = await createClassResource(classItem.id, resource, visibility)
      if (!isCurrent(ticket)) return
      if (!created.ok || !created.resource) {
        setError((created.error || 'Kakshya could not attach this material.') +
          (mode === 'upload' ? ' The uploaded original is in My Library. Check class materials before retrying the attachment.' : ''))
        return
      }
      onAdded(created.resource)
    } catch {
      if (isCurrent(ticket)) setError('Could not reach Kakshya. Check the connection and class materials before retrying.')
    } finally {
      busyRef.current = false
      if (isCurrent(ticket)) setBusy(false)
    }
  }

  if (scopeLost) return <section role="alert" className="mt-4 rounded-panel border border-line bg-white p-4">
    <p className="ui-body-sm text-danger">Your account changed. Close this form and reopen class materials.</p>
    <button type="button" onClick={onClose} className="mt-2 ui-button focus-ring">Close</button>
  </section>

  return (
    <section aria-labelledby="attach-class-material-title"
      className="mt-4 rounded-panel border border-brand/25 bg-white p-4 shadow-panel sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 ref={headingRef} tabIndex={-1} id="attach-class-material-title" className="ui-panel-title text-ink">
          Add material to {classItem.name || classItem.title}
        </h3>
        <button type="button" onClick={onClose} disabled={busy}
          aria-label="Close add material" className="ui-icon-button focus-ring text-muted"><X size={18} /></button>
      </div>
      <p className="mt-1 ui-body-sm text-muted">
        Upload a new file, attach one you own, or add a web reference without leaving this class.
      </p>
      {error ? <p role="alert" className="mt-3 ui-field-error">{error}</p> : null}
      <form onSubmit={save} className="mt-4 grid gap-4">
        <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-3">
          <legend className="mb-2 ui-field-label">Material source</legend>
          {[['existing', 'From My Library', FilePlus2], ['upload', 'Upload file', UploadCloud], ['link', 'Web link', Link2]].map(([kind, text, Icon]) => (
            <label key={kind} className={'focus-within:ring-2 focus-within:ring-brand flex min-h-11 cursor-pointer items-center gap-2 rounded-control border px-3 py-2 ui-label ' +
              (mode === kind ? 'border-brand bg-brand-soft text-brand' : 'border-line text-muted')}>
              <input type="radio" name="class-attachment-source" value={kind}
                checked={mode === kind} onChange={() => { setMode(kind); setError('') }} />
              <Icon size={16} /> {text}
            </label>
          ))}
        </fieldset>

        {mode === 'existing' ? (
          <label className="block">
            <span className="ui-field-label">Your uploaded Library files</span>
            <select className="ui-control ui-control-md focus-ring w-full" value={assetId}
              disabled={assetsBusy || busy} onChange={(event) => setAssetId(event.target.value)}>
              <option value="">{assetsBusy ? 'Loading Library…' : assets.length ? 'Choose a file' : 'No uploaded files — use Upload file instead'}</option>
              {assets.map((item) => <option key={item.id} value={item.assetId}>{item.name}</option>)}
            </select>
          </label>
        ) : mode === 'upload' ? (
          <label className="block">
            <span className="ui-field-label">PDF, PPTX, PNG, JPG or WebP</span>
            <input type="file" disabled={busy} accept=".pdf,.pptx,.png,.jpg,.jpeg,.webp"
              onChange={(event) => { setFile(event.target.files?.[0] || null); setError('') }}
              className="ui-control ui-control-md focus-ring w-full" />
            <span className="ui-field-help">Uploaded files stay in My Library and can be reused.</span>
          </label>
        ) : (
          <div className="grid gap-3">
            <label className="block"><span className="ui-field-label">Reference title</span>
              <input className="ui-control ui-control-md focus-ring w-full" disabled={busy} value={title}
                onChange={(event) => setTitle(event.target.value)} placeholder="e.g. SQL documentation" />
            </label>
            <label className="block"><span className="ui-field-label">Web address</span>
              <input type="url" className="ui-control ui-control-md focus-ring w-full" disabled={busy} value={url}
                onChange={(event) => setUrl(event.target.value)} placeholder="https://…" />
            </label>
          </div>
        )}
        <label className="block">
          <span className="ui-field-label">Who can access this material?</span>
          <select className="ui-control ui-control-md focus-ring w-full" disabled={busy} value={visibility}
            onChange={(event) => setVisibility(event.target.value)}>
            {resourceVisibilityOptions.map((option) =>
              <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <span role="status" className="ui-field-help">{visibilityHint(visibility)}</span>
          {classItem.organizationId && <span className="ui-field-help">
            {visibility === 'teacher-private' ? 'Not available on the room board.' : 'Available on the room board during your authorized teaching turn.'}
          </span>}
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose}
            className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand">Cancel</button>
          <button type="submit" disabled={busy || (mode === 'existing' && (assetsBusy || !assetId))}
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white disabled:opacity-50"
            aria-busy={busy}>{busy ? 'Saving to class…' : 'Add to this class'}</button>
        </div>
      </form>
    </section>
  )
}
