import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Monitor } from 'lucide-react'
import BoardShell from '../components/BoardShell'
import SharedBoardTeachingDesk from '../components/SharedBoardTeachingDesk'
import { independentBoard } from '../lib/classroomAccessApi'

export default function IndependentBoardPage() {
  const [turn, setTurn] = useState(null)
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

  async function claim(event) {
    event.preventDefault()
    if (busy || !/^[0-9]{12}$/.test(pin)) return
    setBusy(true)
    setMessage('')
    setPin('')
    const result = await independentBoard(pin, classCode.trim())
    setBusy(false)
    if (result.ok && result.data.id) setTurn(result.data)
    else setMessage(result.error || 'Could not confirm board access. Refresh before trying again.')
  }

  if (turn) return <SharedBoardTeachingDesk key={turn.id} shift={turn} busy={false}
    onFinish={() => close('Lesson saved to Class Memory. This board is disconnected.')} />

  return <BoardShell compact>
    <form onSubmit={claim} className="rounded-panel border border-line bg-surface p-5 shadow-app sm:p-8">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><Monitor size={23} aria-hidden="true" /></span>
        <h1 className="ui-section-title text-ink">Open a teaching board</h1>
      </div>
      <p id="board-pin-help" className="mt-5 text-sm leading-6 text-muted">Get your daily PIN and class code from your own device.</p>
      <label htmlFor="board-class-code" className="mt-5 block text-sm font-semibold">Class code</label>
      <input id="board-class-code" autoComplete="off" value={classCode} onChange={event => setClassCode(event.target.value.toUpperCase().slice(0,12))}
        className="focus-ring mt-2 w-full rounded-lg border border-line px-3 py-3 text-center font-mono text-lg" />
      <label htmlFor="board-pin" className="mt-5 block text-sm font-semibold">Daily PIN</label>
      <input id="board-pin" inputMode="numeric" type="password" autoComplete="off" value={pin} aria-describedby="board-pin-help board-pin-effect"
        onChange={event => setPin(event.target.value.replace(/\s/g, ''))}
        className="focus-ring mt-2 w-full rounded-lg border border-line px-3 py-3 text-center text-xl tracking-widest" />
      <p id="board-pin-effect" className="mt-2 text-[13px] leading-5 text-muted">Only this class’s shared materials will open. Any personal sign-in on this board will end.</p>
      {message && <p role="status" className="mt-3 rounded-lg bg-subtle p-3 text-sm">{message}</p>}
      <button disabled={busy || !/^[0-9]{12}$/.test(pin) || !classCode.trim()} className="focus-ring mt-5 w-full rounded-lg bg-brand p-3 font-semibold text-white disabled:opacity-50">
        {busy ? 'Checking…' : 'Start lesson'}
      </button>
    </form>
    {!busy && <Link to="/classroom" className="focus-ring mx-auto mt-4 block w-fit rounded-lg px-3 py-2 text-sm font-semibold text-brand hover:underline">Open an institution board</Link>}
  </BoardShell>
}
