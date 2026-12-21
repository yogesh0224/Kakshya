import { useId, useRef, useState } from 'react'
import { Monitor, X } from 'lucide-react'
import { manageBoardPin } from '../lib/classroomAccessApi'

export default function BoardPinButton({ item }) {
  const heading = useId()
  const name = item.name || item.title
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

  if (!item.serverBacked || item.organizationId || item.ownershipScope === 'institution' ||
      item.archived || (item.operationalStatus && item.operationalStatus !== 'active')) return null

  return <>
    <button type="button" aria-haspopup="dialog" aria-label={'Generate board PIN for ' + name} onClick={() => { dialog.current.showModal(); update('GET') }}
      className="focus-ring inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-brand/20 bg-brand-soft px-3 text-[13px] font-semibold text-brand hover:border-brand/50">
      <Monitor size={16} aria-hidden="true" /> Generate board PIN
    </button>
    <dialog ref={dialog} aria-labelledby={heading} onClose={() => { request.current++; setPass(null) }}
      className="m-auto w-[min(92vw,440px)] max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-5 text-ink shadow-app sm:p-6 backdrop:bg-black/40">
      <div className="flex items-start justify-between gap-3">
        <h2 id={heading} className="min-w-0 break-words ui-section-title">
          One-time board PIN
          <span className="mt-1 block text-sm font-medium tracking-normal text-muted">{name}</span>
        </h2>
        <button type="button" aria-label="Close" className="ui-icon-button focus-ring shrink-0 rounded-lg text-muted hover:bg-subtle" onClick={() => dialog.current.close()}><X size={18}/></button>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted">Open <strong className="break-all text-ink">{window.location.host}/board</strong> on the classroom screen. Enter the PIN there to start teaching.</p>
      <div aria-live="polite" className="my-4 text-sm leading-6 empty:hidden">
        {busy ? 'Checking…' : error ? <p role="alert" className="rounded-lg bg-danger-soft p-3 text-danger-strong">{error}</p> : pass?.expired ?
          'Access expired. Close the previous pass before starting again.' : pass?.connected ?
          'Board connected. Finish on the board to save the full lesson.' : pass?.pin ?
          <p className="rounded-xl bg-brand-soft py-4 text-center whitespace-nowrap font-mono text-xl font-semibold tracking-wide sm:text-2xl text-brand">{pass.pin.match(/.{4}/g).join(' ')}</p> :
          pass?.id ? 'A PIN is pending. A new PIN replaces it.' : null}
      </div>
      <p className="text-xs leading-5 text-muted">Use once before midnight in Nepal. Access ends after four hours or at midnight, whichever comes first.</p>
      <div className="mt-5 flex flex-wrap gap-3 text-sm font-semibold">
        {error ? <button type="button" className="ui-control ui-button focus-ring text-brand" onClick={() => update('GET')}>Refresh status</button> :
          !pass?.pin && !pass?.connected && !pass?.expired && <button type="button" disabled={busy} onClick={() => update('POST')}
            className="focus-ring rounded-lg bg-brand px-4 py-3 text-white disabled:opacity-50">{pass?.id ? 'Replace PIN' : 'Generate PIN'}</button>}
        {pass?.id && <button type="button" className="focus-ring rounded-lg border border-line px-4 py-3 text-danger-strong"
          disabled={busy} onClick={() => update('DELETE')}>{pass.connected ? 'End board lesson' : 'Cancel PIN'}</button>}
      </div>
    </dialog>
  </>
}
