import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Check, ChevronDown, Plus, RefreshCw, X, Copy, CalendarClock, Repeat2 } from 'lucide-react'
import {
  createWeeklyRoutine, loadWeeklyRoutines, nepalDate,
  skipWeeklyRoutineDate, updateWeeklyRoutine,
  saveWeeklyDateChange, removeWeeklyDateChange,
} from '../lib/classroomAccessApi'

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const dayFullNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const everyDay = [0, 1, 2, 3, 4, 5, 6]
const weekdayOf = (iso) => {
  const parsed = new Date(iso + 'T00:00:00Z')
  return Number.isFinite(parsed.getTime()) ? (parsed.getUTCDay() + 6) % 7 : 0
}
const futureOccurrence = (rule) => {
  const base = new Date(nepalDate() + 'T00:00:00Z')
  for (let step = 1; step <= 30; step++) {
    const date = new Date(base.getTime() + step * 86400000).toISOString().slice(0, 10)
    if (rule.weekdays.includes(weekdayOf(date))
        && date >= rule.effective_from
        && (!rule.effective_until || date <= rule.effective_until)) return date
  }
  return nepalDate()
}
const repetitionMode = (rule) =>
  rule.periods?.length && rule.periods.some(
    (period) => !matchesDays(period.weekdays, rule.weekdays),
  ) ? 'weekly' : 'daily'
const defaultDateDraft = (rule, date) => {
  const existing = (rule.date_overrides || []).find((item) => item.local_date === date)
  const weekday = weekdayOf(date)
  const periods = existing?.periods || (rule.periods || [])
    .filter((period) => period.weekdays.includes(weekday))
  return {
    local_date: date, label: existing?.label || rule.label,
    start_time: existing?.start_time || rule.start_time,
    end_time: existing?.end_time || rule.end_time,
    reason: existing?.reason || '',
    revision: existing?.revision,
    periods: periods.length ? periods.map((p) => ({
      teacher_id: p.teacher_id, subject: p.subject,
      start_time: p.start_time, end_time: p.end_time,
    })) : rule.teacher_id ? [{
      teacher_id: rule.teacher_id, subject: rule.subject || rule.class_name,
      start_time: rule.start_time, end_time: rule.end_time,
    }] : [],
  }
}
const repeatPresets = [
  { label: 'Sun–Fri school week', days: [0, 1, 2, 3, 4, 6] },
  { label: 'Mon–Fri', days: [0, 1, 2, 3, 4] },
  { label: 'Every day', days: [0, 1, 2, 3, 4, 5, 6] },
  { label: 'Weekends', days: [5, 6] },
]
const matchesDays = (left, right) =>
  left.length === right.length && left.every((day) => right.includes(day))
const primary = 'focus-ring inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#155EEF] px-3.5 text-[12px] font-semibold text-white hover:bg-[#0E4DCF] disabled:cursor-not-allowed disabled:opacity-50'
const secondary = 'focus-ring inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 text-[12px] font-semibold text-ink hover:bg-[#F5F8FE] disabled:cursor-not-allowed disabled:opacity-50'
const input = 'focus-ring min-h-10 w-full min-w-0 rounded-lg border border-line bg-white px-3 text-[13px] text-ink'
const asMinutes = (clock) => {
  const [hours, minutes] = String(clock || '00:00').split(':').map(Number)
  return hours * 60 + minutes
}
const asClock = (minutes) => [Math.floor(minutes / 60), minutes % 60]
  .map((item) => String(item).padStart(2, '0')).join(':')

const blank = (classroom) => ({
  class_id: classroom?.id || '', room_id: '', teacher_id: '',
  subject: classroom?.subject || '', label: 'Morning shift',
  weekdays: [...everyDay], start_time: '08:00', end_time: '12:00',
  periods: [],
  effective_from: nepalDate(), effective_until: '',
  auto_prepare: true, enabled: true,
})

const previewDays = (value) => days.filter((_, i) => value.includes(i)).join(', ')

export default function WeeklyRoutinePanel({
  orgId, classroom, rooms = [], eligibleTeachers = [], onChanged, onOpenRooms,
  onRoutinesLoaded, dateAction,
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
  const [repeatMode, setRepeatMode] = useState('daily')
  const [selectedWeekday, setSelectedWeekday] = useState(0)
  const [copySourceDay, setCopySourceDay] = useState(0)
  const [oneDateRuleId, setOneDateRuleId] = useState('')
  const [oneDateDraft, setOneDateDraft] = useState(null)
  const lastDateActionRef = useRef(0)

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
      if (res.ok) {
        const next = res.data?.routines || []
        setRoutines(next)
        onRoutinesLoaded?.(next)
      } else {
        onRoutinesLoaded?.(null)
        setError(res.error || 'Cannot load weekly timetable.')
      }
    })
    return () => { active = false }
  }, [orgId])

  async function reload() {
    const res = await loadWeeklyRoutines(orgId)
    if (res.ok) {
      const next = res.data?.routines || []
      setRoutines(next)
      onRoutinesLoaded?.(next)
    } else {
      onRoutinesLoaded?.(null)
      setError(res.error || 'Cannot load weekly timetable.')
    }
  }

  function startNew() {
    setError(''); setNotice('')
    setEditor('new')
    setRepeatMode('daily')
    setSelectedWeekday(0)
    setOneDateRuleId('')
    const initial = blank(classroom)
    setDraft({ ...initial, room_id: availableRooms[0]?.id || '' })
  }

  function startEdit(rule) {
    setError(''); setNotice('')
    setEditor(rule.id)
    setRepeatMode(repetitionMode(rule))
    setSelectedWeekday(rule.weekdays[0] ?? 0)
    setOneDateRuleId('')
    setDraft({ ...rule, effective_until: rule.effective_until || '',
      teacher_id: rule.teacher_id || '', periods: (rule.periods || []).map((item) => ({
        teacher_id: item.teacher_id, subject: item.subject,
        weekdays: [...item.weekdays], start_time: item.start_time, end_time: item.end_time,
      })) })
  }

  function updatePeriod(index, changes) {
    setDraft((current) => ({
      ...current,
      periods: current.periods.map((item, i) => i === index ? { ...item, ...changes } : item),
    }))
  }

  function addPeriod() {
    if (!draft) return
    const assigned = repeatMode === 'daily' ? draft.weekdays : [selectedWeekday]
    const existing = draft.periods.filter((item) => item.weekdays.includes(assigned[0]))
    const lastEnd = [...existing].sort((a, b) => a.end_time.localeCompare(b.end_time)).at(-1)?.end_time
    const start = lastEnd && lastEnd > draft.start_time ? lastEnd : draft.start_time
    const remaining = asMinutes(draft.end_time) - asMinutes(start)
    if (remaining <= 0) {
      setError('No time left in this shift. Extend its end time or change an existing period.')
      return
    }
    const end = asClock(asMinutes(start) + Math.min(45, remaining))
    setError('')
    setDraft((current) => ({
      ...current, teacher_id: '',
      periods: [...current.periods, {
        teacher_id: current.periods.length ? '' : (current.teacher_id || ''),
        subject: current.subject || classroom?.subject || '',
        weekdays: [...assigned],
        start_time: start, end_time: end,
      }],
    }))
  }

  function changeRepeatMode(next) {
    if (!draft || next === repeatMode) return
    if (next === 'daily') {
      const first = draft.weekdays.includes(selectedWeekday)
        ? selectedWeekday : draft.weekdays[0]
      const chosen = draft.periods.filter((item) => item.weekdays.includes(first))
      if (draft.periods.some((p) => !matchesDays(p.weekdays, draft.weekdays))
        && !window.confirm(
          'Use one daily timetable for all selected days? Different weekday lessons will be replaced with the selected day.',
        )) return
      setDraft({ ...draft, periods: chosen.map((p) => ({ ...p, weekdays: [...draft.weekdays] })) })
    } else {
      setDraft({ ...draft, periods: draft.periods.flatMap((p) =>
        p.weekdays.map((weekday) => ({ ...p, weekdays: [weekday] }))) })
    }
    setRepeatMode(next)
  }

  function setRoutineDays(next) {
    if (!draft || !next.length) return
    const included = [...next].sort()
    setDraft((current) => ({
      ...current, weekdays: included,
      periods: repeatMode === 'daily'
        ? current.periods.map((p) => ({ ...p, weekdays: [...included] }))
        : current.periods.filter((p) => p.weekdays.some((day) => included.includes(day))).map(
          (p) => ({ ...p, weekdays: p.weekdays.filter((day) => included.includes(day)) }),
        ),
    }))
    if (!included.includes(selectedWeekday)) setSelectedWeekday(included[0])
  }

  function copyWeekday() {
    if (copySourceDay === selectedWeekday || !draft) return
    if (!window.confirm('Replace ' + dayFullNames[selectedWeekday] +
      ' periods with ' + dayFullNames[copySourceDay] + ' periods?')) return
    setDraft((current) => ({
      ...current,
      periods: [
        ...current.periods.filter((p) => !p.weekdays.includes(selectedWeekday)),
        ...current.periods.filter((p) => p.weekdays.includes(copySourceDay))
          .map((p) => ({ ...p, weekdays: [selectedWeekday] })),
      ],
    }))
  }

  function startDateChange(rule, onDate = futureOccurrence(rule)) {
    setError(''); setNotice(''); setSkipId(''); setEditor('')
    setOneDateRuleId(rule.id)
    setOneDateDraft(defaultDateDraft(rule, onDate))
  }

  // Date actions in the daily view navigate to the same coordinator-managed
  // exception forms. They never bypass existing backend authorization.
  useEffect(() => {
    if (!dateAction || dateAction.token === lastDateActionRef.current) return
    const rule = classRoutines.find((item) => item.id === dateAction.ruleId)
    if (!rule) return
    lastDateActionRef.current = dateAction.token
    setError(''); setNotice(''); setEditor('')
    if (dateAction.action === 'change') {
      if (!rule.date_changes_available) {
        setError('One-date changes are not enabled on this local backend.')
        return
      }
      startDateChange(rule, dateAction.date)
    } else if (dateAction.action === 'skip') {
      setOneDateRuleId(''); setOneDateDraft(null)
      setSkipId(rule.id)
      setSkipDate(dateAction.date)
      setSkipReason('No class')
    }
    document.getElementById('weekly-routines-heading')?.scrollIntoView({
      behavior: 'smooth', block: 'start',
    })
  }, [dateAction, routines, classroom?.id])

  async function saveOneDate(event) {
    event.preventDefault()
    if (!oneDateDraft || !oneDateRuleId || saving) return
    if (!oneDateDraft.periods.length) {
      setError('Add at least one period for the chosen date. Use Skip date for a holiday.')
      return
    }
    setSaving(true); setError('')
    const targetRule = classRoutines.find((rule) => rule.id === oneDateRuleId)
    if (!targetRule?.weekdays.includes(weekdayOf(oneDateDraft.local_date))) {
      setSaving(false)
      setError('Choose a date on which this shift normally runs.')
      return
    }
    const sorted = [...oneDateDraft.periods].sort(
      (a, b) => a.start_time.localeCompare(b.start_time),
    )
    if (sorted.some((period, index) =>
      !period.teacher_id || !period.subject.trim()
      || asMinutes(period.start_time) < asMinutes(oneDateDraft.start_time)
      || asMinutes(period.end_time) > asMinutes(oneDateDraft.end_time)
      || asMinutes(period.start_time) >= asMinutes(period.end_time)
      || (index > 0 && asMinutes(sorted[index - 1].end_time) > asMinutes(period.start_time))
    )) {
      setSaving(false)
      setError('Check every one-date period: teacher, subject, time and overlaps.')
      return
    }
    const result = await saveWeeklyDateChange(orgId, oneDateRuleId, oneDateDraft)
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Cannot save this one-date change.'); return }
    setOneDateRuleId(''); setOneDateDraft(null)
    setNotice('Changed ' + result.data.local_date + ' only. The weekly template is unchanged.')
    await reload()
    onChanged?.()
  }

  function addOneDatePeriod() {
    if (!oneDateDraft) return
    const last = [...oneDateDraft.periods].sort(
      (a, b) => a.end_time.localeCompare(b.end_time),
    ).at(-1)
    const start = last?.end_time || oneDateDraft.start_time
    const space = asMinutes(oneDateDraft.end_time) - asMinutes(start)
    if (space <= 0) {
      setError('No time left. Extend the shift or adjust an existing period.')
      return
    }
    setError('')
    setOneDateDraft((current) => ({
      ...current, periods: [...current.periods, {
        teacher_id: '', subject: classroom?.subject || '',
        start_time: start, end_time: asClock(asMinutes(start) + Math.min(45, space)),
      }],
    }))
  }

  async function restoreOneDate(rule, change) {
    if (!window.confirm('Restore the normal weekly timetable for ' + change.local_date + '?')) return
    setSaving(true); setError('')
    const result = await removeWeeklyDateChange(orgId, rule.id, change.local_date, change.revision)
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Unable to restore this date.'); return }
    setNotice('Normal timetable restored for ' + change.local_date + '.')
    await reload()
    onChanged?.()
  }

  async function save(event) {
    event.preventDefault()
    if (!classroom || !draft || saving) return
    if (!draft.room_id || !draft.weekdays.length) {
      setError('Choose a room and at least one day.'); return
    }
    if (draft.periods.length) {
      const missing = draft.weekdays.find((weekday) => !draft.periods.some(
        (period) => period.weekdays.includes(weekday),
      ))
      if (missing !== undefined) {
        setRepeatMode('weekly')
        setSelectedWeekday(missing)
        setError('Add a teaching period for ' + dayFullNames[missing] + '.')
        return
      }
      const incomplete = draft.periods.find((period) =>
        !period.subject.trim() || !period.teacher_id
        || asMinutes(period.start_time) >= asMinutes(period.end_time)
        || asMinutes(period.start_time) < asMinutes(draft.start_time)
        || asMinutes(period.end_time) > asMinutes(draft.end_time))
      if (incomplete) {
        setRepeatMode('weekly')
        setSelectedWeekday(incomplete.weekdays[0])
        setError('Check the teacher, subject and time of every period before saving.')
        return
      }
    }
    setSaving(true); setError('')
    const values = {
      class_id: classroom.id, room_id: draft.room_id, teacher_id: draft.teacher_id || null,
      subject: draft.subject || '', label: draft.label,
      weekdays: draft.weekdays, start_time: draft.start_time, end_time: draft.end_time,
      effective_from: draft.effective_from, effective_until: draft.effective_until || null,
      auto_prepare: draft.auto_prepare, enabled: draft.enabled,
      periods: (draft.periods || []).map((item) => ({
        teacher_id: item.teacher_id, subject: item.subject,
        weekdays: item.weekdays, start_time: item.start_time, end_time: item.end_time,
      })),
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
    if (!window.confirm(
      'Skip this class on ' + skipDate + '? The weekly timetable will remain unchanged. ' +
      'This skip cannot currently be undone in the coordinator screen.',
    )) return
    setSaving(true); setError(''); setNotice('')
    const result = await skipWeeklyRoutineDate(orgId, skipId, skipDate, skipReason)
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Could not skip that date.'); return }
    setSkipId('')
    setNotice('Class skipped on ' + skipDate + '.')
    await reload()
    onChanged?.()
  }

  const visiblePeriods = draft ? draft.periods.map((period, index) => ({ ...period, index }))
    .filter((period) => repeatMode === 'daily'
      || period.weekdays.includes(selectedWeekday)) : []

  if (!classroom) return null
  return <section aria-labelledby="weekly-routines-heading"
    className="rounded-xl border border-line bg-surface p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 id="weekly-routines-heading" className="text-[18px] font-bold tracking-tight text-ink">
          Daily & weekly timetable
        </h3>
        <p className="mt-0.5 text-[12px] text-muted">Set once. Repeats every week.</p>
      </div>
      <button type="button" className={primary} disabled={loading || saving}
        onClick={startNew}><Plus size={15}/> Add weekly shift</button>
    </div>

    {error && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger-strong">{error}</p>}
    {notice && <p role="status" className="mt-3 text-[13px] text-success-strong">{notice}</p>}
    {loading && <p className="mt-4 text-[13px] text-muted"><RefreshCw className="mr-2 inline" size={14}/> Loading timetable…</p>}

    {!loading && !classRoutines.length && editor !== 'new' &&
      <p className="mt-3 rounded-lg border border-dashed border-[#CCD9EC] bg-[#F8FAFD] px-4 py-3 text-[12px] text-muted">
        No recurring shifts for {classroom.name}. Add a shift to start scheduling.
      </p>}

    {!loading && classRoutines.length > 0 && <section
      aria-label="Weekly timetable at a glance"
      className="mt-3 rounded-xl border border-line bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[13px] font-bold text-ink">Weekly overview</h4>
        <span className="text-[11px] font-medium text-muted">Period count per day</span>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
        {days.map((day, weekday) => {
          const scheduled = classRoutines.filter((rule) =>
            rule.enabled && rule.weekdays.includes(weekday))
          const periodCount = scheduled.reduce((count, rule) => count +
            (rule.periods?.length ? rule.periods.filter(
              (period) => period.weekdays.includes(weekday)).length : 1), 0)
          return <div key={day} className={'rounded-lg border px-2 py-2 ' +
            (scheduled.length ? 'border-[#D8E5F7] bg-[#F2F7FF]' : 'border-line bg-[#FAFBFD]')}>
            <p className="text-[11px] font-bold text-ink">{day}</p>
            <p className="mt-0.5 text-[16px] font-bold tabular-nums text-[#234E8A]">{periodCount}</p>
          </div>
        })}
      </div>
    </section>}

    {!loading && routines.length > 0 && <details className="mt-3 rounded-lg border border-line px-3 py-2.5">
      <summary className="focus-ring cursor-pointer text-[13px] font-semibold text-brand">
        All institution classes · {routines.filter((rule) => rule.enabled).length} active weekly shifts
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
                <td className="py-2">{rule.periods?.length
                  ? rule.periods.length + ' scheduled teaching periods'
                  : rule.teacher_name || 'Any eligible class teacher'}</td>
              </tr>)}
          </tbody>
        </table>
      </div>
    </details>}

    {!loading && classRoutines.length > 0 &&
      <div className="mt-4 divide-y divide-line rounded-xl border border-line">
        {classRoutines.map((rule) => <div key={rule.id} className="p-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-ink">{rule.label} · {rule.room_name}</p>
              <p className="mt-1 text-[12px] text-muted">
                {previewDays(rule.weekdays)} · {rule.start_time}–{rule.end_time}
                {!rule.periods?.length && rule.teacher_name ? ' · ' + rule.teacher_name : ''}
                {!rule.periods?.length && rule.subject ? ' · ' + rule.subject : ''}
              </p>
              {rule.periods?.length > 0 && <details className="mt-2 text-[12px] text-muted">
                <summary className="focus-ring cursor-pointer text-[12px] font-medium text-[#3565A4]">
                  {rule.periods.length} teaching periods
                </summary>
                <ol className="mt-2 space-y-1 pl-3"
                  aria-label={'Teaching periods in ' + rule.label}>
                  {rule.periods.map((period, index) => <li key={index}>
                    {period.start_time}–{period.end_time} · {period.subject}
                    {' · ' + period.teacher_name} · {previewDays(period.weekdays)}
                  </li>)}
                </ol>
              </details>}
              <p className="mt-1 text-[12px] font-medium text-brand">
                {rule.enabled
                  ? rule.auto_prepare ? 'Automatic · QR 5 min before class' : 'Manual coordinator launch'
                  : 'Paused'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondary} disabled={saving}
                onClick={() => startEdit(rule)}>Edit recurring</button>
              <button type="button" className={secondary}
                disabled={saving || !rule.date_changes_available}
                title={rule.date_changes_available
                  ? 'Change exactly one occurrence'
                  : 'Enable one-date changes only after the reviewed migration is applied locally'}
                onClick={() => oneDateRuleId === rule.id
                  ? (setOneDateRuleId(''), setOneDateDraft(null))
                  : startDateChange(rule)}>
                <CalendarClock size={15}/> Change one date
              </button>
              <button type="button" className={secondary} disabled={saving}
                onClick={() => {
                  setOneDateRuleId(''); setOneDateDraft(null)
                  setSkipId(skipId === rule.id ? '' : rule.id)
                  setSkipDate(futureOccurrence(rule))
                }}>
                Skip date
              </button>
            </div>
          </div>
          {(rule.date_overrides || []).some((change) => change.local_date >= nepalDate()) &&
            <div className="mt-3 rounded-xl border border-[#D4E1F3] bg-[#F7FAFF] p-3">
              <p className="text-[11px] font-bold text-[#315E9B]">One-date changes</p>
              <div className="mt-2 space-y-2">
                {rule.date_overrides.filter((change) => change.local_date >= nepalDate())
                  .map((change) => <div key={change.local_date}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2.5">
                    <p className="text-[12px] text-ink">
                      <strong>{change.local_date}</strong> · {change.label}
                      {' · '}{change.start_time}–{change.end_time}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={secondary + ' !min-h-9'}
                        onClick={() => { setEditor(''); setOneDateRuleId(rule.id)
                          setOneDateDraft(defaultDateDraft(rule, change.local_date)) }}>Edit date</button>
                      <button type="button" className={secondary + ' !min-h-9'}
                        disabled={saving} onClick={() => restoreOneDate(rule, change)}>
                        Restore weekly
                      </button>
                    </div>
                  </div>)}
              </div>
            </div>}
          {oneDateRuleId === rule.id && oneDateDraft && <form
            onSubmit={saveOneDate}
            className="mt-3 rounded-lg border border-[#AFCBF3] bg-[#F6F9FF] p-3"
            aria-label={'Change just one date of ' + rule.label}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h5 className="text-[14px] font-bold text-ink">Change this date only</h5>
                <p className="mt-0.5 text-[12px] text-muted">
                  This date only. Future weeks stay unchanged.
                </p>
              </div>
              <button type="button" className={secondary + ' !min-h-9'} aria-label="Close one-date editor"
                onClick={() => { setOneDateRuleId(''); setOneDateDraft(null) }}>
                <X size={15}/>
              </button>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="text-[12px] font-bold text-muted">Only on date
                <input type="date" min={nepalDate()} required className={input + ' mt-1'}
                  value={oneDateDraft.local_date}
                  onChange={(event) => setOneDateDraft(defaultDateDraft(rule, event.target.value))}/>
              </label>
              <label className="text-[12px] font-bold text-muted">Change reason (optional)
                <input className={input + ' mt-1'} maxLength={180}
                  value={oneDateDraft.reason} placeholder="e.g. substitute teacher"
                  onChange={(event) => setOneDateDraft({ ...oneDateDraft, reason: event.target.value })}/>
              </label>
              <label className="text-[12px] font-bold text-muted">Shift label
                <input className={input + ' mt-1'} maxLength={80} required
                  value={oneDateDraft.label}
                  onChange={(event) => setOneDateDraft({ ...oneDateDraft, label: event.target.value })}/>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[12px] font-bold text-muted">Shift starts
                  <input type="time" required className={input + ' mt-1'}
                    value={oneDateDraft.start_time}
                    onChange={(event) => setOneDateDraft({ ...oneDateDraft, start_time: event.target.value })}/>
                </label>
                <label className="text-[12px] font-bold text-muted">Shift ends
                  <input type="time" required className={input + ' mt-1'}
                    value={oneDateDraft.end_time}
                    onChange={(event) => setOneDateDraft({ ...oneDateDraft, end_time: event.target.value })}/>
                </label>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] font-bold text-ink">
                {dayFullNames[weekdayOf(oneDateDraft.local_date)]} teaching periods
              </p>
              <button type="button" className={secondary + ' !min-h-9'}
                onClick={addOneDatePeriod}><Plus size={14}/> Add period</button>
            </div>
            <div className="mt-2 space-y-2">
              {oneDateDraft.periods.map((period, index) => <div key={index}
                className="grid gap-2 rounded-lg border border-line bg-white p-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.3fr)_minmax(95px,.7fr)_minmax(95px,.7fr)_40px] lg:items-end">
                <label className="text-[11px] font-bold text-muted">Subject
                  <input className={input + ' mt-1'} required maxLength={180}
                    value={period.subject} onChange={(event) => setOneDateDraft((current) => ({
                      ...current, periods: current.periods.map((p, i) =>
                        i === index ? { ...p, subject: event.target.value } : p),
                    }))}/>
                </label>
                <label className="text-[11px] font-bold text-muted">Teacher
                  <select className={input + ' mt-1'} required value={period.teacher_id}
                    onChange={(event) => setOneDateDraft((current) => ({
                      ...current, periods: current.periods.map((p, i) =>
                        i === index ? { ...p, teacher_id: event.target.value } : p),
                    }))}>
                    <option value="">Choose teacher</option>
                    {eligibleTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>
                      {teacher.name || teacher.display_name || teacher.username}
                    </option>)}
                  </select>
                </label>
                {['start_time', 'end_time'].map((field) => <label key={field}
                  className="text-[11px] font-bold text-muted">
                  {field === 'start_time' ? 'Starts' : 'Ends'}
                  <input type="time" required className={input + ' mt-1'} value={period[field]}
                    onChange={(event) => setOneDateDraft((current) => ({
                      ...current, periods: current.periods.map((p, i) =>
                        i === index ? { ...p, [field]: event.target.value } : p),
                    }))}/>
                </label>)}
                <button type="button" className={secondary + ' self-end !min-h-10 !px-2 sm:col-span-2 lg:col-span-1'}
                  aria-label={'Remove period ' + (index + 1)}
                  onClick={() => setOneDateDraft((current) => ({
                    ...current, periods: current.periods.filter((_, i) => i !== index),
                  }))}><X size={16}/></button>
              </div>)}
            </div>
            {error && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-[12px] text-danger-strong">{error}</p>}
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button type="submit" className={primary} disabled={saving || !oneDateDraft.periods.length}>
                <Check size={14}/>{saving ? 'Saving…' : 'Save one-day change'}
              </button>
            </div>
          </form>}
          {!rule.date_changes_available && <details className="mt-2 text-[11px] text-muted">
            <summary className="cursor-pointer font-medium text-[#3565A4]">Why is Change one date disabled?</summary>
            <p className="mt-1">The local backend needs the reviewed date-change migration and its feature switch.</p>
          </details>}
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

    {editor && draft && <form onSubmit={save} className="mt-3 rounded-xl border border-[#D4E0F1] bg-[#F9FBFE] p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-[15px] font-bold text-ink">
            {editor === 'new' ? 'Create recurring shift' : 'Edit recurring shift'}
          </h4>
        </div>
        <button type="button" className={secondary + ' !min-h-9 !px-2.5'} onClick={() => { setEditor(''); setError('') }}
          aria-label="Close timetable editor"><X size={16}/></button>
      </div>
      <fieldset className="mt-3">
        <legend className="mb-1.5 text-[12px] font-semibold text-ink">Pattern</legend>
        <div className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-line bg-white p-1"
          role="group" aria-label="Schedule repetition mode">
          <button type="button" aria-pressed={repeatMode === 'daily'}
            className={'focus-ring flex min-h-9 items-center gap-1.5 rounded-md px-3 text-[12px] font-semibold transition-colors ' +
              (repeatMode === 'daily' ? 'bg-[#E8F1FF] text-[#175AB0]' : 'text-muted hover:bg-subtle')}
            onClick={() => changeRepeatMode('daily')}>
            <Repeat2 size={14}/> Daily · same schedule
          </button>
          <button type="button" aria-pressed={repeatMode === 'weekly'}
            className={'focus-ring flex min-h-9 items-center gap-1.5 rounded-md px-3 text-[12px] font-semibold transition-colors ' +
              (repeatMode === 'weekly' ? 'bg-[#E8F1FF] text-[#175AB0]' : 'text-muted hover:bg-subtle')}
            onClick={() => changeRepeatMode('weekly')}>
            <CalendarDays size={14}/> Weekly · different by weekday
          </button>
        </div>
      </fieldset>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-[12px] font-medium text-muted">Shift name
          <input required maxLength={80} value={draft.label} className={input + ' mt-1'}
            onChange={(e) => setDraft({ ...draft, label: e.target.value })}/>
        </label>
        <label className="text-[12px] font-medium text-muted">Room
          <select required className={input + ' mt-1'} value={draft.room_id}
            onChange={(e) => setDraft({ ...draft, room_id: e.target.value })}>
            <option value="">Select a room</option>
            {availableRooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </label>
        <label className="text-[12px] font-medium text-muted">Shift starts
          <input required type="time" value={draft.start_time} className={input + ' mt-1'}
            onChange={(e) => setDraft({ ...draft, start_time: e.target.value })}/>
        </label>
        <label className="text-[12px] font-medium text-muted">Shift ends
          <input required type="time" value={draft.end_time} className={input + ' mt-1'}
            onChange={(e) => setDraft({ ...draft, end_time: e.target.value })}/>
        </label>
      </div>
      <details className="mt-2.5 rounded-lg border border-line bg-white px-3 py-2">
        <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-[#3565A4]">
          Dates & optional settings
          <span className="ml-2 font-normal text-muted">
            Starts {draft.effective_from}{draft.effective_until ? ' · Ends ' + draft.effective_until : ''}
          </span>
        </summary>
        <div className="mt-3 grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
          <label className="text-[12px] font-medium text-muted">Effective from
            <input required type="date" value={draft.effective_from} className={input + ' mt-1'}
              onChange={(e) => setDraft({ ...draft, effective_from: e.target.value })}/>
          </label>
          <label className="text-[12px] font-medium text-muted">Ends on (optional)
            <input type="date" min={draft.effective_from} value={draft.effective_until || ''}
              className={input + ' mt-1'} onChange={(e) => setDraft({ ...draft, effective_until: e.target.value })}/>
          </label>
          {!draft.periods.length && <>
            <label className="text-[12px] font-medium text-muted">Whole-shift teacher (optional)
              <select className={input + ' mt-1'} value={draft.teacher_id || ''}
                onChange={(e) => setDraft({ ...draft, teacher_id: e.target.value })}>
                <option value="">Any eligible class teacher</option>
                {eligibleTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>
                  {teacher.name || teacher.display_name || teacher.username}
                </option>)}
              </select>
            </label>
            <label className="text-[12px] font-medium text-muted">Default subject
              <input maxLength={180} value={draft.subject} className={input + ' mt-1'}
                onChange={(e) => setDraft({ ...draft, subject: e.target.value })}/>
            </label>
          </>}
          <label className="flex min-h-10 items-center gap-2 text-[12px] font-medium text-ink">
            <input type="checkbox" checked={draft.enabled} onChange={(event) =>
              setDraft({ ...draft, enabled: event.target.checked })}/> Timetable enabled
          </label>
        </div>
      </details>
      <fieldset className="mt-3">
        <legend className="sr-only">Repeat on</legend>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p aria-hidden="true" className="text-[12px] font-semibold text-ink">Repeat on</p>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Repeat presets">
            {repeatPresets.map((preset) => <button key={preset.label} type="button"
              aria-pressed={matchesDays(draft.weekdays, preset.days)}
              onClick={() => setRoutineDays(preset.days)}
              className={'focus-ring min-h-8 rounded-md px-2 text-[11px] font-medium ' +
                (matchesDays(draft.weekdays, preset.days)
                  ? 'bg-[#E8F1FF] text-[#175AB0]' : 'text-muted hover:bg-white')}>
              {preset.label}
            </button>)}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {days.map((name, index) => <label key={name}
            className={'flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium ' +
              (draft.weekdays.includes(index) ? 'border-[#A6C3F2] bg-[#EAF2FF] text-[#2358A5]' : 'border-line bg-white text-muted')}>
            <input type="checkbox" checked={draft.weekdays.includes(index)}
              onChange={(event) => setRoutineDays(event.target.checked
                ? [...draft.weekdays, index]
                : draft.weekdays.filter((day) => day !== index))}/>
            {name}
          </label>)}
        </div>
      </fieldset>
      <section className="mt-3 rounded-xl border border-[#D6E2F3] bg-white p-3"
        aria-labelledby="weekly-shift-periods-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h5 id="weekly-shift-periods-heading" className="text-[13px] font-bold text-ink">
            Teaching periods inside this shift
          </h5>
          <button type="button" className={secondary} onClick={addPeriod}>
            <Plus size={14}/> Add teaching period
          </button>
        </div>
        {repeatMode === 'weekly' && <>
          <div className="mt-3 flex flex-wrap gap-1.5" role="group"
            aria-label="Edit weekday timetable">
            {draft.weekdays.map((weekday) => {
              const count = draft.periods.filter((p) => p.weekdays.includes(weekday)).length
              return <button key={weekday} type="button"
                aria-pressed={selectedWeekday === weekday}
                className={'focus-ring min-w-[58px] rounded-lg border px-2.5 py-2 text-center transition-colors ' +
                  (selectedWeekday === weekday
                    ? 'border-[#5B91E1] bg-[#EAF2FF] text-[#2056A0]'
                    : 'border-line bg-[#F9FAFC] text-muted')}
                onClick={() => setSelectedWeekday(weekday)}>
                <span className="block text-[12px] font-bold">{days[weekday]}</span>
                <span className="mt-1 block text-[10px]">
                  {count} period{count === 1 ? '' : 's'}
                </span>
              </button>
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F7F9FD] px-3 py-2">
            <p className="text-[12px] font-semibold text-ink">
              {dayFullNames[selectedWeekday]}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-[11px] font-semibold text-muted">
                Copy from
                <select className={input + ' ml-2 !min-h-9 !w-auto'}
                  value={copySourceDay}
                  onChange={(event) => setCopySourceDay(Number(event.target.value))}>
                  {draft.weekdays.map((weekday) =>
                    <option key={weekday} value={weekday}>{days[weekday]}</option>)}
                </select>
              </label>
              <button type="button" className={secondary + ' !min-h-9'}
                disabled={copySourceDay === selectedWeekday}
                onClick={copyWeekday}>
                <Copy size={14}/> Copy to this day
              </button>
            </div>
          </div>
        </>}
        {!visiblePeriods.length && <div className="mt-3 rounded-lg border border-dashed border-[#CAD8EC] bg-[#F8FAFD] p-3">
          <p className="text-[12px] font-semibold text-ink">
            {repeatMode === 'weekly'
              ? 'No periods set for ' + dayFullNames[selectedWeekday]
              : 'No timed periods yet'}
          </p>
          <p className="mt-1 text-[11px] text-muted">Use Add teaching period to begin.</p>
        </div>}
        <div className="mt-3 space-y-2">
          {visiblePeriods.map((period, position) => <div key={period.index}
            className="rounded-lg border border-[#E0E7F1] bg-[#FBFCFE] p-2.5">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[35px_minmax(0,1.3fr)_minmax(0,1.35fr)_minmax(100px,.65fr)_minmax(100px,.65fr)_36px] lg:items-end">
              <span className="hidden self-center text-center text-[12px] font-bold text-[#476497] lg:block"
                aria-label={'Period ' + (position + 1)}>{position + 1}</span>
              <label className="min-w-0 text-[11px] font-medium text-muted">Subject
                <input required maxLength={180} className={input + ' mt-1'} value={period.subject}
                  onChange={(event) => updatePeriod(period.index, { subject: event.target.value })}/>
              </label>
              <label className="min-w-0 text-[11px] font-medium text-muted">Teacher
                <select required className={input + ' mt-1'} value={period.teacher_id}
                  onChange={(event) => updatePeriod(period.index, { teacher_id: event.target.value })}>
                  <option value="">Select teacher</option>
                  {eligibleTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>
                    {teacher.name || teacher.display_name || teacher.username}
                  </option>)}
                </select>
              </label>
              <label className="min-w-0 text-[11px] font-medium text-muted">Starts
                <input required type="time" className={input + ' mt-1'} value={period.start_time}
                  onChange={(event) => updatePeriod(period.index, { start_time: event.target.value })}/>
              </label>
              <label className="min-w-0 text-[11px] font-medium text-muted">Ends
                <input required type="time" className={input + ' mt-1'} value={period.end_time}
                  onChange={(event) => updatePeriod(period.index, { end_time: event.target.value })}/>
              </label>
              <button type="button" className={secondary + ' !min-h-10 !px-2 sm:col-span-2 lg:col-span-1'}
                aria-label={'Remove period ' + (position + 1)}
                title={'Remove period ' + (position + 1)}
                onClick={() => setDraft((current) => ({
                  ...current, periods: current.periods.filter((_, i) => i !== period.index),
                }))}><X size={15}/></button>
            </div>
          </div>)}
        </div>
        {draft.periods.length > 0 && <details className="mt-2 text-[11px] text-muted">
          <summary className="cursor-pointer">Period rules</summary>
          <p className="mt-1">No overlaps or repeat teacher entries within one shift.
            Each selected weekday needs at least one teaching period.</p>
        </details>}
      </section>
      <label className="mt-3 flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-[12px] font-medium text-ink"
        title="Open board QR automatically 5 minutes before the first teaching period">
        <input type="checkbox" checked={draft.auto_prepare} onChange={(event) =>
          setDraft({ ...draft, auto_prepare: event.target.checked })}/>
        Auto-prepare board QR · 5 minutes before first lesson
      </label>
      {!availableRooms.length && <button type="button" className={secondary + ' mt-3'} onClick={onOpenRooms}>
        Assign a room first
      </button>}
      <div className="sticky bottom-0 z-10 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D6E2F3] bg-white/95 p-2.5 shadow-sm backdrop-blur">
        <div>
          <p className="text-[11px] font-medium text-muted">
            {draft.weekdays.length} days · {draft.periods.length} periods
          </p>
          {error && <p role="alert" className="mt-1 text-[11px] font-semibold text-danger-strong">{error}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} onClick={() => setEditor('')}>Cancel</button>
          <button type="submit" className={primary}
            disabled={saving || !availableRooms.length || !draft.weekdays.length}>
            {saving ? 'Saving…' : 'Save timetable'} <Check size={14}/>
          </button>
        </div>
      </div>
    </form>}

    <details className="mt-4 border-t border-line pt-3">
      <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-brand">
        How scheduling works <ChevronDown size={13} className="inline"/>
      </summary>
      <p className="mt-2 text-[12px] text-muted">
        The room board shows its QR five minutes before the first teaching period.
        That first teacher approves it on a personal device; subsequent teachers use their daily PIN.
        Skip a date without removing the weekly shift. Existing saved lessons stay intact.
      </p>
    </details>
  </section>
}
