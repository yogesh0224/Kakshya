import { useEffect, useRef, useState } from 'react'
import { FilePlus2, Link2, UploadCloud, X } from 'lucide-react'
import { createClassResource } from '../lib/classResourcesApi'
import { fetchLibraryAssets, uploadLibraryAsset } from '../lib/libraryAssetsApi'
import { resourceVisibilityOptions, visibilityHint } from '../lib/resourceVisibility'

const supportedFile = /\.(pdf|pptx|png|jpe?g|webp)$/i

// Inline class-scoped composer, not a second Library workflow. Never declares
// a material shared until Django has confirmed the write.
export default function ClassMaterialComposer({ classItem, onClose, onAdded, initialMode = 'existing' }) {
  const headingRef = useRef(null)
  const busyRef = useRef(false)
  const [mode, setMode] = useState(initialMode)
  const [assets, setAssets] = useState([])
  const [assetsBusy, setAssetsBusy] = useState(initialMode === 'existing')
  const [assetId, setAssetId] = useState('')
  const [file, setFile] = useState(null)
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [visibility, setVisibility] = useState('teacher-private')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  useEffect(() => {
    // Upload and web-link setup do not depend on the Library list.
    // A failed Library GET must not interrupt a new teacher's first upload.
    if (mode !== 'existing') return undefined
    let active = true
    setAssetsBusy(true)
    fetchLibraryAssets().then((result) => {
      if (!active) return
      setAssetsBusy(false)
      if (!result.ok) setError(result.error || 'Could not load your Library.')
      else {
        setError('')
        setAssets(result.assets)
        setAssetId((current) => current || result.assets[0]?.assetId || '')
      }
    }).catch(() => {
      if (!active) return
      setAssetsBusy(false)
      setError('Could not load your Library. You can still upload a file or add a web link.')
    })
    return () => { active = false }
  }, [mode])

  async function save(event) {
    event.preventDefault()
    if (busyRef.current || !classItem.serverBacked || classItem.operationalStatus !== 'active') return
    if (mode === 'existing' && !assetId) { setError('Choose a Library file first.'); return }
    if (mode === 'upload' && (!file || !supportedFile.test(file.name))) {
      setError('Choose a PDF, PPTX, PNG, JPG or WebP file. Legacy PPT is not supported.')
      return
    }
    if (mode === 'link' && (!title.trim() || !/^https?:\/\/\S+/i.test(url.trim()))) {
      setError('Enter a name and a valid https:// or http:// URL.')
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
        if (!upload.ok || !upload.asset) { setError(upload.error || 'File upload failed.'); return }
        resource = upload.asset
      } else {
        resource = assets.find((item) => item.assetId === assetId)
        if (!resource) { setError('The selected Library file is unavailable. Refresh and try again.'); return }
      }
      const created = await createClassResource(classItem.id, resource, visibility)
      if (!created.ok || !created.resource) {
        setError(created.error || 'Kakshya could not attach this material.')
        return
      }
      onAdded(created.resource)
    } catch {
      setError('Could not reach Kakshya. Check the connection and try again.')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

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
        <fieldset className="grid gap-2 sm:grid-cols-3">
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
              disabled={assetsBusy} onChange={(event) => setAssetId(event.target.value)}>
              {!assets.length ? <option value="">{assetsBusy ? 'Loading Library…' : 'No uploaded files — use Upload file instead'}</option> : null}
              {assets.map((item) => <option key={item.id} value={item.assetId}>{item.name}</option>)}
            </select>
          </label>
        ) : mode === 'upload' ? (
          <label className="block">
            <span className="ui-field-label">PDF, PPTX, PNG, JPG or WebP</span>
            <input type="file" accept=".pdf,.pptx,.png,.jpg,.jpeg,.webp"
              onChange={(event) => { setFile(event.target.files?.[0] || null); setError('') }}
              className="ui-control ui-control-md focus-ring w-full" />
            <span className="ui-field-help">Uploaded files stay in My Library and can be reused.</span>
          </label>
        ) : (
          <div className="grid gap-3">
            <label className="block"><span className="ui-field-label">Reference title</span>
              <input className="ui-control ui-control-md focus-ring w-full" value={title}
                onChange={(event) => setTitle(event.target.value)} placeholder="e.g. SQL documentation" />
            </label>
            <label className="block"><span className="ui-field-label">Web address</span>
              <input type="url" className="ui-control ui-control-md focus-ring w-full" value={url}
                onChange={(event) => setUrl(event.target.value)} placeholder="https://…" />
            </label>
          </div>
        )}
        <label className="block">
          <span className="ui-field-label">Who can access this material?</span>
          <select className="ui-control ui-control-md focus-ring w-full" value={visibility}
            onChange={(event) => setVisibility(event.target.value)}>
            {resourceVisibilityOptions.map((option) =>
              <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <span role="status" className="ui-field-help">{visibilityHint(visibility)}</span>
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
