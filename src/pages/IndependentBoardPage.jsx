import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Monitor } from 'lucide-react'
import BoardShell from '../components/BoardShell'
import SharedBoardTeachingDesk from '../components/SharedBoardTeachingDesk'
import { independentBoard } from '../lib/classroomAccessApi'

export default function IndependentBoardPage() {
  const [turn, setTurn] = useState(null)
  const [choices, setChoices] = useState(null)
  const [legacy, setLegacy] = useState(false)
  const [classCode, setClassCode] = useState('')
  const [pin, setPin] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(true)

  function close(text) {
    setTurn(null)
    setMessage(text)
  }

  useEffect(() => {
    let active = true
    let timer
    async function check() {
      const result = await independentBoard()
      if (!active) return
      setBusy(false)
      if (!turn) {
        if (result.ok && result.data.id) setTurn(result.data)
        else if (!result.ok && result.status !== 403) setMessage(result.error)
        return
      }
      if ((result.ok && result.data.id !== turn.id) || [401, 403].includes(result.status)) {
        close('Board access ended. Check saved lessons on your own device.')
        return
      }
      timer = window.setTimeout(check, 10000)
    }
    if (turn) timer = window.setTimeout(check, 10000)
    else void check()
    const expiry = turn && window.setTimeout(() => close('Board time expired. Check saved lessons on your own device.'),
      Math.max(0, Date.parse(turn.expires_at) - Date.now()))
    return () => { active = false; clearTimeout(timer); clearTimeout(expiry) }
  }, [turn])

  useEffect(() => {
    if (!choices) return
    const clear = () => { setChoices(null); setPin(''); setMessage('Enter your PIN again.') }
    const timer = setTimeout(clear, 60000)
    const hidden = () => { if (document.hidden) clear() }
    document.addEventListener('visibilitychange', hidden)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', hidden) }
  }, [choices])

  async function claim(event, id) {
    event?.preventDefault()
    if (busy || !/^[0-9]{12}$/.test(pin)) return
    setBusy(true)
    setMessage('')
    const result = await independentBoard(pin, legacy ? classCode.trim() : '', id ? { class_id: id } : legacy ? {} : { choose_class: true })
    setBusy(false)
    if (result.ok && result.data.id) {
      setPin(''); setChoices(null); setTurn(result.data)
    } else if (result.ok && Array.isArray(result.data.classes)) {
      setChoices(result.data.classes)
    } else {
      setPin(''); setChoices(null)
      setMessage(result.error || 'Could not confirm board access. Enter your PIN again.')
    }
  }

  if (turn) return <SharedBoardTeachingDesk key={turn.id} shift={turn} busy={false}
    onFinish={() => close('Lesson saved to Class Memory. This board is disconnected.')} />

  return <BoardShell compact>
    <form onSubmit={claim} className="rounded-panel border border-line bg-surface p-5 shadow-app sm:p-8">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><Monitor size={23} aria-hidden="true" /></span>
        <h1 className="ui-section-title text-ink">Open a teaching board</h1>
      </div>
      {choices ? <>
        <h2 className="mt-6 text-lg font-semibold text-ink">Choose your class</h2>
        <div className="mt-3 grid gap-2">
          {choices.map(item => <button key={item.id} type="button" disabled={busy} onClick={() => claim(null, item.id)}
            className="focus-ring flex items-center justify-between gap-4 rounded-lg border border-line p-4 text-left hover:border-brand hover:bg-brand-soft disabled:opacity-50">
            <span><strong className="block">{item.name}</strong>{item.institution && <span className="text-sm text-muted">{item.institution}</span>}</span><span className="text-sm font-semibold text-brand">Open →</span>
          </button>)}
          {!choices.length && <p className="text-sm text-muted">No active personal classes. Create a class from your own device.</p>}
        </div>
        <button type="button" className="focus-ring mt-5 text-sm font-semibold text-brand" onClick={() => { setChoices(null); setPin('') }}>Use another PIN</button>
      </> : <>
        <p id="board-pin-help" className="mt-4 text-sm leading-6 text-muted">Enter the daily PIN from your personal Kakshya account.</p>
        {legacy && <><label htmlFor="board-class-code" className="mt-4 block text-sm font-semibold">Class code (optional for old one-time PIN)</label>
          <input id="board-class-code" autoComplete="off" value={classCode} onChange={event => setClassCode(event.target.value.toUpperCase().slice(0,12))}
            className="focus-ring mt-2 w-full rounded-lg border border-line px-3 py-3 text-center font-mono text-lg" /></>}
        <label htmlFor="board-pin" className="mt-5 block text-sm font-semibold">Daily PIN</label>
        <input id="board-pin" inputMode="numeric" type="password" autoComplete="off" value={pin} aria-describedby="board-pin-help board-pin-effect"
          onChange={event => setPin(event.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
          className="focus-ring mt-2 w-full rounded-lg border border-line px-3 py-3 text-center text-xl tracking-widest" />
        <button disabled={busy || !/^[0-9]{12}$/.test(pin)} className="focus-ring mt-5 w-full rounded-lg bg-brand p-3 font-semibold text-white disabled:opacity-50">
          {busy ? 'Checking…' : legacy ? 'Start lesson' : 'Continue'}
        </button>
        <p id="board-pin-effect" className="mt-3 text-xs leading-5 text-muted">You’ll open only your selected class. Personal logins on this board will end when teaching starts.</p>
        <button type="button" className="focus-ring mt-3 text-xs text-muted underline" onClick={() => setLegacy(!legacy)}>{legacy ? 'Use daily PIN only' : 'Use an older board PIN or class code'}</button>
      </>}
      {message && <p role="status" className="mt-3 rounded-lg bg-subtle p-3 text-sm">{message}</p>}
    </form>
    {!busy && <Link to="/classroom" className="focus-ring mx-auto mt-4 block w-fit rounded-lg px-3 py-2 text-sm font-semibold text-brand hover:underline">Open an institution board</Link>}
  </BoardShell>
}
