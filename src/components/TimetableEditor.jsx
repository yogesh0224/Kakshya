import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy, Plus, X } from 'lucide-react'
import {
  WEEK_DAYS, addLessonToDay, copyLessonsBetweenDays, clockMinutes,
} from '../lib/timetableModel'

const primary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#155EEF] px-4 text-[13px] font-semibold text-white hover:bg-[#0F50C6] disabled:opacity-50'
const secondary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#DCE4F0] bg-white px-3 text-[13px] font-semibold text-[#33465F] hover:bg-[#F6F9FD] disabled:opacity-50'
const field = 'focus-ring min-h-10 w-full min-w-0 rounded-lg border border-[#D9E3F0] bg-white px-3 text-[13px] text-ink'

export default function TimetableEditor({
  draft, setDraft, classroom, rooms, teachers, saving, error,
  onClose, onSave, onOpenRooms, onOpenTeachers,
}) {
  const [copyOpen, setCopyOpen] = useState(false)
  const [copyDays, setCopyDays] = useState([])
  const [copyNotice, setCopyNotice] = useState('')
  const [copyError, setCopyError] = useState('')
  const panelRef = useRef(null)
  const closeRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()
    function handleKey(event) {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return }
      if (event.key !== 'Tab') return
      const nodes = panelRef.current?.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, [href]',
      )
      if (!nodes?.length) return
      const first = nodes[0], last = nodes[nodes.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('keydown', handleKey)
      if (previous?.isConnected) previous.focus()
    }
  }, [])

  if (!draft) return null
  const active = WEEK_DAYS.filter((day) => draft.activeDays.includes(day.index))
  const selected = WEEK_DAYS.find((day) => day.index === draft.selectedDay) || active[0]
  const rows = draft.byDay[draft.selectedDay] || []
  const availableRooms = rooms.filter((room) =>
    room.enabled && room.classes?.some((item) => String(item.id) === String(classroom.id)))
  const toggleDay = (day) => {
    if (saving) return
    const included = draft.activeDays.includes(day)
    if (included && draft.activeDays.length === 1) return
    const activeDays = included
      ? draft.activeDays.filter((item) => item !== day)
      : [...draft.activeDays, day]
    setDraft((current) => ({
      ...current, activeDays,
      selectedDay: included && current.selectedDay === day ? activeDays[0] : current.selectedDay,
    }))
    setCopyOpen(false); setCopyNotice('')
  }
  const changeRow = (index, key, value) => setDraft((current) => ({
    ...current, byDay: {
      ...current.byDay,
      [current.selectedDay]: current.byDay[current.selectedDay].map((item, i) =>
        i === index ? { ...item, [key]: value } : item),
    },
  }))
  const removeRow = (index) => setDraft((current) => ({
    ...current, byDay: {
      ...current.byDay,
      [current.selectedDay]: current.byDay[current.selectedDay].filter((_, i) => i !== index),
    },
  }))
  const addRow = () => {
    const next = addLessonToDay(draft.byDay, draft.selectedDay)
    if (!next) { setCopyError('There is no time left in the day.'); return }
    setCopyError('')
    setDraft((current) => ({ ...current, byDay: next }))
  }
  const startCopy = () => {
    setCopyError(''); setCopyNotice('')
    if (!rows.length) { setCopyError('Add a lesson before copying.'); return }
    setCopyDays(active.filter((day) => day.index !== draft.selectedDay).map((day) => day.index))
    setCopyOpen((value) => !value)
  }
  const finishCopy = () => {
    if (!copyDays.length) { setCopyError('Select at least one day.'); return }
    const hasExisting = copyDays.some((day) => draft.byDay[day]?.length)
    if (hasExisting && !window.confirm('Replace the lessons on the selected days?')) return
    setDraft(copyLessonsBetweenDays(draft, draft.selectedDay, copyDays))
    setCopyOpen(false); setCopyError('')
    setCopyNotice('Copied to ' + copyDays.length + (copyDays.length === 1 ? ' day.' : ' days.'))
  }

  return <div className="fixed inset-0 z-[75] flex items-center justify-center bg-[#0E2041]/45 p-0 sm:p-4"
    role="presentation">
    <section ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="timetable-editor-heading"
      className="flex h-full max-h-[95vh] w-full max-w-[870px] flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:rounded-2xl">
      <header className="flex items-center justify-between gap-3 border-b border-[#E9EDF4] px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id="timetable-editor-heading" className="text-[19px] font-bold tracking-tight text-ink">
            {draft.id ? 'Edit timetable' : 'Set up timetable'}
          </h2>
          <p className="text-[12px] text-muted">{classroom.name}</p>
        </div>
        <button ref={closeRef} type="button" onClick={onClose} disabled={saving}
          className="focus-ring rounded-lg p-2 text-muted hover:bg-subtle" aria-label="Close timetable editor">
          <X size={19}/>
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block min-w-0 text-[12px] font-semibold text-[#475569]">Class
            <span className={field + ' mt-1.5 flex items-center bg-[#F8FAFD]'}>{classroom.name}</span>
          </label>
          <label className="block min-w-0 text-[12px] font-semibold text-[#475569]">Room
            <select required className={field + ' mt-1.5'} value={draft.room_id}
              onChange={(event) => setDraft((current) => ({
                ...current, room_id: event.target.value,
              }))}>
              <option value="">Choose a room</option>
              {availableRooms.map((room) => <option key={room.id} value={room.id}>
                {room.name}
              </option>)}
            </select>
            {!availableRooms.length && <button type="button" className="mt-2 text-[11px] text-brand underline"
              onClick={onOpenRooms}>Set up a room</button>}
          </label>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <h3 className="text-[13px] font-bold text-ink">Teaching days</h3>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Teaching days">
            {WEEK_DAYS.map((day) => <button key={day.index} type="button"
              aria-pressed={draft.activeDays.includes(day.index)} disabled={saving}
              className={'focus-ring min-h-9 min-w-[58px] rounded-lg border px-3 text-[12px] font-semibold transition-colors ' +
                (draft.activeDays.includes(day.index)
                  ? 'border-[#B6D0F6] bg-[#EAF2FF] text-[#1758AE]'
                  : 'border-line bg-white text-muted hover:bg-subtle')}
              onClick={() => toggleDay(day.index)}>{day.short}</button>)}
          </div>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-[14px] font-bold text-ink">Lessons</h3>
            <button type="button" className={secondary + ' !min-h-9 !text-[12px]'} onClick={startCopy}>
              <Copy size={14}/> Copy to other days
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Edit weekday">
            {active.map((day) => <button key={day.index} type="button" role="tab"
              aria-selected={draft.selectedDay === day.index}
              className={'focus-ring min-h-9 rounded-lg px-3 text-[12px] font-semibold ' +
                (draft.selectedDay === day.index
                  ? 'bg-[#155EEF] text-white' : 'text-muted hover:bg-[#F4F7FC]')}
              onClick={() => { setDraft((current) => ({ ...current, selectedDay: day.index })); setCopyOpen(false) }}>
              {day.short}
            </button>)}
          </div>
          {copyOpen && <section className="mt-3 rounded-lg border border-[#CDE0F8] bg-[#F7FAFF] p-3"
            aria-label="Copy lessons to days">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px] font-semibold text-ink">Copy {selected?.name} to</p>
              <button type="button" onClick={() => setCopyOpen(false)} aria-label="Cancel copying">
                <X size={15}/>
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {active.filter((day) => day.index !== draft.selectedDay).map((day) =>
                <label key={day.index} className="flex cursor-pointer items-center gap-1.5 rounded-md border border-line bg-white px-2.5 py-2 text-[12px]">
                  <input type="checkbox" checked={copyDays.includes(day.index)}
                    onChange={(event) => setCopyDays((old) => event.target.checked
                      ? [...old, day.index] : old.filter((item) => item !== day.index))}/>
                  {day.short}
                </label>)}
            </div>
            <button type="button" className={primary + ' mt-3 !min-h-9'} onClick={finishCopy}>
              <Check size={14}/> Copy lessons
            </button>
          </section>}
          {copyNotice && <p role="status" className="mt-2 text-[12px] font-medium text-[#23764E]">{copyNotice}</p>}
          {copyError && <p role="alert" className="mt-2 text-[12px] text-danger-strong">{copyError}</p>}
          <div className="mt-3">
            <div className="hidden grid-cols-[105px_105px_minmax(0,1.1fr)_minmax(0,1fr)_32px] gap-2 px-1 pb-1 text-[11px] font-semibold text-muted sm:grid">
              <span>From</span><span>To</span><span>Subject</span><span>Teacher</span><span/>
            </div>
            <div className="divide-y divide-[#EFF2F7]">
              {rows.map((item, index) => <div key={index}
                className="grid grid-cols-2 gap-2 py-2.5 sm:grid-cols-[105px_105px_minmax(0,1.1fr)_minmax(0,1fr)_32px] sm:items-center">
                <label className="min-w-0 text-[11px] font-medium text-muted">
                  <span className="sm:sr-only">From</span>
                  <input required type="time" className={field + ' mt-1 !px-2 sm:mt-0'}
                    aria-label={'Lesson ' + (index + 1) + ' starts'}
                    value={item.start_time} onChange={(event) => changeRow(index, 'start_time', event.target.value)}/>
                </label>
                <label className="min-w-0 text-[11px] font-medium text-muted">
                  <span className="sm:sr-only">To</span>
                  <input required type="time" className={field + ' mt-1 !px-2 sm:mt-0'}
                    aria-label={'Lesson ' + (index + 1) + ' ends'}
                    value={item.end_time} onChange={(event) => changeRow(index, 'end_time', event.target.value)}/>
                </label>
                <label className="min-w-0 text-[11px] font-medium text-muted">
                  <span className="sm:sr-only">Subject</span>
                  <input required className={field + ' mt-1 sm:mt-0'} maxLength={180} placeholder="Subject"
                    aria-label={'Lesson ' + (index + 1) + ' subject'} value={item.subject}
                    onChange={(event) => changeRow(index, 'subject', event.target.value)}/>
                </label>
                <label className="min-w-0 text-[11px] font-medium text-muted">
                  <span className="sm:sr-only">Teacher</span>
                  <select required className={field + ' mt-1 !px-2 sm:mt-0'}
                    aria-label={'Lesson ' + (index + 1) + ' teacher'}
                    value={item.teacher_id} onChange={(event) => changeRow(index, 'teacher_id', event.target.value)}>
                    <option value="">Choose teacher</option>
                    {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>
                      {teacher.name || teacher.display_name || teacher.username}
                    </option>)}
                  </select>
                </label>
                <button type="button" aria-label={'Remove lesson ' + (index + 1)}
                  className="focus-ring justify-self-end rounded-md p-2 text-muted hover:bg-[#FFF1F1] hover:text-danger-strong"
                  onClick={() => removeRow(index)}><X size={15}/></button>
              </div>)}
            </div>
            {!rows.length && <p className="py-3 text-[12px] text-muted">No lessons for {selected?.name}.</p>}
          </div>
          <button type="button" className={secondary + ' mt-2 !min-h-9'} onClick={addRow}>
            <Plus size={14}/> Add lesson
          </button>
          {!teachers.length && <p className="mt-2 text-[12px] text-muted">
            No eligible teachers. <button type="button" onClick={onOpenTeachers}
              className="font-semibold text-brand underline">Manage teachers</button>
          </p>}
        </div>

        <details className="mt-5 border-t border-line pt-4">
          <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-muted">
            More settings <ChevronDown size={14} className="ml-1 inline"/>
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-[12px] font-semibold text-muted">Block name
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
        {error && <p role="alert" className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-[12px] text-danger-strong">
          {error}
        </p>}
      </div>

      <footer className="flex items-center justify-end gap-2 border-t border-[#E9EDF4] bg-white px-5 py-3 sm:px-6">
        <button type="button" className={secondary} disabled={saving} onClick={onClose}>Cancel</button>
        <button type="button" className={primary} disabled={saving} onClick={onSave}>
          {saving ? 'Saving…' : 'Save timetable'} <Check size={15}/>
        </button>
      </footer>
    </section>
  </div>
}
