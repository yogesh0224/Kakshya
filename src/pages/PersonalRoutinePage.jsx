import { confirmAction } from '../lib/feedback.js'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Plus, Pencil, Trash2 } from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import { subscribeToAuthChanges, getAuthRevision } from '../lib/localAuth'
import DailyBoardPin from '../components/DailyBoardPin'
import { loadPersonalRoutine, savePersonalRoutine, deletePersonalRoutine } from '../lib/classroomAccessApi'

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const field = 'focus-ring mt-1 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm'
const secondary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 text-sm font-semibold text-brand'
function dateLabel(value) {
  return new Date(value + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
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
  const [view, setView] = useState('weekly')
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
    setBusy(true); setError('')
    const { id, repeat, ...payload } = form
    const result = await savePersonalRoutine({ ...payload, weekday: repeat ? Number(payload.weekday) : null, date: repeat ? null : payload.date }, id)
    setBusy(false)
    if (result.uncertain) { setRetry(n=>n+1); setForm(null) }
    if (!result.ok) { setError(result.error || 'Could not save the lesson.'); return }
    setData(old => ({ ...old, slots: [...old.slots.filter(slot => slot.id !== result.data.id), result.data] }))
    setView(repeat ? 'weekly' : 'dated')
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
  const slots = (data?.slots || []).filter(slot => view === 'weekly' ? slot.weekday === day : slot.date).sort((a,b) =>
    (a.date || '').localeCompare(b.date || '') || a.starts_at.localeCompare(b.starts_at))
  function add() { setError(''); setForm({ ...blank(data, day), repeat: view === 'weekly' }) }
  return <WorkspaceShell label="My routine" hideClassShortcuts>
    <main className="ui-container-standard ui-page space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><Link to="/classes" className="text-sm font-medium text-brand">← Classes</Link><h1 className="ui-page-title mt-2 text-ink">My routine</h1>
          <p className="mt-1 text-sm text-muted">Personal classes · Nepal time</p></div>
        <DailyBoardPin />
      </header>
      {error && <div role="alert" className="rounded-lg border border-danger/20 bg-danger-soft p-3 text-sm text-danger">{error}{!data && <button className="ml-3 font-semibold underline" onClick={() => {setError('');setRetry(n=>n+1)}}>Retry</button>}</div>}
      {!data && !error && <p role="status" className="text-sm text-muted">Loading your routine…</p>}
      {data && <section className="overflow-hidden rounded-panel border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <div className="flex gap-1 rounded-lg bg-subtle p-1" aria-label="Routine view">
            {[['weekly','Weekly'],['dated','Specific dates']].map(([value,label]) => <button key={value} onClick={() => {setView(value);setForm(null)}} aria-pressed={view===value} className={'focus-ring rounded-md px-3 py-2 text-sm font-semibold '+(view===value?'bg-white text-brand shadow-sm':'text-muted')}>{label}</button>)}
          </div>
          <button onClick={add} disabled={!data.classes.length || busy} className="focus-ring inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Plus size={16}/> Add lesson</button>
        </div>
        {view==='weekly' && <div className="grid grid-cols-7 divide-x divide-line border-b border-line">
          {days.map((label,i) => <button key={label} onClick={()=>{setDay(i);setForm(null)}} aria-pressed={day===i}
            className={'focus-ring py-3 text-sm font-semibold '+(day===i?'bg-brand-soft text-brand':'text-muted hover:bg-subtle')}><span className="hidden sm:inline">{label}</span><span className="sm:hidden">{label.slice(0,3)}</span><span className="block text-xs font-normal">{data.slots.filter(s=>s.weekday===i).length}</span></button>)}
        </div>}
        {form && <form onSubmit={save} className="space-y-4 border-b border-line bg-subtle/50 p-4 sm:p-5">
          <h2 className="font-semibold text-ink">{form.id ? 'Edit lesson' : 'Add lesson'}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Class<select required className={field} value={form.classroom} onChange={e=>setForm({...form,classroom:e.target.value})}>{data.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="text-sm font-medium">Repeats<select className={field} value={form.repeat?'weekly':'once'} onChange={e=>setForm({...form,repeat:e.target.value==='weekly'})}><option value="weekly">Every week</option><option value="once">One date</option></select></label>
            {form.repeat ? <label className="text-sm font-medium">Weekday<select className={field} value={form.weekday} onChange={e=>setForm({...form,weekday:Number(e.target.value)})}>{days.map((d,i)=><option key={d} value={i}>{d}</option>)}</select></label> : <label className="text-sm font-medium">Date<input required type="date" className={field} value={form.date||data.today} onChange={e=>setForm({...form,date:e.target.value})}/></label>}
            <label className="text-sm font-medium">Location (optional)<input className={field} maxLength={120} value={form.location} placeholder="e.g. College room 203" onChange={e=>setForm({...form,location:e.target.value})}/></label>
            <label className="text-sm font-medium">From<input required type="time" className={field} value={form.starts_at} onChange={e=>setForm({...form,starts_at:e.target.value})}/></label>
            <label className="text-sm font-medium">To<input required type="time" className={field} value={form.ends_at} onChange={e=>setForm({...form,ends_at:e.target.value})}/></label>
          </div>
          <div className="flex justify-end gap-2"><button type="button" className={secondary} onClick={()=>setForm(null)}>Cancel</button><button disabled={busy} className="focus-ring rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy?'Saving…':'Save lesson'}</button></div>
        </form>}
        {slots.length ? <ul className="divide-y divide-line">
          {slots.map(slot=><li key={slot.id} className="flex flex-wrap items-center gap-3 p-4 sm:gap-5">
            <div className="min-w-[100px] text-sm font-medium text-ink">{slot.starts_at.slice(0,5)} – {slot.ends_at.slice(0,5)}{slot.date && <p className="text-xs text-muted">{dateLabel(slot.date)}</p>}</div>
            <div className="min-w-[140px] flex-1"><p className="font-semibold text-ink">{classes.get(String(slot.classroom))?.name}</p>{slot.location && <p className="text-xs text-muted">{slot.location}</p>}</div>
            <Link to={'/classes/'+slot.classroom+'/start'} className="text-sm font-semibold text-brand">Teach</Link>
            <button type="button" aria-label="Edit lesson" disabled={busy} className="focus-ring rounded-md p-2 text-muted hover:bg-brand-soft" onClick={()=>setForm({...slot,repeat:slot.weekday!==null,date:slot.date||data.today,weekday:slot.weekday??day})}><Pencil size={16}/></button>
            <button type="button" aria-label="Remove lesson" disabled={busy} className="focus-ring rounded-md p-2 text-danger hover:bg-danger-soft" onClick={()=>remove(slot)}><Trash2 size={16}/></button>
          </li>)}
        </ul> : <div className="p-8 text-center"><CalendarDays className="mx-auto mb-3 text-muted" size={26}/><p className="font-semibold text-ink">{data.classes.length?'No lessons planned':'Create a personal class first'}</p>{!data.classes.length && <Link to="/classes/new" className="mt-2 inline-block text-sm font-semibold text-brand">Create class</Link>}</div>}
        <p className="border-t border-line px-4 py-3 text-xs text-muted">Your routine is a reminder. You can start a personal class anytime, and teaching does not stop at its scheduled end.</p>
      </section>}
      <p className="text-sm text-muted">Institution-managed schedules remain in your institution workspace. On a shared device open <Link to="/board" className="font-semibold text-brand">the personal board</Link> and enter your daily PIN.</p>
    </main>
  </WorkspaceShell>
}
