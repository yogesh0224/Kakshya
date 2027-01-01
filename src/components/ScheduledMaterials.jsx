import { useLayoutEffect, useRef, useState } from 'react'
import { fetchLibraryAssets } from '../lib/libraryAssetsApi'
import { requestKakshya } from '../lib/authenticateApi'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'

export default function ScheduledMaterials({ entry }) {
  const dialog = useRef(null)
  const request = useRef(0)
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  function clear() {
    request.current++
    setFiles([])
    setBusy(false)
    setNotice('')
  }
  useLayoutEffect(() => {
    const unsubscribe = subscribeToAuthChanges(() => {
      dialog.current?.close()
      clear()
    })
    return () => {
      request.current++
      unsubscribe()
    }
  }, [entry.id])

  async function load() {
    const ticket = ++request.current
    dialog.current.showModal()
    setBusy(true)
    const result = await fetchLibraryAssets()
    if (ticket !== request.current) return
    setBusy(false)
    if (!result.ok) return setNotice(result.error)
    setFiles(result.assets)
    if (!result.assets.length) setNotice('Upload a file to My Library first.')
  }
  async function prepare(event) {
    event.preventDefault()
    if (busy) return
    const asset = event.currentTarget.elements.asset.value
    const ticket = ++request.current
    setBusy(true)
    try {
      const { response, payload } = await requestKakshya(
        '/api/institution-routine/' + entry.id + '/materials/' + asset + '/',
        { method: 'POST', csrf: true, body: {}, timeoutMs: 15000, expectedAuthRevision: getAuthRevision() },
      )
      if (ticket === request.current)
        setNotice(
          response.ok && payload?.ready
            ? 'Ready on your class board.'
            : payload?.detail || 'Could not prepare this file.',
        )
    } catch {
      if (ticket === request.current)
        setNotice('Could not confirm the attachment. Check your connection and retry.')
    } finally {
      if (ticket === request.current) setBusy(false)
    }
  }
  return (
    <>
      <button type="button" className="focus-ring min-h-10 text-sm font-semibold text-brand" onClick={load}>
        Prepare materials
      </button>
      <dialog
        ref={dialog}
        onClose={clear}
        aria-label="Prepare classroom materials"
        className="m-auto w-full max-w-md rounded-lg p-6 backdrop:bg-black/30"
      >
        <form onSubmit={prepare} className="space-y-4">
          <h2 className="font-semibold">{entry.name}</h2>
          <p className="text-sm">
            Attach a file from My Library for presentation. It stays linked to this class for your future
            lessons.
          </p>
          {!!files.length && (
            <select
              name="asset"
              required
              aria-label="Library file"
              className="w-full rounded border p-2"
              defaultValue=""
              onChange={() => setNotice('')}
            >
              <option value="">Choose a file</option>
              {files.map((file) => (
                <option key={file.assetId} value={file.assetId}>
                  {file.name} · {file.size}
                </option>
              ))}
            </select>
          )}
          <p role="status" className="text-sm">
            {busy ? 'Please wait…' : notice}
          </p>
          <div className="flex justify-end gap-4">
            <button type="button" onClick={() => dialog.current.close()}>
              Close
            </button>
            <button disabled={busy || !files.length} className="font-semibold text-brand disabled:opacity-50">
              Attach file
            </button>
          </div>
        </form>
      </dialog>
    </>
  )
}
