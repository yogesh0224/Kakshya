import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Check, MoreHorizontal, Pencil, Plus, RefreshCw, X } from 'lucide-react'
import {
  loadWeeklyRoutines, createWeeklyRoutine, updateWeeklyRoutine,
  saveWeeklyDateChange, skipWeeklyRoutineDate, restoreWeeklyRoutineDate,
  createClassShift, updateClassShift, cancelClassShift,
  nepalDate, nepalIso,
} from '../lib/classroomAccessApi'
import { scheduleForDate } from '../lib/classroomDaySchedule'
import {
  WEEK_DAYS, weekDates, weekStart, addDays, shortDate, weekdayOf,
  timetableDraft, timetablePayload, validateTimetable, clockMinutes,
} from '../lib/timetableModel'
import TimetableEditor from './TimetableEditor'
import TimetableLessonDrawer from './TimetableLessonDrawer'

const primary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#155EEF] px-3.5 text-[13px] font-semibold text-white hover:bg-[#0F50C6] disabled:cursor-not-allowed disabled:opacity-50'
const outline = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#DBE3F0] bg-white px-3 text-[13px] font-semibold text-[#3B4B65] hover:bg-[#F5F8FE] disabled:cursor-not-allowed disabled:opacity-50'
const input = 'focus-ring min-h-10 w-full min-w-0 rounded-lg border border-[#DBE3F0] bg-white px-3 text-[13px] text-ink'
const safeArray = (items) => Array.isArray(items) ? items : []
const kindName = (rule) => rule?.label || 'Regular classes'
const selectableRow = (row, date) => row.status === 'planned'
  && Date.parse(nepalIso(date, row.start)) > Date.now()
const validLessons = (periods) => {
  if (!periods?.length) return 'Add a lesson.'
  const sorted = [...periods].sort((a, b) => a.start_time.localeCompare(b.start_time))
  const usedTeachers = new Set()
  for (let i = 0; i < sorted.length; i++) {
    const lesson = sorted[i]
    if (!lesson.subject?.trim() || !lesson.teacher_id) return 'Enter each subject and teacher.'
    if (!Number.isFinite(clockMinutes(lesson.start_time))
        || !Number.isFinite(clockMinutes(lesson.end_time))
        || lesson.start_time >= lesson.end_time) return 'Check the lesson times.'
    if (i && sorted[i - 1].end_time > lesson.start_time) return 'Two lessons overlap.'
    if (usedTeachers.has(String(lesson.teacher_id))) return 'This teacher is already in the same block.'
    usedTeachers.add(String(lesson.teacher_id))
  }
  return ''
}

export default function TimetableWorkspace({
  orgId, classroom, classes = [], rooms = [], teachers = [], shifts = [],
  date, onDateChange, onSelectClass, onRefreshShifts, onOpenRooms, onManageTeachers,
  onRoutinesLoaded, openEditorToken,
}) {
  const [routines, setRoutines] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [draft, setDraft] = useState(null)
  const [lessonEdit, setLessonEdit] = useState(null)
  const [oneTimeEdit, setOneTimeEdit] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [blockId, setBlockId] = useState('')
  const versionRef = useRef(0)
  const editorTokenRef = useRef(0)
  const menuRef = useRef(null)
  const oneTimeDialogRef = useRef(null)
  const oneTimeCloseRef = useRef(null)
  useEffect(() => {
    if (!menuOpen) return undefined
    const onPointer = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false)
    }
    const onKey = (event) => { if (event.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])
  useEffect(() => {
    if (!oneTimeEdit) return undefined
    const previous = document.activeElement
    oneTimeCloseRef.current?.focus()
    const onKey = (event) => {
      if (event.key === 'Escape' && !saving) {
        event.preventDefault(); setOneTimeEdit(null); return
      }
      if (event.key !== 'Tab') return
      const controls = oneTimeDialogRef.current?.querySelectorAll('input:not([disabled]), button:not([disabled])')
      if (!controls?.length) return
      if (event.shiftKey && document.activeElement === controls[0]) {
        event.preventDefault(); controls[controls.length - 1].focus()
      } else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) {
        event.preventDefault(); controls[0].focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (previous?.isConnected) previous.focus()
    }
  }, [Boolean(oneTimeEdit), saving])

  const refreshRoutines = async () => {
    const version = ++versionRef.current
    setLoading(true)
    const response = await loadWeeklyRoutines(orgId)
    if (version !== versionRef.current) return false
    setLoading(false)
    if (!response.ok) { setError(response.error || 'Could not load timetable.'); return false }
    const next = safeArray(response.data?.routines)
    setRoutines(next)
    onRoutinesLoaded?.(next)
    setError('')
    return true
  }
  useEffect(() => {
    if (!orgId) return undefined
    let alive = true
    const version = ++versionRef.current
    setLoading(true)
    setRoutines([])
    setError('')
    loadWeeklyRoutines(orgId).then((response) => {
      if (!alive || version !== versionRef.current) return
      setLoading(false)
      if (response.ok) {
        const next = safeArray(response.data?.routines)
        setRoutines(next)
        onRoutinesLoaded?.(next)
      } else {
        onRoutinesLoaded?.(null)
        setError(response.error || 'Could not load timetable.')
      }
    })
    return () => { alive = false; versionRef.current += 1 }
  }, [orgId])
  useEffect(() => {
    setDraft(null); setLessonEdit(null); setOneTimeEdit(null); setMenuOpen(false)
    setBlockId('')
    setNotice('')
  }, [classroom?.id])

  const classRoutines = useMemo(() => routines.filter((rule) =>
    String(rule.class_id) === String(classroom?.id)), [routines, classroom?.id])
  const activeRules = classRoutines.filter((rule) => rule.enabled !== false)
  const selectedRule = classRoutines.find((rule) => rule.id === blockId)
    || activeRules[0] || classRoutines[0] || null
  const calendar = weekDates(date)
  const dates = useMemo(() => calendar.map((day) => ({
    date: day,
    rows: scheduleForDate({
      date: day, classroomId: classroom?.id,
      routines, shifts, teachers,
    }),
  })), [date, classroom?.id, routines, shifts, teachers])
  const day = dates.find((item) => item.date === date) || { date, rows: [] }
  const rows = day.rows
  const currentWeekday = WEEK_DAYS.find((d) => d.index === weekdayOf(date))
  const dayLabel = currentWeekday?.name || 'Selected day'
  const sortedLessons = rows.flatMap((row) =>
    row.status === 'cancelled' ? [] : (row.lessonPeriods || []).map((lesson, index) =>
      ({ ...lesson, owner: row, index })))
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
  const unfilled = rows.filter((row) => row.status !== 'cancelled' && !(row.lessonPeriods || []).length)
  const skipped = rows.filter((row) => row.skipped)
  const multipleBlocks = classRoutines.length > 1
  const futureRow = (row) => selectableRow(row, date)
  const canRestore = (row) => row.skipped
    && Date.parse(nepalIso(date, row.start)) > Date.now()

  const reloadAll = async () => {
    await Promise.all([refreshRoutines(), onRefreshShifts?.()])
  }
  useEffect(() => {
    if (!openEditorToken || loading || !classroom ||
        openEditorToken === editorTokenRef.current) return
    editorTokenRef.current = openEditorToken
    setDraft(timetableDraft(selectedRule, { classroom, rooms, selectedDate: date }))
    setError(''); setNotice('')
  }, [openEditorToken, loading, classroom?.id])

  const beginEdit = (newBlock = false, preferredDay) => {
    setMenuOpen(false); setError(''); setNotice('')
    const current = newBlock ? null : selectedRule
    const next = timetableDraft(current, {
      classroom, rooms, selectedDate: date,
    })
    if (newBlock && classRoutines.length) {
      next.label = 'Afternoon classes'
      next.byDay[next.selectedDay] = [{
        start_time: '12:00', end_time: '12:45', subject: '', teacher_id: '',
      }]
    }
    if (preferredDay !== undefined && next.activeDays.includes(preferredDay)) {
      next.selectedDay = preferredDay
    }
    setDraft(next)
  }
  const saveTimetable = async () => {
    if (saving || !draft) return
    const invalid = validateTimetable(draft)
    if (invalid) {
      if (invalid.day !== undefined) setDraft((old) => ({ ...old, selectedDay: invalid.day }))
      setError(invalid.error); return
    }
    const payload = timetablePayload(draft)
    if (payload.error) { setError(payload.error); return }
    setSaving(true); setError('')
    const result = draft.id
      ? await updateWeeklyRoutine(orgId, draft.id, { ...payload, revision: draft.revision })
      : await createWeeklyRoutine(orgId, payload)
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Could not save timetable.'); return }
    setDraft(null)
    setNotice('Timetable saved.')
    await reloadAll()
  }
  const beginLesson = (lesson, row, index) => {
    if (saving || !futureRow(row) || row.kind !== 'recurring') return
    const rule = classRoutines.find((item) => item.id === row.ruleId)
    if (!rule) return
    setError('')
    setLessonEdit({ mode: 'lesson', row, rule, index,
      lesson: { ...lesson, teacher_id: lesson.teacherId },
    })
    setMenuOpen(false)
  }
  const beginDateChange = (row) => {
    if (!futureRow(row)) return
    if (!row.dateChangesAvailable) {
      setError('Changes for one date are not enabled on this server.')
      setMenuOpen(false)
      return
    }
    const rule = classRoutines.find((item) => item.id === row.ruleId)
    if (!rule) return
    setError('')
    setLessonEdit({ mode: 'day', rule, row })
    setMenuOpen(false)
  }
  const saveLesson = async ({ scope, periods }) => {
    if (saving || !lessonEdit) return
    const { rule, row, mode, index } = lessonEdit
    const isDate = scope === 'date' || mode === 'day'
    if (isDate && !row.dateChangesAvailable) {
      setError('Changes for one date are not enabled on this server.'); return
    }
    setSaving(true); setError('')
    let result
    if (isDate) {
      const original = (row.lessonPeriods || []).map((item) => ({
        start_time: item.start, end_time: item.end, subject: item.subject, teacher_id: item.teacherId,
      }))
      const updated = mode === 'day' ? periods : original.map((item, i) =>
        i === index ? periods[0] : item)
      const issue = validLessons(updated)
      if (issue) { setSaving(false); setError(issue); return }
      const times = [...updated].sort((a, b) => a.start_time.localeCompare(b.start_time))
      const ends = [...updated].sort((a, b) => a.end_time.localeCompare(b.end_time))
      const existing = (rule.date_overrides || []).find((item) => item.local_date === date)
      result = await saveWeeklyDateChange(orgId, rule.id, {
        local_date: date, label: row.label,
        start_time: times[0].start_time,
        end_time: ends[ends.length - 1].end_time,
        periods: updated, reason: existing?.reason || '',
        revision: existing?.revision,
      })
    } else {
      const next = timetableDraft(rule, { classroom, rooms, selectedDate: date })
      const weekday = weekdayOf(date)
      const regular = next.byDay[weekday]
      const target = lessonEdit.lesson
      const matchingIndex = regular.findIndex((item) =>
        item.start_time === target.start && item.end_time === target.end
        && item.subject === target.subject && String(item.teacher_id) === String(target.teacherId))
      if (matchingIndex === -1) {
        setSaving(false)
        setError('This lesson differs from the normal timetable. Open Edit timetable instead.')
        return
      }
      next.byDay[weekday] = regular.map((item, i) => i === matchingIndex
        ? { ...periods[0] } : item)
      const invalid = validateTimetable(next)
      if (invalid) { setSaving(false); setError(invalid.error); return }
      result = await updateWeeklyRoutine(orgId, rule.id, {
        ...timetablePayload(next), revision: rule.revision,
      })
    }
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Could not save lesson.'); return }
    setLessonEdit(null)
    setNotice(isDate ? 'Changed this date.' : 'Normal timetable updated.')
    await reloadAll()
  }
  const skipDay = async (row) => {
    if (saving || !futureRow(row)) return
    setMenuOpen(false)
    if (!window.confirm('Skip ' + kindName(row) + ' on ' + shortDate(date) + '?')) return
    setSaving(true); setError('')
    const result = await skipWeeklyRoutineDate(orgId, row.ruleId, date)
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Could not skip this date.'); return }
    setNotice('Classes skipped for ' + shortDate(date) + '.')
    await reloadAll()
  }
  const restoreDay = async (row) => {
    if (saving || !canRestore(row)) return
    setMenuOpen(false)
    if (!window.confirm('Restore ' + row.label + ' on ' + shortDate(date) + '?')) return
    setSaving(true); setError('')
    const result = await restoreWeeklyRoutineDate(orgId, row.ruleId, date)
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Could not restore this date.'); return }
    setNotice('Classes restored.')
    await reloadAll()
  }
  const openOneTime = (row = null) => {
    setMenuOpen(false); setError('')
    const localClock = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kathmandu', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(new Date())
    const [hour, minute] = localClock.split(':').map(Number)
    const nextStart = Math.ceil((hour * 60 + minute + 15) / 15) * 15
    const startMinutes = date === nepalDate() && nextStart + 45 <= 23 * 60 + 59
      ? nextStart : 11 * 60
    const displayTime = (value) => String(Math.floor(value / 60)).padStart(2, '0') +
      ':' + String(value % 60).padStart(2, '0')
    setOneTimeEdit(row ? {
      id: row.shift.id, revision: row.shift.revision, label: row.label,
      start: row.start, end: row.end,
    } : {
      label: 'Extra class',
      start: displayTime(startMinutes),
      end: displayTime(startMinutes + 45),
    })
  }
  const saveOneTime = async (event) => {
    event.preventDefault()
    if (!oneTimeEdit || saving) return
    const start = Date.parse(nepalIso(date, oneTimeEdit.start))
    const end = Date.parse(nepalIso(date, oneTimeEdit.end))
    if (!oneTimeEdit.label?.trim() || !Number.isFinite(start) || !Number.isFinite(end)
      || start <= Date.now() || start >= end) {
      setError('Choose a future time and a name.'); return
    }
    setSaving(true); setError('')
    const values = {
      label: oneTimeEdit.label, local_date: date,
      opens_at: nepalIso(date, oneTimeEdit.start),
      closes_at: nepalIso(date, oneTimeEdit.end),
      timezone_name: 'Asia/Kathmandu',
    }
    const result = oneTimeEdit.id
      ? await updateClassShift(orgId, classroom.id, oneTimeEdit.id, {
        ...values, revision: oneTimeEdit.revision,
      })
      : await createClassShift(orgId, classroom.id, values)
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Could not save extra class.'); return }
    setOneTimeEdit(null)
    setNotice('Class saved for ' + shortDate(date) + '.')
    await onRefreshShifts?.()
  }
  const cancelOneTime = async (row) => {
    if (saving || !futureRow(row)) return
    setMenuOpen(false)
    if (!window.confirm('Cancel ' + row.label + ' on ' + shortDate(date) + '?')) return
    setSaving(true); setError('')
    const result = await cancelClassShift(orgId, classroom.id, row.shift.id, row.shift.revision)
    setSaving(false)
    if (!result.ok) { setError(result.error || 'Could not cancel class.'); return }
    setNotice('Extra class cancelled.')
    await onRefreshShifts?.()
  }

  if (!classroom) return null
  const week = weekStart(date)
  const displayedWeek = shortDate(week) + ' – ' + shortDate(addDays(week, 6), { day: 'numeric', month: 'short', year: 'numeric' })
  return <section id="shift-section-title" className="scroll-mt-24 space-y-4" aria-label="Timetable workspace">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[22px] font-bold tracking-tight text-ink">Timetable</h2>
        <p className="mt-0.5 text-[12px] text-muted">{classroom.name}</p>
      </div>
      <button type="button" className={primary}
        disabled={loading || saving} onClick={() => beginEdit(false)}>
        <Pencil size={15}/> {selectedRule ? 'Edit timetable' : 'Set up timetable'}
      </button>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {classes.length > 1 && <select className={input + ' !w-auto max-w-[240px] font-semibold'}
          aria-label="Choose class" value={classroom.id} onChange={(event) => {
            onSelectClass?.(event.target.value)
            setNotice(''); setError('')
          }}>
          {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>}
        {classRoutines.length > 1 && <select className={input + ' !w-auto max-w-[220px]'}
          aria-label="Choose teaching block" value={selectedRule?.id || ''}
          onChange={(e) => setBlockId(e.target.value)}>
          {classRoutines.map((rule) => <option key={rule.id} value={rule.id}>
            {rule.label}{rule.enabled === false ? ' (paused)' : ''}
          </option>)}
        </select>}
        {selectedRule?.room_name && <span className="text-[12px] text-muted">
          {selectedRule.room_name}
        </span>}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className={outline + ' !min-h-9 !px-2'}
          aria-label="Previous week" onClick={() => onDateChange(addDays(date, -7))}>
          <ChevronLeft size={17}/>
        </button>
        <span className="min-w-[148px] text-center text-[12px] font-semibold text-ink">{displayedWeek}</span>
        <button type="button" className={outline + ' !min-h-9 !px-2'}
          aria-label="Next week" onClick={() => onDateChange(addDays(date, 7))}>
          <ChevronRight size={17}/>
        </button>
        <label className="relative grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-[#DBE3F0] text-muted hover:bg-subtle"
          title="Choose date">
          <CalendarDays size={16}/>
          <input type="date" className="absolute inset-0 cursor-pointer opacity-0" aria-label="Jump to date"
            value={date} onChange={(event) => { if (event.target.value) onDateChange(event.target.value) }}/>
        </label>
      </div>
    </div>

    <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-[#DDE5F0] bg-white"
      aria-label="Timetable dates">
      {dates.map((item, index) => <button type="button" key={item.date}
        aria-pressed={item.date === date}
        onClick={() => { onDateChange(item.date); setMenuOpen(false); setError(''); setNotice('') }}
        className={'focus-ring flex min-w-0 flex-col items-center justify-center gap-0.5 border-r border-[#E9EEF5] px-1 py-3 text-center transition-colors last:border-r-0 ' +
          (item.date === date
            ? 'bg-[#155EEF] text-white' : 'text-[#344866] hover:bg-[#F4F7FC]')}>
        <span className={'text-[11px] font-semibold ' + (item.date === date ? 'text-white' : 'text-muted')}>
          {WEEK_DAYS[index].short}
        </span>
        <span className="text-[13px] font-bold tabular-nums sm:text-[16px]">
          {new Date(item.date + 'T00:00:00Z').getUTCDate()}
        </span>
        <span className={'hidden text-[10px] sm:block ' +
          (item.date === date ? 'text-[#E4EEFF]' : 'text-[#93A0B4]')}>
          {item.rows.some((row) => row.skipped) ? 'Skipped'
            : item.rows.reduce((count, row) => count + (row.status === 'cancelled' ? 0 : row.periodCount), 0) || '–'}
        </span>
      </button>)}
    </div>

    <div className="relative overflow-visible rounded-xl border border-[#DFE7F1] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EBEFF5] px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2">
          <h3 className="text-[16px] font-bold text-ink">
            {shortDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}
          </h3>
          {skipped.length > 0 && <span className="rounded-md bg-[#FFF3F3] px-2 py-1 text-[10px] font-semibold text-[#A04B4B]">Skipped</span>}
        </div>
        <div ref={menuRef} className="relative">
          <button type="button" className={outline + ' !min-h-9 !px-2.5'} aria-expanded={menuOpen}
            aria-label="Day actions" onClick={() => setMenuOpen((value) => !value)}>
            <MoreHorizontal size={17}/>
          </button>
          {menuOpen && <div className="absolute right-0 top-full z-20 mt-1 w-[224px] rounded-xl border border-[#DFE6F1] bg-white p-1.5 shadow-lg">
            {rows.filter((row) => row.kind === 'recurring' && futureRow(row) && row.dateChangesAvailable).map((row) =>
              <button key={'change-' + row.id} className="block w-full rounded-lg px-3 py-2 text-left text-[12px] font-medium hover:bg-subtle"
                onClick={() => beginDateChange(row)}>
                Change {multipleBlocks ? row.label : 'this day'}
              </button>)}
            {rows.filter((row) => row.kind === 'recurring' && futureRow(row)).map((row) =>
              <button key={'skip-' + row.id} className="block w-full rounded-lg px-3 py-2 text-left text-[12px] font-medium hover:bg-subtle"
                onClick={() => skipDay(row)}>
                Skip {multipleBlocks ? row.label : 'day'}
              </button>)}
            {rows.filter((row) => row.kind === 'recurring' && canRestore(row)).map((row) =>
              <button key={'restore-' + row.id} className="block w-full rounded-lg px-3 py-2 text-left text-[12px] font-medium hover:bg-subtle"
                onClick={() => restoreDay(row)}>
                Restore {multipleBlocks ? row.label : 'day'}
              </button>)}
            <button type="button" disabled={date < nepalDate()}
              onClick={() => openOneTime()}
              className="block w-full rounded-lg px-3 py-2 text-left text-[12px] font-medium hover:bg-subtle disabled:opacity-40">
              Add extra class
            </button>
            {classRoutines.length > 0 && <button type="button" onClick={() => beginEdit(true)}
              className="block w-full rounded-lg px-3 py-2 text-left text-[12px] font-medium hover:bg-subtle">
              Add teaching block
            </button>}
          </div>}
        </div>
      </div>

      {loading ? <p role="status" className="px-5 py-8 text-[13px] text-muted">
        <RefreshCw size={15} className="mr-2 inline animate-spin"/> Loading timetable…
      </p> : error && !routines.length ? <div role="alert" className="px-5 py-7 text-[13px] text-danger-strong">
        {error} <button type="button" className="ml-2 font-semibold underline"
          onClick={() => void refreshRoutines()}>Retry</button>
      </div> : sortedLessons.length ? <>
        <div className="px-3 py-2 sm:px-5">
          <div>
            <div className="hidden grid-cols-[155px_minmax(0,1fr)_minmax(0,1fr)_32px] gap-3 border-b border-[#EDF1F6] px-2 py-2 text-[10px] font-bold uppercase tracking-[.08em] text-muted sm:grid">
              <span>Time</span><span>Subject</span><span>Teacher</span><span/>
            </div>
            {sortedLessons.map((lesson, index) => {
              const previous = sortedLessons[index - 1]
              const breakTime = previous && previous.owner.id === lesson.owner.id
                && clockMinutes(lesson.start) > clockMinutes(previous.end)
                && clockMinutes(lesson.start) - clockMinutes(previous.end) <= 60
              return <div key={lesson.owner.id + '-' + lesson.start + '-' + index}>
                {breakTime && <div className="grid grid-cols-[100px_minmax(0,1fr)_24px] gap-2 bg-[#F7F9FC] px-2 py-2 text-[11px] text-muted sm:grid-cols-[155px_minmax(0,1fr)_minmax(0,1fr)_32px] sm:gap-3">
                  <span>{previous.end}–{lesson.start}</span><span className="italic">Break</span><span className="hidden sm:block"/><span/>
                </div>}
                <button type="button" disabled={!futureRow(lesson.owner) || lesson.owner.kind !== 'recurring'}
                  onClick={() => beginLesson(lesson, lesson.owner, lesson.index)}
                  className={'focus-ring grid w-full grid-cols-[100px_minmax(0,1fr)_24px] items-center gap-2 border-b border-[#EFF2F6] px-2 py-3 text-left last:border-b-0 sm:grid-cols-[155px_minmax(0,1fr)_minmax(0,1fr)_32px] sm:gap-3 ' +
                    (futureRow(lesson.owner) && lesson.owner.kind === 'recurring'
                      ? 'hover:bg-[#F6F9FF]' : 'cursor-default')}>
                  <span className="text-[12px] font-semibold tabular-nums text-[#4B5D78]">{lesson.start}–{lesson.end}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-bold text-ink">{lesson.subject}</span>
                    <span className="block truncate text-[11px] text-muted sm:hidden">
                      {lesson.teacher || (lesson.teacherId ? 'Assigned teacher' : 'Teacher unassigned')}
                    </span>
                    {multipleBlocks && <span className="block truncate text-[11px] text-muted">
                      {lesson.owner.room || lesson.owner.label}
                    </span>}
                  </span>
                  <span className="hidden truncate text-[12px] text-[#4D627D] sm:block">
                    {lesson.teacher || (lesson.teacherId ? 'Assigned teacher' : 'Teacher unassigned')}
                  </span>
                  {futureRow(lesson.owner) && lesson.owner.kind === 'recurring' && <Pencil size={14} className="text-[#7896C0]"/>}
                </button>
              </div>
            })}
          </div>
        </div>
      </> : <div className="px-5 py-12 text-center">
        <p className="text-[14px] font-semibold text-ink">{skipped.length ? 'Classes skipped' : 'No lessons scheduled'}</p>
        {!classRoutines.length && <button type="button" className={outline + ' mt-3'}
          onClick={() => beginEdit(false)}>Set up timetable</button>}
      </div>}

      {unfilled.map((row) => <div key={row.id}
        className="mx-5 my-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F7F9FC] p-3">
        <div className="text-[12px]">
          <strong>{row.label}</strong>
          <span className="ml-2 text-muted">{row.start}–{row.end}{row.kind === 'one-time' ? ' · Extra class' : ''}</span>
        </div>
        {row.kind === 'one-time' && futureRow(row) && <div className="flex gap-2">
          <button type="button" className="text-[12px] font-semibold text-[#215DAF]"
            onClick={() => openOneTime(row)}>Edit</button>
          <button type="button" className="text-[12px] font-semibold text-danger-strong"
            onClick={() => cancelOneTime(row)}>Cancel</button>
        </div>}
      </div>)}

      {rows.some((row) => row.status === 'cancelled' && !row.skipped) &&
        <p className="px-5 py-2 text-[11px] text-muted">Cancelled classes remain in the record.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1F6] px-4 py-3 sm:px-5">
        <span className="text-[11px] text-muted">
          {rows.some((row) => row.changed) ? 'Changed for this date' : 'Normal weekly timetable'}
        </span>
        <button type="button" className={outline + ' !min-h-9 !text-[12px]'}
          disabled={date < nepalDate()} onClick={() => openOneTime()}>
          <Plus size={14}/> Add extra class
        </button>
      </div>
    </div>

    {notice && <p role="status" className="flex items-center gap-2 text-[12px] font-medium text-success-strong">
      <Check size={15}/>{notice}</p>}
    {error && routines.length > 0 && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] font-medium text-danger-strong">{error}</p>}

    {draft && <TimetableEditor draft={draft} setDraft={setDraft} classroom={classroom}
      rooms={rooms} teachers={teachers} saving={saving} error={error}
      onClose={() => { setDraft(null); setError('') }} onSave={saveTimetable}
      onOpenRooms={() => { setDraft(null); onOpenRooms?.() }}
      onOpenTeachers={() => { setDraft(null); onManageTeachers?.() }}/>}
    {lessonEdit && <TimetableLessonDrawer key={lessonEdit.rule.id + '-' + date}
      mode={lessonEdit.mode} title={lessonEdit.mode === 'day' ? 'Change this day' : 'Change lesson'}
      weekday={dayLabel} selectedDate={shortDate(date, { day: 'numeric', month: 'long', year: 'numeric' })}
      current={lessonEdit.mode === 'day' ? lessonEdit.row.lessonPeriods.map((p) => ({
        ...p, teacher_id: p.teacherId,
      })) : { ...lessonEdit.lesson, teacher_id: lessonEdit.lesson.teacherId }}
      teachers={teachers} dateEditingAvailable={lessonEdit.row.dateChangesAvailable}
      saving={saving} error={error}
      onSave={saveLesson} onClose={() => { setLessonEdit(null); setError('') }}/>}
    {oneTimeEdit && <div role="presentation" className="fixed inset-0 z-[76] flex items-center justify-center bg-[#0E2041]/45 p-4">
      <form ref={oneTimeDialogRef} role="dialog" aria-modal="true" aria-labelledby="one-time-title"
        onSubmit={saveOneTime} className="w-full max-w-[435px] rounded-xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <h2 id="one-time-title" className="text-[18px] font-bold text-ink">
            {oneTimeEdit.id ? 'Edit extra class' : 'Add extra class'}
          </h2>
          <button ref={oneTimeCloseRef} type="button" className="focus-ring rounded-lg p-2" aria-label="Close"
            onClick={() => { setOneTimeEdit(null); setError('') }}><X size={17}/></button>
        </div>
        <p className="mt-1 text-[12px] text-muted">{shortDate(date, { day: 'numeric', month: 'long' })} only</p>
        <label className="mt-4 block text-[12px] font-semibold text-muted">Class name
          <input required maxLength={80} className={input + ' mt-1'} value={oneTimeEdit.label}
            onChange={(e) => setOneTimeEdit((old) => ({ ...old, label: e.target.value }))}/>
        </label>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="text-[12px] font-semibold text-muted">Starts
            <input required type="time" className={input + ' mt-1'} value={oneTimeEdit.start}
              onChange={(e) => setOneTimeEdit((old) => ({ ...old, start: e.target.value }))}/>
          </label>
          <label className="text-[12px] font-semibold text-muted">Ends
            <input required type="time" className={input + ' mt-1'} value={oneTimeEdit.end}
              onChange={(e) => setOneTimeEdit((old) => ({ ...old, end: e.target.value }))}/>
          </label>
        </div>
        {error && <p role="alert" className="mt-3 text-[12px] text-danger-strong">{error}</p>}
        <p className="mt-3 text-[11px] text-muted">Extra classes open manually from Today.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={outline} onClick={() => setOneTimeEdit(null)}>Cancel</button>
          <button type="submit" className={primary} disabled={saving}>
            {saving ? 'Saving…' : 'Save class'}
          </button>
        </div>
      </form>
    </div>}
  </section>
}
