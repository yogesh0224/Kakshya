import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  CalendarDays, ChevronLeft, ChevronRight, Pencil, Plus, RefreshCw,
} from 'lucide-react'
import {
  loadWeeklyRoutines, createWeeklyRoutine, updateWeeklyRoutine,
  saveWeeklyDateChange, removeWeeklyDateChange, skipWeeklyRoutineDate,
  restoreWeeklyRoutineDate, createClassShift, updateClassShift, cancelClassShift,
  nepalDate, nepalIso,
} from '../lib/classroomAccessApi'
import { scheduleForDate } from '../lib/classroomDaySchedule'
import {
  WEEK_DAYS, weekDates, weekStart, addDays, shortDate, validIsoDay,
  timetableDraft, timetablePayload, validateTimetable, clockMinutes,
} from '../lib/timetableModel'
import TimetableEditor from './TimetableEditor'
import TimetableDatePage from './TimetableDatePage'

const primary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#155EEF] px-4 text-[13px] font-semibold text-white hover:bg-[#0E4EC5] disabled:opacity-45'
const outline = 'focus-ring inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-[#DAE3EF] bg-white px-3 text-[12px] font-semibold text-[#465A76] hover:bg-[#F5F8FD] disabled:opacity-45'
const field = 'focus-ring min-h-10 min-w-0 rounded-lg border border-[#DAE3EF] bg-white px-3 text-[13px] text-ink'
const isEditable = (row, localDate) => row.status === 'planned'
  && Date.parse(nepalIso(localDate, row.start)) > Date.now()
const isRestorable = (row, localDate) => row.skipped
  && Date.parse(nepalIso(localDate, row.start)) > Date.now()
const safe = (items) => Array.isArray(items) ? items : []
const payloadDirty = (draft) => {
  if (!draft) return ''
  const { selectedDay, ...values } = draft
  return JSON.stringify(values)
}
const validateDatePeriods = (periods) => {
  if (!periods?.length) return 'Add a lesson.'
  const entries = [...periods].sort((a, b) => a.start_time.localeCompare(b.start_time))
  for (let i = 0; i < entries.length; i++) {
    const p = entries[i]
    if (!p.subject?.trim() || !p.teacher_id) return 'Complete every subject and teacher.'
    if (!Number.isFinite(clockMinutes(p.start_time))
        || !Number.isFinite(clockMinutes(p.end_time))
        || p.start_time >= p.end_time) return 'Check the lesson times.'
    if (i && entries[i - 1].end_time > p.start_time) return 'Two lessons overlap.'
  }
  return ''
}

export default function TimetableWorkspace({
  orgId, classroom, classes = [], rooms = [], teachers = [], shifts = [],
  shiftsReady = true, shiftsLoading = false, shiftsError = '', onRetryShifts,
  date, onDateChange, onSelectClass, onRefreshShifts, onOpenRooms, onManageTeachers,
  openEditorToken, openOneOffToken = 0, onRegisterNavigationGuard,
}) {
  const [params, setParams] = useSearchParams()
  const view = params.get('ttView') === 'weekly' ? 'weekly'
    : params.get('ttView') === 'date' ? 'date' : 'overview'
  const targetDate = view === 'date' && validIsoDay(params.get('ttDate'))
    ? params.get('ttDate') : date
  const [routines, setRoutines] = useState([])
  const [loading, setLoading] = useState(true)
  const [routinesReady, setRoutinesReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState(null)
  const [extraDraft, setExtraDraft] = useState(null)
  const [blockId, setBlockId] = useState('')
  const versionRef = useRef(0)
  const openRef = useRef(0)
  const oneOffRef = useRef(0)
  const baselineRef = useRef('')
  const viewRef = useRef(view)
  const dateDirtyRef = useRef(false)
  const [dateDirty, setDateDirty] = useState(false)
  const registerDateDirty = useCallback((dirty) => {
    dateDirtyRef.current = dirty
    setDateDirty(dirty)
  }, [])

  const refreshRoutines = async () => {
    const v = ++versionRef.current
    setLoading(true)
    try {
      const response = await loadWeeklyRoutines(orgId)
      if (v !== versionRef.current) return false
      if (!response.ok) {
        setRoutinesReady(false)
        setError(response.error || 'Could not load the timetable.')
        return false
      }
      setRoutines(safe(response.data?.routines))
      setRoutinesReady(true)
      setError('')
      return true
    } catch {
      if (v === versionRef.current) {
        setRoutinesReady(false)
        setError('Could not connect to the timetable service.')
      }
      return false
    } finally {
      if (v === versionRef.current) setLoading(false)
    }
  }
  useEffect(() => {
    if (!orgId) return undefined
    let active = true
    const version = ++versionRef.current
    setRoutines([]); setRoutinesReady(false); setLoading(true); setError('')
    loadWeeklyRoutines(orgId).then((result) => {
      if (!active || version !== versionRef.current) return
      if (result.ok) {
        setRoutines(safe(result.data?.routines))
        setRoutinesReady(true)
      } else {
        setRoutinesReady(false)
        setError(result.error || 'Could not load timetable.')
      }
    }).catch(() => {
      if (active && version === versionRef.current) {
        setRoutinesReady(false)
        setError('Timetable service is unavailable.')
      }
    }).finally(() => {
      if (active && version === versionRef.current) setLoading(false)
    })
    return () => { active = false; versionRef.current += 1 }
  }, [orgId])

  useEffect(() => {
    setDraft(null); setExtraDraft(null); setBlockId('')
    setError(''); setNotice(''); baselineRef.current = ''
  }, [classroom?.id, orgId])

  const classRoutines = useMemo(() => routines.filter((rule) =>
    String(rule.class_id) === String(classroom?.id)), [routines, classroom?.id])
  const activeRoutines = classRoutines.filter((r) => r.enabled !== false)
  const selectedRule = classRoutines.find((rule) => rule.id === blockId)
    || activeRoutines[0] || classRoutines[0] || null
  const days = useMemo(() => weekDates(date).map((localDate) => ({
    date: localDate,
    rows: scheduleForDate({
      date: localDate, classroomId: classroom?.id, routines, shifts, teachers,
    }),
  })), [date, classroom?.id, routines, shifts, teachers])
  const selectedRows = useMemo(() => scheduleForDate({
    date: targetDate, classroomId: classroom?.id, routines, shifts, teachers,
  }), [targetDate, classroom?.id, routines, shifts, teachers])

  const setView = (next, localDate = date) => {
    setParams((previous) => {
      const nextParams = new URLSearchParams(previous)
      nextParams.set('tab', 'classroom')
      if (classroom?.id) nextParams.set('ttClass', String(classroom.id))
      if (next === 'overview') {
        nextParams.delete('ttView'); nextParams.delete('ttDate')
      } else {
        nextParams.set('ttView', next)
        if (next === 'date') nextParams.set('ttDate', localDate)
        else nextParams.delete('ttDate')
      }
      return nextParams
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const hasUnsaved = () => Boolean(draft && payloadDirty(draft) !== baselineRef.current)
  useEffect(() => {
    onRegisterNavigationGuard?.(() => {
      if (hasUnsaved() && !window.confirm('Discard unsaved timetable changes?')) return false
      if (dateDirtyRef.current && !window.confirm('Discard unsaved changes for this date?')) return false
      // One confirmation applies to the whole navigation.
      baselineRef.current = ''
      dateDirtyRef.current = false
      setDraft(null)
      setExtraDraft(null)
      return true
    })
    return () => onRegisterNavigationGuard?.(null)
  }, [draft, extraDraft, onRegisterNavigationGuard])
  const closeEditor = () => {
    if (saving) return
    if (hasUnsaved() && !window.confirm('Discard unsaved timetable changes?')) return
    setDraft(null); baselineRef.current = ''; setError('')
    setView('overview')
  }
  useEffect(() => {
    if (viewRef.current === view) return
    const previous = viewRef.current
    viewRef.current = view
    if (previous === 'date' && view !== 'date' && dateDirtyRef.current) {
      if (!window.confirm('Discard unsaved changes for this date?')) {
        viewRef.current = 'date'
        setView('date', targetDate)
        return
      }
      dateDirtyRef.current = false
    }
    if (previous === 'weekly' && view !== 'weekly' && draft && hasUnsaved()) {
      if (!window.confirm('Discard unsaved timetable changes?')) {
        viewRef.current = 'weekly'
        setView('weekly')
        return
      }
    }
    if (view !== 'weekly') { setDraft(null); baselineRef.current = '' }
    if (view !== 'date') setExtraDraft(null)
  }, [view])
  useEffect(() => {
    if (!(view === 'weekly' && hasUnsaved()) && !(view === 'date' && dateDirtyRef.current)) return undefined
    const onBeforeUnload = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [draft, extraDraft, dateDirty, view])
  const beginEdit = (newBlock = false, skipExtraGuard = false) => {
    if (!classroom || saving) return
    if (!routinesReady) { setError('Load the existing timetable before editing.'); return }
    if (!shiftsReady) { setError('Wait for classroom records to load before editing.'); return }
    if (!skipExtraGuard && extraDraft && !window.confirm('Discard the extra class form?')) return
    const initial = timetableDraft(newBlock ? null : selectedRule, {
      classroom, rooms, selectedDate: targetDate,
    })
    if (newBlock && classRoutines.length) {
      initial.label = 'Afternoon classes'
      initial.byDay[initial.selectedDay] = [{
        start_time: '12:00', end_time: '12:40', subject: '', teacher_id: '',
      }]
    }
    baselineRef.current = payloadDirty(initial)
    setDraft(initial); setExtraDraft(null); setError(''); setNotice('')
    setView('weekly')
  }
  useEffect(() => {
    if (view !== 'weekly' || loading || !routinesReady || !classroom || draft) return
    const initial = timetableDraft(selectedRule, { classroom, rooms, selectedDate: date })
    baselineRef.current = payloadDirty(initial)
    setDraft(initial)
  }, [view, loading, classroom?.id, routines])
  useEffect(() => {
    if (!openEditorToken || loading || !classroom || openRef.current === openEditorToken) return
    openRef.current = openEditorToken
    beginEdit(false)
  }, [openEditorToken, loading, classroom?.id])

  const reloadAll = async () => {
    await Promise.all([refreshRoutines(), onRefreshShifts?.()])
  }
  const saveTimetable = async () => {
    if (!draft || saving) return
    if (!shiftsReady) {
      setError('Classroom records are still loading. Save is temporarily unavailable.')
      return
    }
    const invalid = validateTimetable(draft)
    if (invalid) {
      if (invalid.day !== undefined) setDraft((old) => ({ ...old, selectedDay: invalid.day }))
      setError(invalid.error); return
    }
    const payload = timetablePayload(draft)
    if (payload.error) { setError(payload.error); return }
    setSaving(true); setError('')
    try {
      const result = draft.id
        ? await updateWeeklyRoutine(orgId, draft.id, { ...payload, revision: draft.revision })
        : await createWeeklyRoutine(orgId, payload)
      if (!result.ok) { setError(result.error || 'Could not save timetable.'); return }
      baselineRef.current = ''
      setDraft(null)
      setNotice('Timetable saved.')
      setView('overview')
      await reloadAll()
    } catch {
      setError('Could not save timetable. Check your connection and retry.')
    } finally { setSaving(false) }
  }

  const openDate = (localDate = date) => {
    setError(''); setNotice(''); setExtraDraft(null)
    onDateChange(localDate)
    setView('date', localDate)
  }
  const dateEditable = (row) => shiftsReady && isEditable(row, targetDate)
  const dateRestorable = (row) => shiftsReady && isRestorable(row, targetDate)
  const saveDate = async (row, periods) => {
    if (saving || !dateEditable(row) || !row.dateChangesAvailable) return false
    const problem = validateDatePeriods(periods)
    if (problem) { setError(problem); return false }
    const sorted = [...periods].sort((a, b) => a.start_time.localeCompare(b.start_time))
    const end = [...periods].sort((a, b) => a.end_time.localeCompare(b.end_time))
    const rule = classRoutines.find((r) => r.id === row.ruleId)
    if (!rule) { setError('Timetable no longer exists.'); return false }
    const previous = (rule.date_overrides || []).find((v) => v.local_date === targetDate)
    setSaving(true); setError('')
    try {
      const result = await saveWeeklyDateChange(orgId, rule.id, {
        local_date: targetDate, label: row.label,
        start_time: sorted[0].start_time, end_time: end[end.length - 1].end_time,
        periods, reason: previous?.reason || '', revision: previous?.revision,
      })
      if (!result.ok) { setError(result.error || 'Could not save this date.'); return false }
      setNotice('Changes saved for ' + shortDate(targetDate) + ' only.')
      await reloadAll()
      return true
    } catch {
      setError('Could not save this date. Check your connection.')
      return false
    } finally { setSaving(false) }
  }
  const skipDay = async (row) => {
    if (saving || !dateEditable(row) || row.kind !== 'recurring') return
    if (!window.confirm('Skip ' + row.label + ' on ' + shortDate(targetDate) + '?')) return
    setSaving(true); setError('')
    try {
      const r = await skipWeeklyRoutineDate(orgId, row.ruleId, targetDate)
      if (!r.ok) { setError(r.error || 'Could not skip this date.'); return }
      setNotice('Classes skipped on ' + shortDate(targetDate) + '.')
      await reloadAll()
    } catch { setError('Could not skip classes. Try again.') }
    finally { setSaving(false) }
  }
  const restoreDay = async (row) => {
    if (saving || !dateRestorable(row)) return
    if (!window.confirm('Restore ' + row.label + ' on ' + shortDate(targetDate) + '?')) return
    setSaving(true); setError('')
    try {
      const r = await restoreWeeklyRoutineDate(orgId, row.ruleId, targetDate)
      if (!r.ok) { setError(r.error || 'Could not restore classes.'); return }
      setNotice('Regular classes restored.')
      await reloadAll()
    } catch { setError('Could not restore classes. Try again.') }
    finally { setSaving(false) }
  }
  const restoreRegular = async (row) => {
    if (saving || !dateEditable(row) || !row.dateChangesAvailable || !row.changed) return
    const rule = classRoutines.find((r) => r.id === row.ruleId)
    const previous = (rule?.date_overrides || []).find((v) => v.local_date === targetDate)
    if (!previous || !window.confirm('Use the usual lessons for ' + shortDate(targetDate) + '?')) return
    setSaving(true); setError('')
    try {
      const r = await removeWeeklyDateChange(orgId, row.ruleId, targetDate, previous.revision)
      if (!r.ok) { setError(r.error || 'Could not restore normal lessons.'); return }
      setNotice('Normal lessons restored for this date.')
      await reloadAll()
    } catch { setError('Could not restore normal lessons. Try again.') }
    finally { setSaving(false) }
  }
  const openExtra = (row = null) => {
    if (saving || !shiftsReady) return
    setError('')
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kathmandu', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(new Date())
    const [hour, minute] = time.split(':').map(Number)
    const candidate = Math.ceil((hour * 60 + minute + 15) / 15) * 15
    const start = targetDate === nepalDate() && candidate + 45 < 1440 ? candidate : 11 * 60
    const clock = (v) => String(Math.floor(v / 60)).padStart(2, '0') +
      ':' + String(v % 60).padStart(2, '0')
    setExtraDraft(row ? {
      id: row.shift.id, revision: row.shift.revision,
      label: row.label, start: row.start, end: row.end,
    } : { label: 'Extra class', start: clock(start), end: clock(start + 45) })
  }
  useEffect(() => {
    if (!openOneOffToken || oneOffRef.current === openOneOffToken ||
        view !== 'date' || !classroom || !routinesReady || !shiftsReady || saving) return
    oneOffRef.current = openOneOffToken
    openExtra(null)
  }, [openOneOffToken, view, classroom?.id, targetDate, routinesReady, shiftsReady, saving])

  const saveExtra = async (event) => {
    event.preventDefault()
    if (!shiftsReady || !extraDraft || saving) return
    const start = Date.parse(nepalIso(targetDate, extraDraft.start))
    const end = Date.parse(nepalIso(targetDate, extraDraft.end))
    if (!extraDraft.label?.trim() || !Number.isFinite(start) || !Number.isFinite(end)
        || start <= Date.now() || start >= end) {
      setError('Choose a future time and a class name.'); return
    }
    setSaving(true); setError('')
    const values = {
      label: extraDraft.label.trim(), local_date: targetDate,
      opens_at: nepalIso(targetDate, extraDraft.start),
      closes_at: nepalIso(targetDate, extraDraft.end),
      timezone_name: 'Asia/Kathmandu',
    }
    try {
      const result = extraDraft.id
        ? await updateClassShift(orgId, classroom.id, extraDraft.id, { ...values, revision: extraDraft.revision })
        : await createClassShift(orgId, classroom.id, values)
      if (!result.ok) { setError(result.error || 'Could not save extra class.'); return }
      setExtraDraft(null)
      setNotice('Extra class saved for ' + shortDate(targetDate) + '.')
      await onRefreshShifts?.()
    } catch { setError('Could not save extra class. Check your connection.') }
    finally { setSaving(false) }
  }
  const cancelExtra = async (row) => {
    if (saving || !dateEditable(row) || !row.shift) return
    if (!window.confirm('Cancel ' + row.label + ' on ' + shortDate(targetDate) + '?')) return
    setSaving(true); setError('')
    try {
      const r = await cancelClassShift(orgId, classroom.id, row.shift.id, row.shift.revision)
      if (!r.ok) { setError(r.error || 'Could not cancel class.'); return }
      setNotice('Extra class cancelled.')
      await onRefreshShifts?.()
    } catch { setError('Could not cancel class. Try again.') }
    finally { setSaving(false) }
  }

  const dailyDataStatus = !shiftsReady ? <div role="status"
    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D8E3F1] bg-[#F7FAFF] px-3 py-3 text-[12px] text-[#4F6481]">
    <span>{shiftsLoading
      ? 'Loading daily classes. Weekly lessons can be viewed meanwhile.'
      : 'Daily classes unavailable. Date changes and timetable editing are paused.'}</span>
    {!shiftsLoading && <button type="button" className={outline} onClick={onRetryShifts}>
      <RefreshCw size={14}/> Retry classroom data
    </button>}
    {shiftsError && !shiftsLoading && <p role="alert" className="w-full text-[11px] text-danger-strong">{shiftsError}</p>}
  </div> : null

  if (!classroom) return null
  if (!routinesReady) return <section id="shift-section-title" role="status"
    className="scroll-mt-24 rounded-xl border border-[#E1E8F2] bg-white px-5 py-10">
    <h2 className="text-[17px] font-bold text-ink">
      {loading ? 'Loading timetable…' : 'Could not load timetable'}
    </h2>
    {!loading && <>
      <p className="mt-2 text-[13px] text-muted">{error || 'The timetable service is unavailable.'}</p>
      <button type="button" className={outline + ' mt-4'} onClick={refreshRoutines}>
        <RefreshCw size={15}/> Retry
      </button>
    </>}
  </section>
  if (view === 'weekly' && !draft) return <section id="shift-section-title" role="status"
    className="rounded-xl border border-[#E1E8F2] bg-white px-5 py-10 text-[13px] text-muted">
    Preparing the timetable editor…
  </section>
  if (view === 'weekly' && draft) return <section id="shift-section-title" className="scroll-mt-24 w-full space-y-3">
    {dailyDataStatus}
    <TimetableEditor draft={draft} setDraft={setDraft}
      classroom={classroom} rooms={rooms} teachers={teachers} saving={saving}
      canSave={shiftsReady} error={error}
      onClose={closeEditor} onSave={saveTimetable}
      onOpenRooms={() => onOpenRooms?.()}
      onOpenTeachers={() => onManageTeachers?.()}/>
  </section>
  if (view === 'date') return <section id="shift-section-title" className="scroll-mt-24 w-full space-y-3">
    {dailyDataStatus}
    {notice && <p role="status" className="text-[12px] font-semibold text-[#287650]">{notice}</p>}
    <TimetableDatePage date={targetDate} classroom={classroom} rows={selectedRows} teachers={teachers}
      loading={loading} saving={saving} error={error}
      extraDraft={extraDraft} onSetExtraDraft={setExtraDraft} onOpenExtra={openExtra}
      onCloseExtra={() => setExtraDraft(null)} onSaveExtra={saveExtra}
      onBack={() => { dateDirtyRef.current = false; setExtraDraft(null); setError(''); setView('overview') }}
      onSaveDate={saveDate} onSkip={skipDay} onRestore={restoreDay} onRestoreRegular={restoreRegular}
      onCancelExtra={cancelExtra} canChange={dateEditable} canRestore={dateRestorable}
      shiftsReady={shiftsReady}
      onDirtyChange={registerDateDirty}
      onEditWeekly={() => { dateDirtyRef.current = false; setExtraDraft(null); beginEdit(false, true) }}/>
  </section>

  const current = days.find((d) => d.date === date) || { date, rows: [] }
  const lessons = current.rows.flatMap((row) => row.status === 'cancelled'
    ? [] : (row.lessonPeriods || []).map((item) => ({ ...item, owner: row })))
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
  const extraRows = current.rows.filter((row) => row.kind === 'one-time' && row.status !== 'cancelled')
  const week = weekStart(date)
  const weekLabel = shortDate(week) + ' – ' +
    shortDate(addDays(week, 6), { day: 'numeric', month: 'short', year: 'numeric' })
  return <section id="shift-section-title" className="scroll-mt-24 w-full space-y-5" aria-label="Timetable workspace">
    {dailyDataStatus}
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-[23px] font-bold tracking-tight text-ink">Timetable</h2>
        <p className="mt-1 text-[12px] text-muted">{classroom.name}</p>
      </div>
      <button type="button" className={primary} disabled={loading || saving || !shiftsReady} onClick={() => beginEdit(false)}>
        <Pencil size={15}/> {selectedRule ? 'Edit weekly timetable' : 'Set up timetable'}
      </button>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {classes.length > 1 && <select aria-label="Choose class" className={field}
          value={classroom.id} onChange={(event) => {
            onSelectClass?.(event.target.value)
            setParams((p) => { const q = new URLSearchParams(p); q.set('ttClass', event.target.value); return q })
          }}>
          {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>}
        {classRoutines.length > 1 && <select aria-label="Choose teaching block" className={field}
          value={selectedRule?.id || ''} onChange={(event) => setBlockId(event.target.value)}>
          {classRoutines.map((r) => <option key={r.id} value={r.id}>
            {r.label}{r.enabled === false ? ' (paused)' : ''}
          </option>)}
        </select>}
        {selectedRule?.room_name && <span className="text-[12px] text-muted">{selectedRule.room_name}</span>}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Previous week" className={outline + ' !px-2'}
          onClick={() => onDateChange(addDays(date, -7))}><ChevronLeft size={17}/></button>
        <span className="min-w-[145px] text-center text-[12px] font-semibold text-ink">{weekLabel}</span>
        <button type="button" aria-label="Next week" className={outline + ' !px-2'}
          onClick={() => onDateChange(addDays(date, 7))}><ChevronRight size={17}/></button>
        <button type="button" className={outline + ' hidden sm:inline-flex'}
          onClick={() => onDateChange(nepalDate())}>Today</button>
        <label className="relative grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-[#DAE3EF] text-muted">
          <CalendarDays size={16}/>
          <input type="date" aria-label="Jump to date" value={date}
            className="absolute inset-0 cursor-pointer opacity-0"
            onChange={(e) => { if (e.target.value) onDateChange(e.target.value) }}/>
        </label>
      </div>
    </div>

    <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-[#E0E8F3] bg-white" aria-label="Timetable dates">
      {days.map((item, i) => {
        const count = item.rows.reduce((n, r) => n + (r.status === 'cancelled' ? 0 : r.periodCount), 0)
        const active = item.date === date
        return <button key={item.date} type="button" aria-pressed={active}
          onClick={() => { onDateChange(item.date); setError(''); setNotice('') }}
          className={'focus-ring flex min-w-0 flex-col items-center gap-0.5 border-r border-[#E8EDF5] px-1 py-3 text-center last:border-0 ' +
            (active ? 'bg-[#155EEF] text-white' : 'text-[#526781] hover:bg-[#F7FAFE]')}>
          <span className={'text-[10px] font-semibold ' + (active ? 'text-[#E4EEFF]' : 'text-muted')}>{WEEK_DAYS[i].short}</span>
          <span className="text-[16px] font-bold tabular-nums">
            {new Date(item.date + 'T00:00:00Z').getUTCDate()}
          </span>
          <span className={'hidden text-[10px] sm:block ' + (active ? 'text-white/85' : 'text-[#91A0B4]')}>
            {item.rows.some((row) => row.skipped) ? 'Skipped' : count || '–'}
          </span>
        </button>
      })}
    </div>

    <section className="overflow-hidden rounded-xl border border-[#DFE7F1] bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDF1F6] px-4 py-4 sm:px-5">
        <h3 className="text-[16px] font-bold text-ink">
          {shortDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}
        </h3>
        <button type="button" className={outline} onClick={() => openDate(date)}>
          <Pencil size={14}/> Change this date
        </button>
      </header>
      {loading ? <p role="status" className="px-5 py-10 text-[13px] text-muted"><RefreshCw size={16} className="mr-2 inline animate-spin"/> Loading timetable…</p>
        : lessons.length ? <div className="divide-y divide-[#EDF1F6] px-4 sm:px-5">
          {lessons.map((lesson, i) => {
            const previous = lessons[i - 1]
            const gap = previous && previous.owner.id === lesson.owner.id
              && clockMinutes(lesson.start) > clockMinutes(previous.end)
            return <div key={lesson.owner.id + '-' + lesson.start + '-' + i}>
              {gap && <div className="grid grid-cols-[105px_minmax(0,1fr)] bg-[#F9FAFD] py-2 text-[11px] text-muted sm:grid-cols-[150px_1fr_1fr]">
                <span>{previous.end}–{lesson.start}</span><span className="italic">Break</span><span className="hidden sm:block"/>
              </div>}
              <div className="grid grid-cols-[105px_minmax(0,1fr)] items-center gap-2 py-3.5 sm:grid-cols-[150px_minmax(0,1fr)_minmax(0,1fr)]">
                <span className="text-[12px] font-semibold tabular-nums text-[#4F627E]">{lesson.start}–{lesson.end}</span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-ink">{lesson.subject}</p>
                  <p className="truncate text-[11px] text-muted sm:hidden">{lesson.teacher || 'Teacher unassigned'}</p>
                  {classRoutines.length > 1 && <p className="truncate text-[11px] text-muted">{lesson.owner.room || lesson.owner.label}</p>}
                </div>
                <span className="hidden truncate text-[12px] text-[#536985] sm:block">{lesson.teacher || 'Teacher unassigned'}</span>
              </div>
            </div>
          })}
        </div> : <div className="px-5 py-12 text-center">
          <p className="text-[13px] font-semibold text-ink">
            {current.rows.some((r) => r.skipped) ? 'Classes skipped for this date' : 'No lessons scheduled'}
          </p>
          {!selectedRule && <button type="button" className={outline + ' mt-3'} onClick={() => beginEdit(false)}>Set up timetable</button>}
        </div>}
      {extraRows.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1F6] bg-[#FCFDFF] px-4 py-3 text-[12px]">
        <span className="font-semibold text-ink">{row.label}</span>
        <span className="text-muted">{row.start}–{row.end} · Extra class</span>
      </div>)}
      <footer className="border-t border-[#EDF1F6] px-4 py-3 sm:px-5">
        <span className="text-[11px] text-muted">
          {current.rows.some((r) => r.changed) ? 'Changed for this date' : 'Regular weekly timetable'}
        </span>
      </footer>
    </section>
    {classRoutines.length > 0 && <button type="button" disabled={!shiftsReady} onClick={() => beginEdit(true)}
      className="focus-ring text-[12px] font-semibold text-[#456A98] hover:text-brand">
      <Plus size={13} className="mr-1 inline"/> Add another teaching block
    </button>}
    {notice && <p role="status" className="text-[12px] font-semibold text-[#287650]">{notice}</p>}
    {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] font-semibold text-danger-strong">
      {error} <button className="ml-1 underline" type="button" onClick={refreshRoutines}>Retry</button>
    </p>}
  </section>
}
