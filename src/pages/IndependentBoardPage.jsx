import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import EntryLayout from '../components/EntryLayout'
import SharedBoardTeachingDesk from '../components/SharedBoardTeachingDesk'
import { independentBoard } from '../lib/classroomAccessApi'

export default function IndependentBoardPage() {
  const [turn, setTurn] = useState(null)
  const [choices, setChoices] = useState(null)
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
    const result = await independentBoard(pin, '', id ? { class_id: id } : { choose_class: true })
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

  return <EntryLayout board title={choices ? 'Choose a class' : 'Personal board'}>
    <form onSubmit={claim}>
      {choices ? <>
        <div className="mt-3 grid gap-2">
          {choices.map(item => <button key={item.id} type="button" disabled={busy} onClick={() => claim(null, item.id)}
            className="focus-ring flex items-center justify-between gap-4 rounded-lg border border-line p-4 text-left hover:border-brand hover:bg-brand-soft disabled:opacity-50">
            <span><strong className="block">{item.name}</strong>{item.institution && <span className="text-sm text-muted">{item.institution}</span>}</span><span className="text-sm font-semibold text-brand">Open →</span>
          </button>)}
          {!choices.length && <p className="text-sm text-muted">No active personal classes.</p>}
        </div>
        <button type="button" className="focus-ring mt-5 text-sm font-semibold text-brand" onClick={() => { setChoices(null); setPin('') }}>Use another PIN</button>
      </> : <>
        <p id="board-pin-help" className="mb-3 text-sm leading-5 text-muted">Enter the 12-digit daily PIN from your personal Kakshya account.</p>
        <label htmlFor="board-pin" className="block text-sm font-semibold">Daily PIN</label>
        <input id="board-pin" inputMode="numeric" type="password" autoComplete="off" value={pin} aria-describedby="board-pin-help board-pin-effect"
          onChange={event => setPin(event.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
          className="focus-ring w-full rounded-lg border border-line px-3 py-3 text-center text-xl tracking-widest" />
        <button disabled={busy || !/^[0-9]{12}$/.test(pin)} className="entry-primary focus-ring mt-5 w-full rounded-lg bg-brand p-3 font-semibold text-white disabled:opacity-50">
          {busy ? 'Checking…' : 'Continue'}
        </button>
        <p id="board-pin-effect" className="mt-3 text-xs leading-5 text-muted">Starting a class signs out personal accounts on this board.</p>
      </>}
      {message && <p role="status" className="mt-3 rounded-lg bg-subtle p-3 text-sm">{message}</p>}
    </form>
    {!busy && <p className="entry-return"><Link to="/classroom">Institution board</Link></p>}
  </EntryLayout>
}
