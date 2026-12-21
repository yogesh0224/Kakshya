import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Monitor } from 'lucide-react'
import SharedBoardTeachingDesk from '../components/SharedBoardTeachingDesk'
import { independentBoard } from '../lib/classroomAccessApi'

export default function IndependentBoardPage() {
  const [turn, setTurn] = useState(null)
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
    if (busy || pin.length !== 12) return
    setBusy(true)
    setMessage('')
    setPin('')
    const result = await independentBoard(pin)
    setBusy(false)
    if (result.ok && result.data.id) setTurn(result.data)
    else setMessage(result.error || 'Could not confirm board access. Refresh before trying again.')
  }

  if (turn) return <SharedBoardTeachingDesk key={turn.id} shift={turn} busy={false}
    onFinish={() => close('Lesson saved to Class Memory. This board is disconnected.')} />

  return <main className="grid min-h-screen place-items-center bg-canvas p-5 text-ink">
    <form onSubmit={claim} className="w-full max-w-md rounded-2xl border border-line bg-white p-7 shadow-panel">
      <Monitor className="mb-5 text-brand" size={30} aria-hidden="true" />
      <h1 className="text-2xl font-semibold tracking-tight">Open a teaching board</h1>
      <p className="mt-2 text-sm leading-6 text-muted">On your own device, open your class and select <strong>Board PIN</strong>. Enter it here to start your lesson. This signs out any personal account on this board.</p>
      <label htmlFor="board-pin" className="mt-6 block text-sm font-semibold">One-time PIN</label>
      <input id="board-pin" inputMode="numeric" type="password" autoComplete="off" value={pin}
        onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 12))}
        className="focus-ring mt-2 w-full rounded-lg border border-line px-3 py-3 text-center text-xl tracking-widest" />
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
      <button disabled={busy || pin.length !== 12} className="focus-ring mt-5 w-full rounded-lg bg-brand p-3 font-semibold text-white disabled:opacity-50">
        {busy ? 'Checking…' : 'Start lesson'}
      </button>
      <Link to="/classroom" className="focus-ring mt-5 block text-center text-sm font-semibold text-brand">Open an institution board</Link>
    </form>
  </main>
}
