import '../styles/PersonalRoutine.css'
import { confirmAction } from '../lib/feedback.js'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Plus, Pencil, Trash2 } from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import { subscribeToAuthChanges, getAuthRevision } from '../lib/localAuth'
import DailyBoardPin from '../components/DailyBoardPin'
import { loadPersonalRoutine, savePersonalRoutine, deletePersonalRoutine } from '../lib/classroomAccessApi'

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const field = 'focus-ring mt-1 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm'
const secondary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 text-sm font-semibold text-brand'
function dateLabel(value) {
  return new Date(value + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
}
function blank(data, day) {
  return { classroom: data.classes[0]?.id || '', date: data.today, weekday: day, starts_at: '09:00', ends_at: '09:45', location: '', repeat: true }
}

export default function PersonalRoutinePage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <Routine key={revision} />
}

function Routine() {
  const [data, setData] = useState(null)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [day, setDay] = useState(null)
  const [view, setView] = useState('today')
  const editor = useRef(null)
  const editing = Boolean(form)
  useEffect(() => {
    if (!editing) return
    const dialog = editor.current
    dialog.showModal()
    return () => dialog.close()
  }, [editing])
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    loadPersonalRoutine().then(result => {
      if (!active) return
      if (result.ok) {
        setData(result.data)
        setDay(current => current ?? (new Date(result.data.today + 'T12:00:00').getDay() + 6) % 7)
      } else setError(result.error || 'Could not load your routine.')
    })
    return () => { active = false }
  }, [retry])
  const classes = new Map((data?.classes || []).map(item => [String(item.id), item]))
  async function save(event) {
    event.preventDefault()
    if (busy) return
    if (form.ends_at.slice(0,5) <= form.starts_at.slice(0,5)) {
      setError('End time must be later than start time.')
      return
    }
    setBusy(true); setError('')
    const { id, repeat, ...payload } = form
    const result = await savePersonalRoutine({ ...payload, weekday: repeat ? Number(payload.weekday) : null, date: repeat ? null : payload.date }, id)
    setBusy(false)
    if (result.uncertain) { setRetry(n=>n+1); setForm(null) }
    if (!result.ok) { setError(result.error || 'Could not save the lesson.'); return }
    setData(old => ({ ...old, slots: [...old.slots.filter(slot => slot.id !== result.data.id), result.data] }))
    if (view !== 'today' || !(repeat ? Number(payload.weekday) === today : payload.date === data.today)) {
      setView(repeat ? 'weekly' : 'dated')
    }
    if (repeat) setDay(Number(payload.weekday))
    setForm(null)
  }
  async function remove(slot) {
    if (!await confirmAction('Remove this lesson from your personal routine? Saved lessons will not be deleted.')) return
    setBusy(true); setError('')
    const result = await deletePersonalRoutine(slot.id)
    setBusy(false)
    if (result.ok) setData(old => ({ ...old, slots: old.slots.filter(item => item.id !== slot.id) }))
    else { if (result.uncertain) setRetry(n=>n+1); setError(result.error || 'Could not remove the lesson.') }
  }
  const today = data ? (new Date(data.today + 'T12:00:00').getDay() + 6) % 7 : null
  const slots = (data?.slots || []).filter(slot => {
    if (view === 'today') return slot.weekday === today || slot.date === data.today
    return view === 'weekly' ? slot.weekday === day : Boolean(slot.date)
  }).sort((a, b) => {
    if (view === 'dated') {
      const past = Number(a.date < data.today) - Number(b.date < data.today)
      if (past || a.date !== b.date) return past || a.date.localeCompare(b.date)
    }
    return a.starts_at.localeCompare(b.starts_at)
  })
  function edit(slot) {
    setError('')
    setForm(slot ? {
      ...slot, repeat: slot.weekday !== null, date: slot.date || data.today, weekday: slot.weekday ?? day,
    } : { ...blank(data, view === 'today' ? today : day), repeat: view !== 'dated' })
  }
  function cancel() {
    if (!busy) { setForm(null); setError('') }
  }
  return <WorkspaceShell label="My routine" hideClassShortcuts>
    <main className="routine ui-container-standard ui-page">
      <Link to="/classes" className="routine-back"><ArrowLeft size={15} /> Classes</Link>
      <header>
        <h1 className="ui-page-title">My routine</h1>
        <Link className="text-sm font-semibold text-brand" to="/institution-routine">Institution routine</Link>
        <div className="routine-actions">
          <DailyBoardPin />
          {data?.classes.length > 0 && <button className="routine-primary" disabled={busy} onClick={() => edit()}>
            <Plus size={16} /> Add lesson
          </button>}
        </div>
      </header>
      {error && !form && <div role="alert" className="my-4 text-sm text-danger">
        {error} <button className="font-semibold underline" onClick={() => { setError(''); setRetry(n => n + 1) }}>Retry loading</button>
      </div>}
      {!data && !error && <p role="status">Loading your routine…</p>}
      {data && <section className="routine-plan">
        <header>
          <div role="group" aria-label="Routine view" className="routine-switch">
            {[['today','Today'],['weekly','Weekly'],['dated','Specific dates']].map(([value,label]) => (
              <button key={value} onClick={() => setView(value)} aria-pressed={view === value}>{label}</button>
            ))}
          </div>
          <span>{view === 'today' && dateLabel(data.today) + ' · '}Nepal time</span>
        </header>
        {view === 'weekly' && <div className="routine-week" role="group" aria-label="Weekday">
          {days.map((label,i) => {
            const count = data.slots.filter(slot => slot.weekday === i).length
            return <button key={label} onClick={() => setDay(i)} aria-pressed={day === i}
              aria-label={label + ', ' + count + (count === 1 ? ' lesson' : ' lessons')}>
              {label.slice(0,3)}<span>{label.slice(3)}</span><small>{count}</small>
            </button>
          })}
        </div>}
        <div key={view + (view === 'weekly' ? day : '')} className="routine-agenda">
          {slots.length ? <ul>
            {slots.map(slot => {
              const name = classes.get(String(slot.classroom))?.name || 'Personal class'
              const from = slot.starts_at.slice(0,5)
              return <li key={slot.id}>
                <div className="routine-time">{from} – {slot.ends_at.slice(0,5)}
                  {view === 'dated' && <small>{dateLabel(slot.date)}{slot.date < data.today && ' · Past'}</small>}
                  {view === 'today' && <small>{slot.date ? 'One-time' : 'Weekly'}</small>}
                </div>
                <div><strong>{name}</strong>{slot.location && <small>{slot.location}</small>}</div>
                <div className="routine-actions">
                  <Link to={'/classes/' + slot.classroom + '/start'} aria-label={'Teach ' + name}>Teach</Link>
                  <button aria-label={'Edit ' + name + ' at ' + from} title="Edit lesson" disabled={busy} onClick={() => edit(slot)}><Pencil size={16}/></button>
                  <button aria-label={'Remove ' + name + ' at ' + from} title="Remove lesson" disabled={busy} onClick={() => remove(slot)}><Trash2 size={16}/></button>
                </div>
              </li>
            })}
          </ul> : <div role="status" className="routine-empty">
            {!data.classes.length ? <Link to="/classes/new">Create a personal class</Link>
              : view === 'today' ? 'No lessons today' : view === 'dated' ? 'No one-time lessons' : 'No lessons on ' + days[day]}
          </div>}
        </div>
      </section>}
      <footer><span>Personal classes</span><Link to="/board">Open personal board</Link></footer>
      {form && <dialog ref={editor} className="routine-editor" aria-labelledby="routine-title"
        onCancel={event => { event.preventDefault(); cancel() }}>
        <form onSubmit={save}>
          <h2 id="routine-title">{form.id ? 'Edit lesson' : 'Add lesson'}</h2>
          <fieldset disabled={busy}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Class<select required className={field} value={form.classroom} onChange={e=>setForm({...form,classroom:e.target.value})}>{data.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="text-sm font-medium">Repeats<select className={field} value={form.repeat?'weekly':'once'} onChange={e=>setForm({...form,repeat:e.target.value==='weekly'})}><option value="weekly">Every week</option><option value="once">One date</option></select></label>
            {form.repeat ? <label className="text-sm font-medium">Weekday<select className={field} value={form.weekday} onChange={e=>setForm({...form,weekday:Number(e.target.value)})}>{days.map((d,i)=><option key={d} value={i}>{d}</option>)}</select></label> : <label className="text-sm font-medium">Date<input required type="date" className={field} value={form.date||data.today} onChange={e=>setForm({...form,date:e.target.value})}/></label>}
            <label className="text-sm font-medium">Location (optional)<input className={field} maxLength={120} value={form.location} placeholder="e.g. College room 203" onChange={e=>setForm({...form,location:e.target.value})}/></label>
            <label className="text-sm font-medium">From<input required type="time" className={field} value={form.starts_at.slice(0,5)} onChange={e=>setForm({...form,starts_at:e.target.value})}/></label>
            <label className="text-sm font-medium">To<input required type="time" className={field} value={form.ends_at.slice(0,5)} onChange={e=>setForm({...form,ends_at:e.target.value})}/></label>
          </div>
          </fieldset>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="routine-actions justify-end">
            <button type="button" className={secondary} disabled={busy} onClick={cancel}>Cancel</button>
            <button className="routine-primary" disabled={busy}>{busy ? 'Saving…' : 'Save lesson'}</button>
          </div>
        </form>
      </dialog>}
    </main>
  </WorkspaceShell>
}
