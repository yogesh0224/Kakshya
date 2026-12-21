import { useRef, useState } from 'react'
import { Monitor, X } from 'lucide-react'
import { manageBoardPin } from '../lib/classroomAccessApi'

export default function BoardPinButton({ item }) {
  const dialog = useRef(null)
  const [pass, setPass] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(0)

  async function update(method) {
    if (method === 'DELETE' && !window.confirm('Cancel this PIN? If a board is connected, this ends its lesson and saves only the changes already synced.')) return
    const sequence = ++request.current
    setBusy(true)
    setError('')
    const result = await manageBoardPin(item.id, method, pass?.id)
    if (sequence !== request.current) return
    setBusy(false)
    if (!result.ok) {
      setPass(null)
      setError(result.error)
      return
    }
    setPass(result.data)
  }

  return <>
    <button type="button" onClick={() => { dialog.current.showModal(); update('GET') }}
      className="focus-ring inline-flex min-h-[42px] items-center gap-2 rounded-[9px] border border-line bg-white px-4 text-[13px] font-semibold text-brand hover:bg-subtle">
      <Monitor size={16} aria-hidden="true" /> Board PIN
    </button>
    <dialog ref={dialog} aria-labelledby="pin-heading" onClose={() => { request.current++; setPass(null) }}
      className="m-auto w-[min(92vw,440px)] rounded-2xl bg-white p-6 text-ink shadow-panel backdrop:bg-black/40">
      <div className="flex items-start justify-between gap-3">
        <h2 id="pin-heading" className="break-words text-lg font-semibold">{item.name} · Board PIN</h2>
        <button type="button" aria-label="Close" className="focus-ring p-1" onClick={() => dialog.current.close()}><X size={18}/></button>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted">On the classroom board, open <strong className="text-ink">{window.location.host}/board</strong>. Enter the PIN to start this class with your presentation materials and whiteboard.</p>
      <div aria-live="polite" className="my-5">
        {busy ? 'Checking…' : error ? <p role="alert">{error}</p> : pass?.expired ?
          'Access expired. Close the previous pass before starting again.' : pass?.connected ?
          'Board connected. Finish on the board to save the full lesson.' : pass?.pin ?
          <p className="rounded-xl bg-brand-soft py-4 text-center font-mono text-2xl font-semibold tracking-wide text-brand">{pass.pin.match(/.{4}/g).join(' ')}</p> :
          pass?.id ? 'A PIN is pending. A new PIN replaces it.' : null}
      </div>
      <p className="text-xs leading-5 text-muted">One use. Expires at midnight Nepal time. Board access lasts up to four hours or until midnight. Keep the PIN private.</p>
      <div className="mt-5 flex flex-wrap gap-3 text-sm font-semibold">
        {error ? <button type="button" onClick={() => update('GET')}>Refresh status</button> :
          !pass?.connected && !pass?.expired && <button type="button" disabled={busy} onClick={() => update('POST')}
            className="focus-ring rounded-lg bg-brand px-4 py-3 text-white disabled:opacity-50">{pass?.id ? 'Replace PIN' : 'Generate PIN'}</button>}
        {pass?.id && <button type="button" className="focus-ring rounded-lg border border-line px-4 py-3 text-danger-strong"
          disabled={busy} onClick={() => update('DELETE')}>{pass.connected ? 'End board lesson' : 'Cancel board access'}</button>}
      </div>
    </dialog>
  </>
}
