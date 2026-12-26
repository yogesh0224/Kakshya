import FeedbackToast from './FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
import { scheduleForDate, lessonStatusLabel } from '../lib/classroomDaySchedule'
import {
  WEEK_DAYS, weekDates, weekStart, addDays, shortDate, validIsoDay,
  addLessonToDay, routinePreviewDate, futureTimetableDraft, editableWeeklyRules, verifiedWeeklySaveReceipt, timetablePayload, validateTimetable, clockMinutes,
} from '../lib/timetableModel'
import { timetableTeacherCandidates } from '../lib/institutionClasses'
import WeeklyRoutine from './WeeklyRoutine'
import TimetableEditor from './TimetableEditor'
import TimetableDatePage from './TimetableDatePage'

const primary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#155EEF] px-4 text-[13px] font-semibold text-white hover:bg-[#0E4EC5] disabled:opacity-45'
const outline = 'focus-ring inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-[#DAE3EF] bg-white px-3 text-[12px] font-semibold text-[#465A76] hover:bg-[#F5F8FD] disabled:opacity-45'
const field = 'focus-ring min-h-10 min-w-0 rounded-lg border border-[#DAE3EF] bg-white px-3 text-[13px] text-ink'
const isEditable = (row, localDate) => !row.ruleUnavailable && row.status === 'planned'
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
  orgId, classroom, classes = [], rooms = [], teachers = [], teacherAssignment, shifts = [],
  shiftsReady = true, shiftsLoading = false, shiftsError = '', onRetryShifts,
  date, onDateChange, onSelectClass, onRefreshShifts, onOpenRooms, onManageTeachers,
  openEditorToken, onRegisterNavigationGuard,
}) {
  const [params, setParams] = useSearchParams()
  const candidates = useMemo(() => timetableTeacherCandidates(teacherAssignment?.members, classroom),
    [teacherAssignment?.members, classroom])
  const teacherPicker = {
    assigned: teachers,
    available: candidates,
    busy: teacherAssignment?.busy,
    error: teacherAssignment?.error,
    refresh: teacherAssignment?.refresh,
    manage: onManageTeachers,
    assign: (membershipId, onAssigned) => teacherAssignment?.open(classroom.id, membershipId, onAssigned),
  }
  const view = params.get('ttView') === 'weekly' ? 'weekly'
    : params.get('ttView') === 'date' ? 'date' : 'overview'
  const targetDate = view === 'date' && validIsoDay(params.get('ttDate'))
    ? params.get('ttDate') : date
  const [routines, setRoutines] = useState([])
  const [loading, setLoading] = useState(true)
  const [routinesReady, setRoutinesReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const saveLock = useRef(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState(null)
  const [extraDraft, setExtraDraft] = useState(null)
  const [classQuery, setClassQuery] = useState('')
  const [byDate, setByDate] = useState(false)
  const [blockId, setBlockId] = useState('')
  const versionRef = useRef(0)
  const openRef = useRef(0)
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
      if (!response.ok || !Array.isArray(response.data?.routines)) {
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
      if (result.ok && Array.isArray(result.data?.routines)) {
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
    setDraft(null); setExtraDraft(null); setBlockId(''); setClassQuery('')
    setError(''); setNotice(''); baselineRef.current = ''
  }, [classroom?.id, orgId])

  const classRoutines = useMemo(() => routines.filter((rule) =>
    String(rule.class_id) === String(classroom?.id)), [routines, classroom?.id])
  const editableRoutines = editableWeeklyRules(classRoutines, nepalDate())
  const activeRoutines = editableRoutines.filter((r) => r.enabled !== false)
  const selectedRule = editableRoutines.find((rule) => rule.id === blockId)
    || activeRoutines[0] || editableRoutines[0] || null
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
      nextParams.set('section', 'schedule')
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
  useLayoutEffect(() => {
    const guard = async () => {
      if (saving || saveLock.current) return false
      if (hasUnsaved() && !await confirmAction('Discard unsaved timetable changes?')) return false
      if ((dateDirtyRef.current || extraDraft) && !await confirmAction('Discard unsaved changes for this date?')) return false
      // Do not mutate any draft until every required confirmation succeeds.
      baselineRef.current = payloadDirty(draft)
      dateDirtyRef.current = false
      setDraft(null)
      setExtraDraft(null)
      return true
    }
    guard.needsConfirmation = () => Boolean(saving || saveLock.current || hasUnsaved() || dateDirtyRef.current || extraDraft)
    onRegisterNavigationGuard?.(guard)
    return () => onRegisterNavigationGuard?.(null)
  }, [draft, extraDraft, saving, onRegisterNavigationGuard])
  const closeEditor = async () => {
    if (saving || saveLock.current) return
    if (hasUnsaved() && !await confirmAction('Discard unsaved timetable changes?')) return
    setDraft(null); baselineRef.current = ''; setError('')
    setView('overview')
  }
  useEffect(() => {
    if (viewRef.current === view) return
    // The router blocker and explicit action guards decide BEFORE navigation.
    // Never try to restore a previous route after its form has unmounted.
    viewRef.current = view
    if (view !== 'weekly') { setDraft(null); baselineRef.current = '' }
    if (view !== 'date') { dateDirtyRef.current = false; setExtraDraft(null) }
  }, [view])
  useEffect(() => {
    if (!saving && !(view === 'weekly' && hasUnsaved()) && !(view === 'date' && (dateDirtyRef.current || extraDraft))) return undefined
    const onBeforeUnload = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [draft, extraDraft, dateDirty, view, saving])
  const beginEdit = async (newBlock = false, skipExtraGuard = false, weekday = null) => {
    if (!classroom || saving || saveLock.current) return
    if (!routinesReady) { setError('Load the existing timetable before editing.'); return }
    if (!shiftsReady) { setError('Wait for classroom records to load before editing.'); return }
    if (!skipExtraGuard && extraDraft && !await confirmAction('Discard the extra class form?')) return
    const initial = futureTimetableDraft(newBlock ? null : selectedRule, {
      classroom, rooms, selectedDate: targetDate,
    })
    const beforeDayEdit = payloadDirty(initial)
    if (weekday !== null && initial.id) {
      initial.selectedDay = weekday
      if (!initial.activeDays.includes(weekday)) {
        initial.activeDays.push(weekday)
        initial.byDay = addLessonToDay(initial.byDay, weekday)
      }
    }
    if (newBlock && classRoutines.length) {
      initial.label = 'Afternoon classes'
      initial.byDay[initial.selectedDay] = [{
        start_time: '12:00', end_time: '12:40', subject: '', teacher_id: '',
      }]
    }
    baselineRef.current = weekday === null ? payloadDirty(initial) : beforeDayEdit
    setDraft(initial); setExtraDraft(null); setError(''); setNotice('')
    setView('weekly')
  }
  useEffect(() => {
    if (view !== 'weekly' || loading || !routinesReady || !classroom || draft) return
    const initial = futureTimetableDraft(selectedRule, { classroom, rooms, selectedDate: date })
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
    if (!draft || saving || saveLock.current) return
    if (!shiftsReady) {
      setError('Classroom records are still loading. Save is temporarily unavailable.')
      return
    }
    if (!routinesReady || loading) { setError('Refresh the existing timetable before saving.'); return }
    if (!rooms.some((room) => room.enabled && String(room.id) === String(draft.room_id) && room.classes?.some((item) => String(item.id) === String(classroom.id)))) {
      setError('Choose an available room assigned to this class.'); return
    }
    const invalid = validateTimetable(draft)
    if (invalid) {
      if (invalid.day !== undefined) setDraft((old) => ({ ...old, selectedDay: invalid.day }))
      setError(invalid.error); return
    }
    const missingTeacherDay = draft.activeDays.find((day) => draft.byDay[day]?.some((lesson) => !teachers.some((teacher) => String(teacher.id) === String(lesson.teacher_id))))
    if (missingTeacherDay !== undefined) {
      setDraft((old) => ({ ...old, selectedDay: missingTeacherDay }))
      setError('Replace any unavailable teacher before saving.'); return
    }
    const payload = timetablePayload(draft)
    if (payload.error) { setError(payload.error); return }
    const decisionDay = nepalDate()
    if (draft.id && payload.effective_from <= decisionDay) {
      setError('Choose tomorrow or a later date. Use Change this date for today.'); return
    }
    if (draft.id && !await confirmAction('Apply recurring changes from ' + payload.effective_from + '? Earlier dates and recorded periods will be preserved.')) return
    if (saveLock.current) return
    saveLock.current = true
    setSaving(true); setError('')
    try {
      const result = draft.id
        ? await updateWeeklyRoutine(orgId, draft.id, { ...payload, revision: draft.revision })
        : await createWeeklyRoutine(orgId, payload)
      if (!result.ok || !verifiedWeeklySaveReceipt(result.data, draft, payload, decisionDay)) {
        if (result.ok || result.uncertain) {
          setRoutinesReady(false)
          setError('Save not confirmed. Reload the timetable and check its effective dates before trying again.')
        } else setError(result.error || 'Could not save timetable.')
        return
      }
      baselineRef.current = ''
      setDraft(null)
      setBlockId(result.data.id)
      const preview = routinePreviewDate(draft, date)
      onDateChange(preview)
      setNotice('Timetable saved from ' + payload.effective_from + (draft.enabled ? '.' : '. This timetable is paused.'))
      setView('overview')
      await reloadAll()
    } catch {
      setRoutinesReady(false)
      setError('Save not confirmed. Reload the timetable and check its effective dates before trying again.')
    } finally { saveLock.current = false; setSaving(false) }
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
    if (saveLock.current) return false
    saveLock.current = true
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
    } finally { saveLock.current = false; setSaving(false) }
  }
  const skipDay = async (row) => {
    if (saving || !dateEditable(row) || row.kind !== 'recurring') return
    if (!await confirmAction('Skip ' + row.label + ' on ' + shortDate(targetDate) + '?')) return
    if (saveLock.current) return
    saveLock.current = true
    setSaving(true); setError('')
    try {
      const r = await skipWeeklyRoutineDate(orgId, row.ruleId, targetDate)
      if (!r.ok) { setError(r.error || 'Could not skip this date.'); return }
      setNotice('Classes skipped on ' + shortDate(targetDate) + '.')
      await reloadAll()
    } catch { setError('Could not skip classes. Try again.') }
    finally { saveLock.current = false; setSaving(false) }
  }
  const restoreDay = async (row) => {
    if (saving || !dateRestorable(row)) return
    if (!await confirmAction('Restore ' + row.label + ' on ' + shortDate(targetDate) + '?')) return
    if (saveLock.current) return
    saveLock.current = true
    setSaving(true); setError('')
    try {
      const r = await restoreWeeklyRoutineDate(orgId, row.ruleId, targetDate)
      if (!r.ok) { setError(r.error || 'Could not restore classes.'); return }
      setNotice('Regular classes restored.')
      await reloadAll()
    } catch { setError('Could not restore classes. Try again.') }
    finally { saveLock.current = false; setSaving(false) }
  }
  const restoreRegular = async (row) => {
    if (saving || !dateEditable(row) || !row.dateChangesAvailable || !row.changed) return
    const rule = classRoutines.find((r) => r.id === row.ruleId)
    const previous = (rule?.date_overrides || []).find((v) => v.local_date === targetDate)
    if (!previous || !await confirmAction('Use the usual lessons for ' + shortDate(targetDate) + '?')) return
    if (saveLock.current) return
    saveLock.current = true
    setSaving(true); setError('')
    try {
      const r = await removeWeeklyDateChange(orgId, row.ruleId, targetDate, previous.revision)
      if (!r.ok) { setError(r.error || 'Could not restore normal lessons.'); return }
      setNotice('Normal lessons restored for this date.')
      await reloadAll()
    } catch { setError('Could not restore normal lessons. Try again.') }
    finally { saveLock.current = false; setSaving(false) }
  }
  const openExtra = (row = null) => {
    if (saving || saveLock.current || !shiftsReady) return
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
  const saveExtra = async (event) => {
    event.preventDefault()
    if (!shiftsReady || !extraDraft || saving) return
    const start = Date.parse(nepalIso(targetDate, extraDraft.start))
    const end = Date.parse(nepalIso(targetDate, extraDraft.end))
    if (!extraDraft.label?.trim() || !Number.isFinite(start) || !Number.isFinite(end)
        || start <= Date.now() || start >= end) {
      setError('Choose a future time and a class name.'); return
    }
    if (saveLock.current) return
    saveLock.current = true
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
    finally { saveLock.current = false; setSaving(false) }
  }
  const cancelExtra = async (row) => {
    if (saving || !dateEditable(row) || !row.shift) return
    if (!await confirmAction('Cancel ' + row.label + ' on ' + shortDate(targetDate) + '?')) return
    if (saveLock.current) return
    saveLock.current = true
    setSaving(true); setError('')
    try {
      const r = await cancelClassShift(orgId, classroom.id, row.shift.id, row.shift.revision)
      if (!r.ok) { setError(r.error || 'Could not cancel class.'); return }
      setNotice('Extra class cancelled.')
      await onRefreshShifts?.()
    } catch { setError('Could not cancel class. Try again.') }
    finally { saveLock.current = false; setSaving(false) }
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
      classroom={classroom} rooms={rooms} teacherPicker={teacherPicker} saving={saving}
      canSave={shiftsReady} error={error}
      onClose={closeEditor} onSave={saveTimetable}
      onOpenRooms={() => onOpenRooms?.()}/>
  </section>
  if (view === 'date') return <section id="shift-section-title" className="scroll-mt-24 w-full space-y-3">
    {dailyDataStatus}
    {notice && <FeedbackToast message={notice} onDismiss={() => setNotice('')} />}
    <TimetableDatePage key={orgId + '/' + classroom.id + '/' + targetDate} date={targetDate} classroom={classroom} rows={selectedRows} teacherPicker={teacherPicker}
      loading={loading} saving={saving} error={error}
      extraDraft={extraDraft} onSetExtraDraft={setExtraDraft} onOpenExtra={openExtra}
      onCloseExtra={() => setExtraDraft(null)} onSaveExtra={saveExtra}
      onBack={() => { dateDirtyRef.current = false; setExtraDraft(null); setError(''); setByDate(true); onDateChange(targetDate); setView('overview') }}
      onSaveDate={saveDate} onSkip={skipDay} onRestore={restoreDay} onRestoreRegular={restoreRegular}
      onCancelExtra={cancelExtra} canChange={dateEditable} canRestore={dateRestorable}
      shiftsReady={shiftsReady}
      onDirtyChange={registerDateDirty}
      onEditWeekly={() => { dateDirtyRef.current = false; setExtraDraft(null); beginEdit(false, true) }}/>
  </section>

  const showRoutine = selectedRule && !byDate && routinesReady
  const current = days.find((d) => d.date === date) || { date, rows: [] }
  const lessons = current.rows.flatMap((row) => row.status === 'cancelled'
    ? [] : (row.lessonPeriods || []).map((item) => ({ ...item, owner: row })))
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
  const extraRows = current.rows.filter((row) => row.kind === 'one-time' && row.status !== 'cancelled')
  const week = weekStart(date)
  const switchClass = async id => {
    if (extraDraft && !await confirmAction('Discard the extra class form?')) return
    setClassQuery('')
    onSelectClass?.(id)
    setParams(previous => {
      const next = new URLSearchParams(previous)
      next.set('ttClass', id)
      return next
    })
  }
  const query = classes.length > 5 ? classQuery.trim().toLowerCase() : ''
  const matchingClasses = query ? classes.filter(item => item.name.toLowerCase().includes(query)) : []
  const scheduled = new Set(editableWeeklyRules(routines, nepalDate()).filter(r => r.enabled !== false).map(r => String(r.class_id)))
  const weekLabel = shortDate(week) + ' – ' +
    shortDate(addDays(week, 6), { day: 'numeric', month: 'short', year: 'numeric' })
  return <section id="shift-section-title" className="scroll-mt-24 w-full space-y-3" aria-label="Timetable workspace">
    {dailyDataStatus}
    {notice && <FeedbackToast message={notice} onDismiss={() => setNotice('')} />}
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-[23px] font-bold tracking-tight text-ink">Timetable</h2>
        <p className="mt-1 text-[12px] text-muted">{classroom.name} · Nepal time</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
      {selectedRule && <div className="inline-flex rounded-lg border border-line bg-white p-1" role="group" aria-label="Timetable view">
        {['Weekly routine', 'By date'].map((label, i) => <button key={label} type="button" aria-pressed={byDate === Boolean(i)}
          className={'focus-ring min-h-9 rounded-md px-3 text-[13px] font-semibold ' + (byDate === Boolean(i) ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-subtle')}
          onClick={() => setByDate(Boolean(i))}>{label}</button>)}
      </div>}
      {(!selectedRule || showRoutine) && <button type="button" className={primary} disabled={loading || saving || !shiftsReady} onClick={() => beginEdit(false)}>
        <Pencil size={15}/> {selectedRule ? 'Edit weekly timetable' : 'Set up timetable'}
      </button>}
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {classes.length > 1 && <select aria-label="Choose class" className={field + ' max-w-full'}
          value={classroom.id} disabled={saving} onChange={event => switchClass(event.target.value)}>
          {classes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>}
        {classes.length > 5 && <input type="search" className={field + ' max-w-full'} aria-label="Find class routine"
          placeholder="Find a class…" value={classQuery} onChange={event => setClassQuery(event.target.value)}/>}
        {editableRoutines.length > 1 && <select aria-label="Choose teaching block" className={field}
          value={selectedRule?.id || ''} onChange={(event) => setBlockId(event.target.value)}>
          {editableRoutines.map((r) => <option key={r.id} value={r.id}>
            {r.label} · from {r.effective_from}{r.effective_until ? ' to ' + r.effective_until : ''}{r.enabled === false ? ' (paused)' : ''}
          </option>)}
        </select>}
        {selectedRule?.room_name && <span className="text-[12px] text-muted">Weekly room · {selectedRule.room_name}</span>}
      </div>
      {!showRoutine && <div className="flex flex-wrap items-center gap-2">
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
      </div>}
    </div>

    {query && <section aria-label="Matching classes" className="max-h-56 divide-y divide-line overflow-auto rounded-xl border border-line bg-white">
      {matchingClasses.map(item => <button key={item.id} type="button" disabled={saving}
        className="focus-ring flex min-h-11 w-full items-center justify-between gap-3 px-4 text-left text-[13px] font-semibold hover:bg-subtle"
        onClick={() => switchClass(item.id)}>
        <span className="break-words">{item.name}</span>
        <span className="shrink-0 text-xs text-muted">{scheduled.has(String(item.id)) ? 'Weekly routine' : 'No active routine'}</span>
      </button>)}
      {!matchingClasses.length && <p role="status" className="p-3 text-sm text-muted">No matching classes</p>}
    </section>}
    {showRoutine ? <WeeklyRoutine rule={selectedRule} teachers={teachers} disabled={loading || saving || !shiftsReady}
      onEdit={day => beginEdit(false, false, day)}/> : <>
    <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-[#E0E8F3] bg-white" aria-label="Timetable dates">
      {days.map((item, i) => {
        const count = item.rows.reduce((n, r) => n + (r.status === 'cancelled' ? 0 : r.periodCount), 0)
        const active = item.date === date
        const isToday = item.date === nepalDate()
        return <button key={item.date} type="button" aria-pressed={active} aria-current={isToday ? 'date' : undefined}
          aria-label={shortDate(item.date, { weekday: 'long', day: 'numeric', month: 'long' }) + (shiftsReady ? ', ' + count + (count === 1 ? ' lesson' : ' lessons') : ', daily status unavailable')}
          onClick={() => { onDateChange(item.date); setError(''); setNotice('') }}
          className={'focus-ring flex min-w-0 flex-col items-center gap-0.5 border-r border-[#E8EDF5] px-1 py-3 text-center last:border-0 ' +
            (active ? 'bg-[#155EEF] text-white' : 'text-[#526781] hover:bg-[#F7FAFE]')}>
          <span className={'text-[10px] font-semibold ' + (active ? 'text-[#E4EEFF]' : 'text-muted')}>{WEEK_DAYS[i].short}</span>
          <span className="text-[16px] font-bold tabular-nums">
            {new Date(item.date + 'T00:00:00Z').getUTCDate()}
          </span>
          <span className={'hidden text-[10px] sm:block ' + (active ? 'text-white/85' : 'text-[#91A0B4]')}>
            {!shiftsReady ? 'Partial' : count ? count + (count === 1 ? ' lesson' : ' lessons') : item.rows.some((row) => row.skipped) ? 'Skipped' : '—'}
          </span>
        </button>
      })}
    </div>

    <section className="overflow-hidden rounded-xl border border-[#DFE7F1] bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDF1F6] px-4 py-4 sm:px-5">
        <h3 className="text-[16px] font-bold text-ink">
          {shortDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}
        </h3>
        <button type="button" className={outline} disabled={!shiftsReady || saving} onClick={() => openDate(date)}>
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
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-4 md:grid-cols-[120px_minmax(0,1.2fr)_minmax(0,1fr)_auto]">
                <span className="text-[13px] font-semibold tabular-nums text-brand">{lesson.start}–{lesson.end}</span>
                <div className="col-start-1 min-w-0 md:col-auto">
                  <p className="break-words text-[15px] font-semibold text-ink">{lesson.subject}</p>
                  {lesson.owner.roomSource === 'scheduled' && lesson.owner.room &&
                    <p className="mt-0.5 break-words text-xs text-muted">Scheduled room · {lesson.owner.room}</p>}
                </div>
                <span className="col-start-1 break-words text-[13px] text-muted md:col-auto">{lesson.teacher || 'Teacher unassigned'}</span>
                <span className={'col-start-2 row-start-1 rounded-md px-2 py-1 text-xs font-medium md:col-auto md:row-auto ' +
                  (lesson.owner.recorded && lesson.status === 'active' ? 'bg-emerald-50 text-emerald-800' : 'bg-subtle text-muted')}>
                  {lessonStatusLabel(lesson, date < nepalDate())}
                </span>
              </div>
            </div>
          })}
        </div> : <div className="px-5 py-12 text-center">
          <p className="text-[13px] font-semibold text-ink">
            {!shiftsReady ? 'Daily schedule is not fully verified' : current.rows.some((r) => r.skipped) ? 'Classes skipped for this date' : 'No lessons scheduled'}
          </p>
          {shiftsReady && <p className="mt-2 text-[12px] text-muted">{selectedRule ? 'Use Change this date for a one-off change, or edit the weekly timetable for recurring lessons.' : 'Use Set up timetable above to add repeating lessons.'}</p>}
        </div>}
      {extraRows.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1F6] bg-[#FCFDFF] px-4 py-3 text-[12px]">
        <span className="font-semibold text-ink">{row.label}</span>
        <span className="text-muted">{row.start}–{row.end} · Extra class</span>
      </div>)}
      {(!shiftsReady || current.rows.some(r => r.changed || r.roomSource === 'unknown')) &&
        <footer className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-3 text-xs text-muted sm:px-5">
          {!shiftsReady && <span>Daily status unavailable</span>}
          {current.rows.some(r => r.changed) && <span>Changed for this date</span>}
          {current.rows.some(r => r.roomSource === 'unknown') && <span>Room information is missing from some class records.</span>}
        </footer>}
    </section>
    </>}
    {showRoutine && <button type="button" disabled={!shiftsReady} onClick={() => beginEdit(true)}
      className="focus-ring text-[12px] font-semibold text-[#456A98] hover:text-brand">
      <Plus size={13} className="mr-1 inline"/> Add another teaching block
    </button>}
    {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] font-semibold text-danger-strong">
      {error} <button className="ml-1 underline" type="button" onClick={refreshRoutines}>Retry</button>
    </p>}
  </section>
}
