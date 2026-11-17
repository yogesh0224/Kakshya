import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy, Plus, X } from 'lucide-react'
import {
  WEEK_DAYS, SCHOOL_DAYS, addLessonToDay, copyLessonsBetweenDays, validateTimetable,
} from '../lib/timetableModel'

const action = 'focus-ring inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[#DAE3EF] bg-white px-3 text-[12px] font-semibold text-[#40516C] transition-colors hover:bg-[#F5F8FD] disabled:cursor-not-allowed disabled:opacity-45'
const primary = 'focus-ring inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#155EEF] px-4 text-[12px] font-semibold text-white transition-colors hover:bg-[#0E4CC4] disabled:cursor-not-allowed disabled:opacity-45'
const field = 'focus-ring min-h-9 w-full min-w-0 rounded-lg border border-[#DDE5F1] bg-white px-2.5 text-[12px] text-ink transition-colors focus:border-[#81ABF5]'

export default function TimetableEditor({
  draft, setDraft, classroom, rooms, teachers, saving, error,
  onClose, onSave, onOpenRooms, onOpenTeachers,
}) {
  const [copyOpen, setCopyOpen] = useState(false)
  const [copyDays, setCopyDays] = useState([])
  const [copyNotice, setCopyNotice] = useState('')
  const [localError, setLocalError] = useState('')
  const panelRef = useRef(null)
  const closeRef = useRef(null)
  const onCloseRef = useRef(onClose)
  const savingRef = useRef(saving)
  onCloseRef.current = onClose
  savingRef.current = saving
  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        if (!savingRef.current) {
          event.preventDefault()
          onCloseRef.current()
        }
        return
      }
      if (event.key !== 'Tab') return
      const nodes = [...(panelRef.current?.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary',
      ) || [])].filter((element) => element.getClientRects().length)
      if (!nodes.length) return
      if (event.shiftKey && document.activeElement === nodes[0]) {
        event.preventDefault()
        nodes[nodes.length - 1].focus()
      } else if (!event.shiftKey && document.activeElement === nodes[nodes.length - 1]) {
        event.preventDefault()
        nodes[0].focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previous?.isConnected) previous.focus()
    }
  }, [])

  if (!draft) return null
  const selected = WEEK_DAYS.find((day) => day.index === draft.selectedDay) || WEEK_DAYS[0]
  const scheduled = draft.activeDays.includes(selected.index)
  const rows = draft.byDay[selected.index] || []
  const activeCount = draft.activeDays.length
  const totalLessons = draft.activeDays.reduce((sum, day) => sum + (draft.byDay[day]?.length || 0), 0)
  const availableRooms = rooms.filter((room) =>
    room.enabled && room.classes?.some((item) => String(item.id) === String(classroom.id)))

  const selectDay = (day) => {
    setDraft((current) => ({ ...current, selectedDay: day }))
    setCopyOpen(false)
    setCopyNotice('')
    setLocalError('')
  }
  const toggleSelectedDay = (enabled) => {
    if (saving) return
    setLocalError('')
    if (!enabled && activeCount === 1) {
      setLocalError('Keep at least one teaching day.')
      return
    }
    if (!enabled && rows.length && !window.confirm('Remove ' + selected.name + ' from the timetable?')) return
    setDraft((current) => ({
      ...current,
      activeDays: enabled
        ? [...new Set([...current.activeDays, selected.index])]
        : current.activeDays.filter((day) => day !== selected.index),
      byDay: enabled && !(current.byDay[selected.index]?.length)
        ? addLessonToDay(current.byDay, selected.index) || current.byDay
        : current.byDay,
    }))
    setCopyOpen(false)
  }
  const changeRow = (index, key, value) => {
    setDraft((current) => ({
      ...current, byDay: {
        ...current.byDay,
        [current.selectedDay]: current.byDay[current.selectedDay].map((item, i) =>
          i === index ? { ...item, [key]: value } : item),
      },
    }))
    setLocalError('')
    setCopyNotice('')
  }
  const removeRow = (index) => {
    setDraft((current) => ({
      ...current, byDay: {
        ...current.byDay,
        [current.selectedDay]: current.byDay[current.selectedDay].filter((_, i) => i !== index),
      },
    }))
    setCopyNotice('')
  }
  const addRow = () => {
    const next = addLessonToDay(draft.byDay, selected.index)
    if (!next) { setLocalError('No time left in this day.'); return }
    setDraft((current) => ({ ...current, byDay: next }))
    setLocalError('')
    setCopyNotice('')
  }
  const startCopy = () => {
    setLocalError('')
    setCopyNotice('')
    const issue = validateTimetable({ ...draft, activeDays: [selected.index] })
    if (issue) { setLocalError(issue.error); return }
    setCopyDays(SCHOOL_DAYS.filter((day) => day !== selected.index))
    setCopyOpen(true)
  }
  const finishCopy = () => {
    if (!copyDays.length) { setLocalError('Choose at least one day.'); return }
    const replacing = copyDays.some((day) =>
      draft.activeDays.includes(day) && draft.byDay[day]?.length)
    if (replacing && !window.confirm('Replace the lessons on the selected days?')) return
    setDraft(copyLessonsBetweenDays(draft, selected.index, copyDays))
    setCopyOpen(false)
    setLocalError('')
    setCopyNotice('Applied to ' + copyDays.length + (copyDays.length === 1 ? ' day' : ' days'))
  }
  const submit = (event) => {
    event.preventDefault()
    setLocalError('')
    onSave()
  }
  return <div className="fixed inset-0 z-[75] flex items-center justify-center bg-[#12233F]/45 p-0 sm:p-4" role="presentation">
    <section ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="timetable-editor-heading"
      className="flex h-full w-full max-w-[790px] flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[min(92vh,840px)] sm:rounded-2xl">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#E9EEF5] px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id="timetable-editor-heading" className="text-[18px] font-bold tracking-tight text-ink">
            {draft.id ? 'Edit timetable' : 'New timetable'}
          </h2>
          <p className="mt-0.5 text-[12px] text-muted">{classroom.name} <span aria-hidden="true">·</span> Repeats weekly</p>
        </div>
        <button ref={closeRef} type="button" disabled={saving} onClick={onClose}
          aria-label="Close timetable editor" className="focus-ring rounded-lg p-2 text-[#6C7D95] hover:bg-subtle">
          <X size={18}/>
        </button>
      </header>

      <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <p className="text-[12px] font-semibold text-[#465670]">Teaching room</p>
            <div className="w-full sm:w-[235px]">
              <select required aria-label="Teaching room" className={field} value={draft.room_id}
                onChange={(event) => setDraft((current) => ({
                  ...current, room_id: event.target.value,
                }))}>
                <option value="">Choose room</option>
                {availableRooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
              </select>
              {!availableRooms.length && <button type="button" className="mt-1 text-[11px] font-semibold text-brand underline"
                onClick={onOpenRooms}>Set up room</button>}
            </div>
          </div>

          <div className="border-t border-[#EDF1F6] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13px] font-bold text-ink">Week</h3>
              <span className="text-[11px] text-muted">{activeCount} {activeCount === 1 ? 'day' : 'days'} scheduled</span>
            </div>
            <div className="mt-2 grid grid-cols-7 gap-1.5" role="tablist" aria-label="Weekdays">
              {WEEK_DAYS.map((day) => {
                const isSelected = day.index === selected.index
                const isActive = draft.activeDays.includes(day.index)
                const dayRows = draft.byDay[day.index] || []
                const complete = isActive && dayRows.length && dayRows.every((item) =>
                  item.subject?.trim() && item.teacher_id && item.start_time < item.end_time)
                return <button type="button" role="tab" aria-selected={isSelected}
                  aria-controls="timetable-day-panel" key={day.index} onClick={() => selectDay(day.index)}
                  className={'focus-ring flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2.5 text-center transition-colors ' +
                    (isSelected ? 'border-[#155EEF] bg-[#155EEF] text-white shadow-sm'
                      : isActive ? 'border-[#D3E2F7] bg-[#F4F8FF] text-[#2C507D] hover:bg-[#EAF2FF]'
                        : 'border-[#E8EDF4] bg-white text-[#8290A5] hover:bg-[#F8FAFD]')}>
                  <span className="text-[12px] font-bold">{day.short}</span>
                  <span className={'text-[10px] font-medium ' + (isSelected ? 'text-white/85' : isActive ? 'text-[#6686AF]' : 'text-[#9AA6B6]')}>
                    {!isActive ? 'Off' : !complete ? 'Draft' : dayRows.length + (dayRows.length === 1 ? ' lesson' : ' lessons')}
                  </span>
                </button>
              })}
            </div>
          </div>

          <section id="timetable-day-panel" role="tabpanel" aria-label={selected.name + ' lessons'}
            className="mt-4 border-t border-[#EDF1F6] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-[14px] font-bold text-ink">{selected.name}</h3>
              <label className="flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[#40516C]">
                <input type="checkbox" checked={scheduled} disabled={saving}
                  onChange={(event) => toggleSelectedDay(event.target.checked)}
                  className="h-4 w-4 accent-[#155EEF]"/>
                Classes on this day
              </label>
            </div>

            {!scheduled ? <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-[#DDE6F1] bg-[#FAFBFE] px-4 py-5">
              <p className="text-[12px] text-muted">No classes on {selected.name}.</p>
              <button type="button" className={action} onClick={() => toggleSelectedDay(true)}>
                <Plus size={14}/> Add this day
              </button>
            </div> : <>
              <div className="mt-3">
                <div className="hidden grid-cols-[20px_100px_100px_minmax(0,1.1fr)_minmax(0,1fr)_30px] gap-2 border-b border-[#EDF1F6] px-1 pb-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted md:grid">
                  <span/><span>From</span><span>To</span><span>Subject</span><span>Teacher</span><span/>
                </div>
                <div className="divide-y divide-[#EDF1F6]">
                  {rows.map((item, index) => <div key={index}
                    className="grid grid-cols-2 items-end gap-2 py-2.5 md:grid-cols-[20px_100px_100px_minmax(0,1.1fr)_minmax(0,1fr)_30px] md:items-center">
                    <span className="hidden text-[11px] font-semibold tabular-nums text-[#9AA6B6] md:block">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <label className="min-w-0 text-[11px] font-medium text-muted">
                      <span className="md:sr-only">From</span>
                      <input required type="time" value={item.start_time}
                        className={field + ' mt-1 !px-1.5 md:mt-0'}
                        aria-label={'Lesson ' + (index + 1) + ' starts'}
                        onChange={(event) => changeRow(index, 'start_time', event.target.value)}/>
                    </label>
                    <label className="min-w-0 text-[11px] font-medium text-muted">
                      <span className="md:sr-only">To</span>
                      <input required type="time" value={item.end_time}
                        className={field + ' mt-1 !px-1.5 md:mt-0'}
                        aria-label={'Lesson ' + (index + 1) + ' ends'}
                        onChange={(event) => changeRow(index, 'end_time', event.target.value)}/>
                    </label>
                    <label className="min-w-0 text-[11px] font-medium text-muted">
                      <span className="md:sr-only">Subject</span>
                      <input required maxLength={180} placeholder="Subject" value={item.subject}
                        className={field + ' mt-1 md:mt-0'}
                        aria-label={'Lesson ' + (index + 1) + ' subject'}
                        onChange={(event) => changeRow(index, 'subject', event.target.value)}/>
                    </label>
                    <label className="min-w-0 text-[11px] font-medium text-muted">
                      <span className="md:sr-only">Teacher</span>
                      <select required value={item.teacher_id} className={field + ' mt-1 md:mt-0'}
                        aria-label={'Lesson ' + (index + 1) + ' teacher'}
                        onChange={(event) => changeRow(index, 'teacher_id', event.target.value)}>
                        <option value="">Select teacher</option>
                        {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>
                          {teacher.name || teacher.display_name || teacher.username}
                        </option>)}
                      </select>
                    </label>
                    <button type="button" aria-label={'Remove lesson ' + (index + 1)} title="Remove lesson"
                      className="focus-ring col-span-2 justify-self-end rounded-md p-2 text-[#91A0B6] hover:bg-[#FFF2F2] hover:text-danger-strong md:col-span-1"
                      onClick={() => removeRow(index)}><X size={15}/></button>
                  </div>)}
                </div>
              </div>
              {!rows.length && <p className="rounded-lg bg-[#FAFBFD] px-3 py-4 text-[12px] text-muted">
                No lessons yet.
              </p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" className={action} onClick={addRow} disabled={saving}>
                  <Plus size={14}/> Add lesson
                </button>
                <button type="button" className={action} onClick={startCopy} disabled={saving}>
                  <Copy size={14}/> Copy to other days
                </button>
                {copyNotice && <span role="status" className="text-[11px] font-medium text-success-strong">
                  <Check size={13} className="mr-1 inline"/>{copyNotice}
                </span>}
              </div>
            </>}
          </section>

          {copyOpen && <section aria-label="Copy lessons to days"
            className="mt-3 rounded-lg border border-[#CCDDF5] bg-[#F7FAFF] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] font-semibold text-ink">Copy {selected.name} to</p>
              <button type="button" aria-label="Cancel copying" className="focus-ring rounded-md p-1.5 text-muted hover:bg-white"
                onClick={() => setCopyOpen(false)}><X size={15}/></button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {WEEK_DAYS.filter((day) => day.index !== selected.index).map((day) =>
                <label key={day.index}
                  className={'flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold ' +
                    (copyDays.includes(day.index)
                      ? 'border-[#B4CEF2] bg-white text-[#1556A8]'
                      : 'border-[#E0E7F2] bg-transparent text-muted')}>
                  <input type="checkbox" className="accent-[#155EEF]" checked={copyDays.includes(day.index)}
                    onChange={(event) => setCopyDays((old) => event.target.checked
                      ? [...old, day.index] : old.filter((item) => item !== day.index))}/>
                  {day.short}
                </label>)}
            </div>
            <div className="mt-3 flex justify-end">
              <button type="button" className={primary} onClick={finishCopy} disabled={saving || !copyDays.length}>
                Apply to {copyDays.length} {copyDays.length === 1 ? 'day' : 'days'} <Check size={14}/>
              </button>
            </div>
          </section>}

          {(localError || error) && <p role="alert"
            className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-[12px] font-medium text-danger-strong">
            {localError || error}
          </p>}

          {!teachers.length && <p className="mt-3 text-[12px] text-muted">
            No teachers assigned. <button type="button" onClick={onOpenTeachers}
              className="font-semibold text-brand underline">Manage teachers</button>
          </p>}

          <details className="group mt-5 border-t border-[#EDF1F6] pt-3">
            <summary className="focus-ring flex cursor-pointer list-none items-center gap-1.5 py-1 text-[12px] font-semibold text-[#526782] [&::-webkit-details-marker]:hidden">
              More settings <ChevronDown size={14} className="transition-transform group-open:rotate-180"/>
            </summary>
            <div className="mt-3 grid gap-3 pb-3 sm:grid-cols-2">
              <label className="text-[12px] font-semibold text-muted">Timetable name
                <input required maxLength={80} className={field + ' mt-1'} value={draft.label}
                  onChange={(e) => setDraft((current) => ({ ...current, label: e.target.value }))}/>
              </label>
              <label className="text-[12px] font-semibold text-muted">Starts on
                <input required type="date" className={field + ' mt-1'} value={draft.effective_from}
                  onChange={(e) => setDraft((current) => ({ ...current, effective_from: e.target.value }))}/>
              </label>
              <label className="text-[12px] font-semibold text-muted">Ends on (optional)
                <input type="date" min={draft.effective_from} className={field + ' mt-1'}
                  value={draft.effective_until} onChange={(e) => setDraft((current) => ({
                    ...current, effective_until: e.target.value,
                  }))}/>
              </label>
              <div className="flex flex-col justify-center gap-2 text-[12px] font-medium text-ink">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={draft.auto_prepare}
                    onChange={(e) => setDraft((current) => ({ ...current, auto_prepare: e.target.checked }))}/>
                  Prepare board QR automatically
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={draft.enabled}
                    onChange={(e) => setDraft((current) => ({ ...current, enabled: e.target.checked }))}/>
                  Timetable active
                </label>
              </div>
            </div>
          </details>
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E9EEF5] bg-white px-5 py-3 sm:px-6">
          <span className="text-[11px] text-muted">
            {activeCount} {activeCount === 1 ? 'day' : 'days'} <span aria-hidden="true">·</span> {totalLessons} {totalLessons === 1 ? 'lesson' : 'lessons'}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" className={action} disabled={saving} onClick={onClose}>Cancel</button>
            <button type="submit" className={primary} disabled={saving}>
              {saving ? 'Saving…' : 'Save timetable'} <Check size={14}/>
            </button>
          </div>
        </footer>
      </form>
    </section>
  </div>
}
