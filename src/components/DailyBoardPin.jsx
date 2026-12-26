import { confirmAction } from '../lib/feedback.js'
import { useEffect, useId, useRef, useState } from 'react'
import { LockKeyhole, X } from 'lucide-react'
import { getPortableTeacherPin, manageBoardPin, nepalDate } from '../lib/classroomAccessApi'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'

export default function DailyBoardPin({ item, label = 'Daily board PIN', compact = false }) {
  const id = useId()
  const modal = useRef(null)
  const version = useRef(0)
  const [boardPass, setBoardPass] = useState(null)
  const [pin, setPin] = useState('')
  const [date, setDate] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hide = () => { version.current++; setPin(''); setBusy(false); setError('') }
  useEffect(() => {
    const listener = () => { if (document.hidden) hide() }
    document.addEventListener('visibilitychange', listener)
    const unsubscribe = subscribeToAuthChanges(() => { hide(); setBoardPass(null); modal.current?.close() })
    return () => { version.current++; document.removeEventListener('visibilitychange', listener); unsubscribe() }
  }, [])
  useEffect(() => {
    if (!pin) return
    const timeout = setTimeout(hide, 30000)
    return () => clearTimeout(timeout)
  }, [pin])
  async function reveal(rotate = false) {
    if (rotate && !await confirmAction('Replace today’s PIN? The previous PIN will no longer start lessons.')) return
    const ticket = ++version.current
    const account = getAuthSession()?.userId
    setBusy(true); setError(''); setPin(''); setBoardPass(null)
    try {
      const result = await getPortableTeacherPin(rotate)
      const status = item ? await manageBoardPin(item.id) : null
      if (ticket !== version.current || !account || account !== getAuthSession()?.userId || document.hidden) return
      if (result.ok && result.data?.local_date === nepalDate() && /^[0-9]{12}$/.test(result.data?.pin)) {
        setPin(result.data.pin); setDate(result.data.local_date)
        if (status?.ok) setBoardPass(status.data)
      } else setError(result.error || 'Could not retrieve your daily PIN.')
    } catch {
      if (ticket === version.current) setError('Could not connect. Try again.')
    } finally {
      if (ticket === version.current) setBusy(false)
    }
  }
  async function closeBoard() {
    if (!boardPass?.id || !await confirmAction('Close this board? Only already synced changes will be saved.')) return
    const ticket = ++version.current
    setBusy(true)
    try {
      const result = await manageBoardPin(item.id, 'DELETE', boardPass.id)
      if (ticket !== version.current) return
      if (result.ok) setBoardPass(null)
      else setError(result.error || 'Could not close the board.')
    } finally { if (ticket === version.current) setBusy(false) }
  }
  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => { modal.current.showModal(); void reveal() }}
      className="focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 text-[13px] font-semibold text-brand hover:bg-brand-soft">
      <LockKeyhole size={16}/>{label}
    </button>
    <dialog ref={modal} aria-labelledby={id} onClose={hide}
      className="m-auto w-[min(92vw,440px)] max-h-[90dvh] overflow-auto rounded-2xl border border-line bg-white p-5 text-ink shadow-app backdrop:bg-black/40 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-xl font-semibold">Your daily PIN</h2>
        <button type="button" aria-label="Close" onClick={() => modal.current.close()} className="focus-ring rounded-lg p-2 text-muted"><X size={20}/></button>
      </div>
      <p className="mt-2 text-sm text-muted">{compact ? 'Enter on the classroom board after approval.' : 'On a shared board, enter this PIN to open a personal class or an assigned institution lesson. On your own device, simply start teaching.'}</p>
      {pin ? <div className="my-5 rounded-xl bg-brand-soft p-4 text-center">
        <p className="select-all font-mono text-2xl font-semibold tracking-wide text-brand">{pin.match(/.{4}/g).join(' ')}</p>
        <p className="mt-2 text-xs text-muted">Valid on {date} · Nepal time</p>
      </div> : <button type="button" disabled={busy} onClick={() => reveal()}
        className="focus-ring my-4 w-full rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Getting PIN…' : 'Show PIN'}</button>}
      {error && <p role="alert" className="my-3 text-sm text-danger-strong">{error}</p>}
      {item && <div className="rounded-lg border border-line p-3">
        <p className="text-sm font-semibold">{item.name || item.title}</p>
        <p className="mt-1 break-all text-sm text-muted">Open {window.location.host}/board, enter your PIN and choose this class.</p>
      </div>}
      {boardPass?.connected && <div className="mt-3 rounded-lg border border-line p-3 text-sm">
        <p className="font-semibold">Board connected</p>
        <p className="mt-1 text-xs text-muted">Finish on the board to save all changes.</p>
        <button type="button" disabled={busy} onClick={closeBoard} className="mt-2 text-xs font-semibold text-danger-strong">Close remotely</button>
      </div>}
      <p className="mt-3 text-xs text-muted">Keep private · hides in 30 seconds</p>
      <button type="button" disabled={busy} onClick={() => reveal(true)} className="focus-ring mt-3 text-xs font-semibold text-brand underline">Replace PIN</button>
    </dialog>
  </>
}
