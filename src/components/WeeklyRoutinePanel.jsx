import { useEffect, useState } from 'react'
import { CalendarDays, Check, ChevronDown, Plus, RefreshCw, X } from 'lucide-react'
import {
  createWeeklyRoutine, loadWeeklyRoutines, nepalDate,
  skipWeeklyRoutineDate, updateWeeklyRoutine,
} from '../lib/classroomAccessApi'

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const repeatPresets = [
  { label: 'Sun–Fri school week', days: [0, 1, 2, 3, 4, 6] },
  { label: 'Mon–Fri', days: [0, 1, 2, 3, 4] },
  { label: 'Every day', days: [0, 1, 2, 3, 4, 5, 6] },
  { label: 'Weekends', days: [5, 6] },
]
const matchesDays = (left, right) =>
  left.length === right.length && left.every((day) => right.includes(day))
const primary = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#155EEF] px-4 text-[13px] font-semibold text-white disabled:opacity-50'
const secondary = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[13px] font-semibold text-ink disabled:opacity-50'
const input = 'focus-ring min-h-11 w-full rounded-xl border border-line bg-white px-3 text-[14px] text-ink'

const blank = (classroom) => ({
  class_id: classroom?.id || '', room_id: '', teacher_id: '',
  subject: classroom?.subject || '', label: 'Teaching period',
  weekdays: [0, 1, 2, 3, 4, 6], start_time: '08:00', end_time: '09:00',
  effective_from: nepalDate(), effective_until: '',
  auto_prepare: true, enabled: true,
})

const previewDays = (value) => days.filter((_, i) => value.includes(i)).join(', ')

export default function WeeklyRoutinePanel({
  orgId, classroom, rooms = [], eligibleTeachers = [], onChanged, onOpenRooms,
}) {
  const [routines, setRoutines] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState('')
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [skipId, setSkipId] = useState('')
  const [skipDate, setSkipDate] = useState(nepalDate)
  const [skipReason, setSkipReason] = useState('No class')

  const availableRooms = rooms.filter((room) =>
    room.enabled && room.classes?.some((klass) => klass.id === classroom?.id))
  const classRoutines = routines.filter((item) => item.class_id === classroom?.id)

  useEffect(() => {
    let active = true
    if (!orgId) return undefined
    setLoading(true)
    setError('')
    loadWeeklyRoutines(orgId).then((res) => {
      if (!active) return
      setLoading(false)
      if (res.ok) setRoutines(res.data?.routines || [])
      else setError(res.error || 'Cannot load weekly timetable.')
    })
    return () => { active = false }
  }, [orgId])

  async function reload() {
    const res = await loadWeeklyRoutines(orgId)
    if (res.ok) setRoutines(res.data?.routines || [])
    else setError(res.error || 'Cannot load weekly timetable.')
  }

  function startNew() {
    setError(''); setNotice('')
    setEditor('new')
    const initial = blank(classroom)
    setDraft({ ...initial, room_id: availableRooms[0]?.id || '' })
  }

  function startEdit(rule) {
    setError(''); setNotice('')
    setEditor(rule.id)
    setDraft({ ...rule, effective_until: rule.effective_until || '',
      teacher_id: rule.teacher_id || '' })
  }

  async function save(event) {
    event.preventDefault()
    if (!classroom || !draft || saving) return
    if (!draft.room_id || !draft.weekdays.length) {
      setError('Choose a room and at least one day.'); return
    }
    setSaving(true); setError('')
    const values = {
      class_id: classroom.id, room_id: draft.room_id, teacher_id: draft.teacher_id || null,
      subject: draft.subject || '', label: draft.label,
      weekdays: draft.weekdays, start_time: draft.start_time, end_time: draft.end_time,
      effective_from: draft.effective_from, effective_until: draft.effective_until || null,
      auto_prepare: draft.auto_prepare, enabled: draft.enabled,
    }
    const result = editor === 'new'
      ? await createWeeklyRoutine(orgId, values)
      : await updateWeeklyRoutine(orgId, editor, { ...values, revision: draft.revision })
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Could not save timetable.'); return }
    setEditor(''); setDraft(null)
    setNotice('Weekly timetable saved.')
    await reload()
    onChanged?.()
  }

  async function skip(event) {
    event.preventDefault()
    if (!skipId || saving) return
    if (!window.confirm('Skip this scheduled occurrence? Existing lessons will not be erased.')) return
    setSaving(true); setError(''); setNotice('')
    const result = await skipWeeklyRoutineDate(orgId, skipId, skipDate, skipReason)
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Could not skip that date.'); return }
    setSkipId('')
    setNotice('Class skipped on ' + skipDate + '.')
    onChanged?.()
  }

  if (!classroom) return null
  return <section aria-labelledby="weekly-routines-heading"
    className="rounded-panel border border-line bg-surface p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand">
          <CalendarDays size={19}/>
        </span>
        <div>
          <h3 id="weekly-routines-heading" className="text-[17px] font-bold text-ink">Weekly timetable</h3>
          <p className="text-[12px] text-muted">Set once. Repeats on selected days.</p>
        </div>
      </div>
      <button type="button" className={primary} disabled={loading || saving}
        onClick={startNew}><Plus size={16}/> Add weekly period</button>
    </div>

    {error && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger-strong">{error}</p>}
    {notice && <p role="status" className="mt-3 text-[13px] text-success-strong">{notice}</p>}
    {loading && <p className="mt-4 text-[13px] text-muted"><RefreshCw className="mr-2 inline" size={14}/> Loading timetable…</p>}

    {!loading && !classRoutines.length && editor !== 'new' &&
      <p className="mt-4 rounded-lg bg-subtle px-4 py-3 text-[13px] text-muted">
        No weekly periods for {classroom.name}. Add one to stop scheduling each day.
      </p>}

    {!loading && routines.length > 0 && <details className="mt-4 rounded-xl border border-line p-3">
      <summary className="focus-ring cursor-pointer text-[13px] font-semibold text-brand">
        All institution classes · {routines.filter((rule) => rule.enabled).length} active weekly periods
      </summary>
      <div className="mt-3 max-h-80 overflow-auto" role="region" aria-label="Institution weekly timetable">
        <table className="w-full min-w-[580px] border-collapse text-left text-[12px]">
          <thead className="text-muted">
            <tr className="border-b border-line">
              <th scope="col" className="py-2 pr-3">Class</th>
              <th scope="col" className="py-2 pr-3">Days</th>
              <th scope="col" className="py-2 pr-3">Time</th>
              <th scope="col" className="py-2 pr-3">Room</th>
              <th scope="col" className="py-2">Teacher</th>
            </tr>
          </thead>
          <tbody>
            {routines.filter((rule) => rule.enabled).map((rule) =>
              <tr key={rule.id} className="border-b border-line/60 text-ink">
                <td className="py-2 pr-3 font-semibold">{rule.class_name} · {rule.label}</td>
                <td className="py-2 pr-3">{previewDays(rule.weekdays)}</td>
                <td className="whitespace-nowrap py-2 pr-3">{rule.start_time}–{rule.end_time}</td>
                <td className="py-2 pr-3">{rule.room_name}</td>
                <td className="py-2">{rule.teacher_name || 'Any eligible class teacher'}</td>
              </tr>)}
          </tbody>
        </table>
      </div>
    </details>}

    {!loading && classRoutines.length > 0 &&
      <div className="mt-4 divide-y divide-line rounded-xl border border-line">
        {classRoutines.map((rule) => <div key={rule.id} className="p-3 sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-ink">{rule.label} · {rule.room_name}</p>
              <p className="mt-1 text-[12px] text-muted">
                {previewDays(rule.weekdays)} · {rule.start_time}–{rule.end_time}
                {rule.teacher_name ? ' · ' + rule.teacher_name : ''}
                {rule.subject ? ' · ' + rule.subject : ''}
              </p>
              <p className="mt-1 text-[12px] font-medium text-brand">
                {rule.enabled
                  ? rule.auto_prepare ? 'Automatic · QR 5 min before class' : 'Manual coordinator launch'
                  : 'Paused'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondary} disabled={saving}
                onClick={() => startEdit(rule)}>Edit</button>
              <button type="button" className={secondary} disabled={saving}
                onClick={() => { setSkipId(skipId === rule.id ? '' : rule.id); setSkipDate(nepalDate()) }}>
                Skip date
              </button>
            </div>
          </div>
          {skipId === rule.id && <form onSubmit={skip} className="mt-3 flex flex-wrap items-end gap-2 rounded-lg bg-subtle p-3">
            <label className="text-[12px] font-medium text-muted">Date
              <input required type="date" min={nepalDate()} value={skipDate}
                onChange={(e) => setSkipDate(e.target.value)} className={input + ' mt-1'}/>
            </label>
            <label className="text-[12px] font-medium text-muted">Reason
              <input maxLength={180} value={skipReason}
                onChange={(e) => setSkipReason(e.target.value)} className={input + ' mt-1'}/>
            </label>
            <button className={secondary} disabled={saving} type="submit">Confirm skip</button>
          </form>}
        </div>)}
      </div>}

    {editor && draft && <form onSubmit={save} className="mt-4 rounded-xl border border-line bg-subtle p-4">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-[14px] font-bold text-ink">{editor === 'new' ? 'New weekly period' : 'Edit weekly period'}</h4>
        <button type="button" className={secondary} onClick={() => { setEditor(''); setError('') }}
          aria-label="Close timetable editor"><X size={16}/></button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-[12px] font-semibold text-muted">Period name
          <input required maxLength={80} value={draft.label} className={input + ' mt-1'}
            onChange={(e) => setDraft({ ...draft, label: e.target.value })}/>
        </label>
        <label className="text-[12px] font-semibold text-muted">Room
          <select required className={input + ' mt-1'} value={draft.room_id}
            onChange={(e) => setDraft({ ...draft, room_id: e.target.value })}>
            <option value="">Select a room</option>
            {availableRooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </label>
        <label className="text-[12px] font-semibold text-muted">Teacher (optional for all-day shifts)
          <select className={input + ' mt-1'} value={draft.teacher_id || ''}
            onChange={(e) => setDraft({ ...draft, teacher_id: e.target.value })}>
            <option value="">Any eligible teacher in this class</option>
            {eligibleTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>
              {teacher.name || teacher.display_name || teacher.username}
            </option>)}
          </select>
        </label>
        <label className="text-[12px] font-semibold text-muted">Subject
          <input maxLength={180} value={draft.subject} className={input + ' mt-1'}
            onChange={(e) => setDraft({ ...draft, subject: e.target.value })}/>
        </label>
        <label className="text-[12px] font-semibold text-muted">Start
          <input required type="time" value={draft.start_time} className={input + ' mt-1'}
            onChange={(e) => setDraft({ ...draft, start_time: e.target.value })}/>
        </label>
        <label className="text-[12px] font-semibold text-muted">End
          <input required type="time" value={draft.end_time} className={input + ' mt-1'}
            onChange={(e) => setDraft({ ...draft, end_time: e.target.value })}/>
        </label>
        <label className="text-[12px] font-semibold text-muted">Starts on
          <input required type="date" value={draft.effective_from} className={input + ' mt-1'}
            onChange={(e) => setDraft({ ...draft, effective_from: e.target.value })}/>
        </label>
        <label className="text-[12px] font-semibold text-muted">Ends on (optional)
          <input type="date" min={draft.effective_from} value={draft.effective_until || ''}
            className={input + ' mt-1'} onChange={(e) => setDraft({ ...draft, effective_until: e.target.value })}/>
        </label>
      </div>
      <fieldset className="mt-4">
        <legend className="text-[12px] font-semibold text-muted">Repeat on</legend>
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Repeat presets">
          {repeatPresets.map((preset) => <button key={preset.label} type="button"
            aria-pressed={matchesDays(draft.weekdays, preset.days)}
            onClick={() => setDraft({ ...draft, weekdays: [...preset.days] })}
            className={secondary + (matchesDays(draft.weekdays, preset.days)
              ? ' border-brand bg-brand-soft text-brand' : '')}>
            {preset.label}
          </button>)}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {days.map((name, index) => <label key={name}
            className={'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[12px] font-semibold ' +
              (draft.weekdays.includes(index) ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-white text-muted')}>
            <input type="checkbox" checked={draft.weekdays.includes(index)}
              onChange={(event) => setDraft({ ...draft, weekdays: event.target.checked
                ? [...draft.weekdays, index].sort()
                : draft.weekdays.filter((day) => day !== index) })}/>
            {name}
          </label>)}
        </div>
      </fieldset>
      <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-white p-3 text-[13px] font-semibold text-ink">
        <input type="checkbox" checked={draft.auto_prepare} onChange={(event) =>
          setDraft({ ...draft, auto_prepare: event.target.checked })}/>
        Open board QR automatically 5 minutes early
      </label>
      <label className="mt-3 flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-white p-3 text-[13px] font-semibold text-ink">
        <input type="checkbox" checked={draft.enabled} onChange={(event) =>
          setDraft({ ...draft, enabled: event.target.checked })}/>
        Routine enabled
      </label>
      {!availableRooms.length && <button type="button" className={secondary + ' mt-3'} onClick={onOpenRooms}>
        Assign a room first
      </button>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={secondary} onClick={() => setEditor('')}>Cancel</button>
        <button type="submit" className={primary} disabled={saving || !availableRooms.length || !draft.weekdays.length}>
          {saving ? 'Saving…' : 'Save weekly timetable'} <Check size={15}/>
        </button>
      </div>
    </form>}

    <details className="mt-4 border-t border-line pt-3">
      <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-brand">
        How scheduling works <ChevronDown size={13} className="inline"/>
      </summary>
      <p className="mt-2 text-[12px] text-muted">
        The room board shows its QR five minutes early. An assigned teacher approves it on a personal device, then enters their daily PIN.
        Cancel or skip a date without removing the weekly routine.
      </p>
    </details>
  </section>
