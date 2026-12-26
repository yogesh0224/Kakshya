import FeedbackToast from './FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import TimetableTeacherField from './TimetableTeacherField'
import { useState } from 'react'
import {
  ArrowLeft, Check, ChevronDown, Copy, Ellipsis, Plus, Trash2, X,
} from 'lucide-react'
import {
  repeatRoutine, WEEK_DAYS, SCHOOL_DAYS, addLessonToDay, clockMinutes, clockString,
  copyLessonsBetweenDays, validateTimetable, copyWouldReplaceLessons, lessonEntryDefaults, addDays,
} from '../lib/timetableModel'

const primary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#155EEF] px-4 text-[13px] font-semibold text-white hover:bg-[#0E4CC4] disabled:opacity-50'
const outline = 'focus-ring inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[#D9E3F0] bg-white px-3 text-[12px] font-semibold text-[#435570] hover:bg-[#F5F8FD] disabled:opacity-50'
const field = 'focus-ring min-h-10 w-full min-w-0 rounded-lg border border-[#D9E3F0] bg-white px-2.5 text-[13px] text-ink focus:border-[#8AADF2]'
const nepalToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kathmandu' })
const duration = (from, to) => {
  const start = clockMinutes(from), end = clockMinutes(to)
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? end - start : 40
}

export default function TimetableEditor({
  draft, setDraft: updateDraft, classroom, rooms, teacherPicker, saving, error, canSave = true,
  onClose, onSave, onOpenRooms,
}) {
  const [copyOpen, setCopyOpen] = useState(false)
  const [copyDays, setCopyDays] = useState([])
  const [copyNotice, setCopyNotice] = useState('')
  const [localError, setLocalError] = useState('')
  const [rowMenu, setRowMenu] = useState(-1)
  const [lessonLength, setLessonLength] = useState('auto')
  const [breakLength, setBreakLength] = useState('0')
  if (!draft) return null

  const together = draft.repeatTogether && !draft.id
  const setDraft = change => updateDraft(previous => previous ? repeatRoutine(change(previous)) : previous)
  const setDays = days => {
    updateDraft(previous => repeatRoutine(previous, days))
    setLocalError(''); setRowMenu(-1)
  }
  const day = WEEK_DAYS.find((d) => d.index === draft.selectedDay) || WEEK_DAYS[0]
  const active = draft.activeDays.includes(day.index)
  const rows = draft.byDay[day.index] || []
  const options = rooms.filter((room) => room.enabled && room.classes?.some(
    (item) => String(item.id) === String(classroom.id)))
  const total = draft.activeDays.reduce((n, d) => n + (draft.byDay[d]?.length || 0), 0)
  const switchDay = (index) => {
    setDraft((previous) => ({ ...previous, selectedDay: index }))
    setRowMenu(-1); setCopyOpen(false); setLocalError(''); setCopyNotice('')
  }
  const toggleDay = async () => {
    if (saving) return
    if (active && draft.activeDays.length === 1) {
      setLocalError('Keep at least one teaching day.')
      return
    }
    if (active && rows.length && !await confirmAction('Remove ' + day.name + ' from this timetable?')) return
    setDraft((previous) => ({
      ...previous,
      activeDays: active
        ? previous.activeDays.filter((d) => d !== day.index)
        : [...previous.activeDays, day.index],
      byDay: !active && !rows.length
        ? addLessonToDay(previous.byDay, day.index) || previous.byDay
        : previous.byDay,
    }))
    setLocalError('')
  }
  const edit = (index, key, value) => {
    setDraft((previous) => ({
      ...previous,
      byDay: {
        ...previous.byDay,
        [day.index]: (previous.byDay[day.index] || []).map((r, i) =>
          i === index ? { ...r, [key]: value } : r),
      },
    }))
    setLocalError(''); setCopyNotice('')
  }
  const editAll = (action) => {
    setDraft((previous) => ({
      ...previous,
      byDay: { ...previous.byDay, [day.index]: action(previous.byDay[day.index] || []) },
    }))
    setRowMenu(-1); setLocalError(''); setCopyNotice('')
  }
  const append = (template) => {
    if (saving) return
    const map = addLessonToDay(draft.byDay, day.index,
      lessonLength === 'auto' ? lessonEntryDefaults(rows) : Number(lessonLength), Number(breakLength))
    if (!map) { setLocalError('There is no time left for another lesson.'); return }
    setDraft((previous) => ({
      ...previous,
      byDay: {
        ...map,
        [day.index]: [
          ...map[day.index].slice(0, -1),
          { ...map[day.index].at(-1), subject: template?.subject || '',
            teacher_id: template?.teacher_id || '' },
        ],
      },
    }))
    setRowMenu(-1); setLocalError(''); setCopyNotice('')
  }
  const insertBelow = (index) => {
    editAll((items) => {
      const current = items[index]
      const end = clockMinutes(current.end_time)
      const length = duration(current.start_time, current.end_time)
      return [
        ...items.slice(0, index + 1),
        { start_time: current.end_time,
          end_time: Number.isFinite(end) ? clockString(Math.min(end + length, 1439)) : '',
          subject: '', teacher_id: '' },
        ...items.slice(index + 1),
      ]
    })
  }
  const openCopy = () => {
    const problem = validateTimetable({ ...draft, activeDays: [day.index] })
    if (problem) { setLocalError(problem.error); return }
    setCopyDays([])
    setCopyOpen(true); setCopyNotice(''); setLocalError('')
  }
  const applyCopy = async () => {
    if (!copyDays.length) { setLocalError('Choose a destination day.'); return }
    const hasLessons = copyWouldReplaceLessons(draft, day.index, copyDays)
    if (hasLessons && !await confirmAction('Replace existing lessons on the selected days?')) return
    setDraft((previous) => copyLessonsBetweenDays(previous, day.index, copyDays))
    setCopyOpen(false); setLocalError('')
    setCopyNotice('Copied to ' + copyDays.length + (copyDays.length === 1 ? ' day' : ' days') + '.')
  }
  return <section aria-label="Weekly timetable editor" className="w-full space-y-4 pb-5">
    <header className="relative z-20 flex flex-wrap items-start justify-between gap-3 border-b border-[#E5EBF3] bg-[#F8FAFD] pb-3 lg:sticky lg:top-[60px] lg:rounded-xl lg:border lg:px-4 lg:py-2 lg:shadow-[0_4px_16px_rgba(16,24,40,0.07)]">
      <div className="space-y-1">
        <button type="button" onClick={onClose} disabled={saving} className="focus-ring mb-1 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#527093] hover:text-brand">
          <ArrowLeft size={15}/> Timetable
        </button>
        <h2 className="text-[21px] font-bold tracking-tight text-ink lg:text-[19px]">
          {draft.id ? 'Edit weekly timetable' : 'Set up weekly timetable'}
        </h2>
        <p className="text-[12px] text-muted">{together ? classroom.name : <>{classroom.name} · {day.name} · Repeats every week</>}</p>
        {draft.id && <p className="text-[12px] text-muted">Earlier dates and recorded lessons stay unchanged.</p>}
        {draft.id && <label className="block text-[12px] font-semibold text-[#52637D]">Apply changes from
          <input aria-label="Apply changes from" className={field + ' mt-1'} type="date" min={addDays(nepalToday(), 1)}
            disabled={saving} value={draft.effective_from} onChange={(e) => setDraft((p) => ({ ...p, effective_from: e.target.value }))}/>
        </label>}
      </div>
      <label className="block w-full text-[12px] font-semibold text-[#52637D] sm:w-[230px]">
        Teaching room
        <select required disabled={saving} aria-label="Teaching room" className={field + ' mt-1.5'} value={draft.room_id}
          onChange={(event) => setDraft((prev) => ({ ...prev, room_id: event.target.value }))}>
          <option value="">Choose room</option>
          {draft.room_id && !options.some((room) => String(room.id) === String(draft.room_id)) && <option value={draft.room_id} disabled>Previously selected room (unavailable)</option>}
          {options.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
        </select>
        {!options.length && <button type="button" onClick={onOpenRooms} className="mt-1 text-[11px] font-semibold text-brand underline">Set up room</button>}
      </label>
    </header>

    <fieldset disabled={saving} className="min-w-0 border-0 p-0">
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <nav aria-label="Edit timetable weekday" className="min-w-0">
        {together ? <section className="space-y-2 rounded-xl border border-line bg-white p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">Repeat every week</h3>
            <button type="button" onClick={() => setDays(SCHOOL_DAYS)}
              className="focus-ring min-h-9 rounded-lg px-2 text-[13px] font-semibold text-brand hover:bg-brand-soft">Select Sun–Fri</button>
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {WEEK_DAYS.map(item => {
              const checked = draft.activeDays.includes(item.index)
              return <button key={item.index} type="button" aria-label={item.name} aria-pressed={checked}
                onClick={() => setDays(checked ? draft.activeDays.filter(d => d !== item.index) : [...draft.activeDays, item.index])}
                className={'focus-ring flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-lg border text-[11px] font-semibold sm:text-sm ' +
                  (checked ? 'border-brand bg-brand text-white' : 'border-line text-muted hover:bg-subtle')}>
                {checked && <Check aria-hidden="true" size={14} className="hidden sm:block"/>}
                {item.short}
              </button>
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 text-[13px]">
            <p role="status" className={draft.activeDays.length ? 'text-muted' : 'text-danger-strong'}>
              {draft.activeDays.length ? 'The lessons below repeat on each selected day.' : 'Select at least one day.'}
            </p>
            <button type="button" disabled={!draft.activeDays.length}
              className="focus-ring min-h-10 rounded font-semibold text-brand disabled:opacity-50"
              onClick={() => { setDraft(p => ({ ...p, repeatTogether: false })); setRowMenu(-1) }}>
              Customize individual days
            </button>
          </div>
        </section> : <div className="grid grid-cols-7 gap-0.5 rounded-xl border border-line bg-white p-1 sm:gap-1">
          {WEEK_DAYS.map((item) => {
            const on = draft.activeDays.includes(item.index)
            const count = draft.byDay[item.index]?.length || 0
            return <button key={item.index} type="button" aria-current={day.index === item.index ? 'true' : undefined}
              onClick={() => switchDay(item.index)}
              aria-label={item.name + ' · ' + (!on ? 'Off' : count ? count + (count === 1 ? ' lesson' : ' lessons') : 'Draft')}
              className={'focus-ring flex min-w-0 flex-col items-center rounded-lg py-2 transition-colors ' +
                (day.index === item.index ? 'bg-brand text-white' : 'text-ink hover:bg-subtle')}>
              <span className="text-xs font-semibold sm:text-[13px]">
                <span className="hidden lg:inline">{item.name}</span><span className="lg:hidden">{item.short}</span>
              </span>
              <span className={'mt-1 text-[11px] ' + (day.index === item.index ? 'text-white' : 'text-muted')}>
                {!on ? 'Off' : count ? <>{count}<span className="hidden sm:inline">{count === 1 ? ' lesson' : ' lessons'}</span></> : 'Draft'}
              </span>
            </button>
          })}
        </div>}
      </nav>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-[18px] font-bold tracking-tight text-ink">{together ? 'Lessons' : day.name}</h3>

          </div>
          {!together && <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-[#F7F9FD] px-3 py-2 text-[12px] font-semibold text-[#50617B]">
            <input type="checkbox" disabled={saving} checked={active} onChange={toggleDay} className="h-4 w-4 accent-[#155EEF]"/>
            Classes on this day
          </label>}
        </div>

        {!active && !together ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#DBE4F0] bg-[#FAFBFE] px-4 py-8">
          <span className="text-[13px] text-muted">No classes on {day.name}.</span>
          <button type="button" className={outline} onClick={toggleDay}><Plus size={15}/> Add classes</button>
        </div> : <>
          <div className="space-y-3">
            <div className="space-y-2">
              {rows.map((row, i) => {
                const minutes = clockMinutes(row.end_time) - clockMinutes(row.start_time)
                const reversed = minutes <= 0
                return <div key={i} className="timetable-lesson-card rounded-xl border border-[#E4EBF4] bg-white p-3">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="text-[12px] font-bold text-[#527093]">
                    Lesson {String(i + 1).padStart(2, '0')}
                    {minutes > 0 && <span className="ml-2 font-medium text-muted">{minutes} min</span>}
                  </span>
                  <button type="button" aria-label={'Lesson ' + (i + 1) + ' actions'}
                    aria-expanded={rowMenu === i}
                    onClick={() => setRowMenu(rowMenu === i ? -1 : i)}
                    className="focus-ring rounded-lg p-2 text-[#7286A0] hover:bg-[#F2F6FC]">
                    <Ellipsis size={18}/>
                  </button>
                </div>
                <div className="timetable-lesson-fields grid min-w-0 gap-3">
                  <label className="block min-w-0 text-[11px] font-semibold text-[#697A92]">
                    From
                    <input aria-label={'Lesson ' + (i + 1) + ' start'} type="time" required
                      value={row.start_time} className={field + ' mt-1 !px-2.5'}
                      onChange={(e) => edit(i, 'start_time', e.target.value)}/>
                  </label>
                  <label className="block min-w-0 text-[11px] font-semibold text-[#697A92]">
                    To
                    <input aria-label={'Lesson ' + (i + 1) + ' end'} type="time" required
                      aria-invalid={reversed} aria-describedby={reversed ? 'lesson-time-' + i : undefined}
                      value={row.end_time} className={field + ' mt-1 !px-2.5'}
                      onChange={(e) => edit(i, 'end_time', e.target.value)}/>
                  </label>
                  {reversed && <p role="alert" id={'lesson-time-' + i} className="col-span-full text-[13px] font-medium text-danger-strong">
                    End time must be later on the same day. Check AM and PM.
                  </p>}
                  <label className="block min-w-0 text-[11px] font-semibold text-[#697A92]">
                    Subject
                    <input aria-label={'Lesson ' + (i + 1) + ' subject'} maxLength={180} required
                      placeholder="Subject" value={row.subject} className={field + ' mt-1'}
                      onChange={(e) => edit(i, 'subject', e.target.value)}/>
                  </label>
                  <TimetableTeacherField index={i} picker={teacherPicker} value={row.teacher_id}
                    disabled={saving} onChange={(id) => edit(i, 'teacher_id', id)}/>
                </div>
                {rowMenu === i && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#EDF1F6] pt-3">
                  <button type="button" className={outline} onClick={() => append(row)}><Copy size={13}/> Duplicate</button>
                  <button type="button" className={outline} onClick={() => insertBelow(i)}><Plus size={13}/> Insert below</button>
                  <button type="button" className={outline + ' text-[#A04D55]'} onClick={() =>
                    editAll((items) => items.filter((_, n) => n !== i))}><Trash2 size={13}/> Remove</button>
                </div>}
              </div>
              })}
            </div>
            {!rows.length && <p className="rounded-lg bg-[#FAFBFD] px-3 py-5 text-[12px] text-muted">No lessons yet.</p>}
            <details className="text-[12px] text-muted">
              <summary className="focus-ring w-fit cursor-pointer rounded py-1 font-semibold">Next lesson defaults · {lessonLength === 'auto' ? 'Same duration' : lessonLength + ' min'} · {Number(breakLength) ? breakLength + ' min break' : 'No break'}</summary>
              <p className="mt-1 text-[11px] text-muted">Applies only to new lessons. Existing times stay unchanged.</p>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <label className="text-[12px] text-muted">Duration<select className={field + ' mt-1'} value={lessonLength} onChange={(event) => setLessonLength(event.target.value)}><option value="auto">Same as last lesson</option>{[30,35,40,45,50,60,90].map((minutes) => <option key={minutes} value={minutes}>{minutes} min</option>)}</select></label>
                <label className="text-[12px] text-muted">Break before next lesson<select className={field + ' mt-1'} value={breakLength} onChange={(event) => setBreakLength(event.target.value)}>{[0,5,10,15,20,30,45,60].map((minutes) => <option key={minutes} value={minutes}>{minutes ? minutes + ' min' : 'No break'}</option>)}</select></label>
              </div>
            </details>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button type="button" className={outline} onClick={() => append(null)} disabled={saving}><Plus size={15}/> Add lesson</button>
              {!together && <button type="button" className={outline} onClick={openCopy} disabled={saving || !rows.length}><Copy size={14}/> Copy to other days</button>}
              {copyNotice && <FeedbackToast message={copyNotice} onDismiss={() => setCopyNotice('')} />}
            </div>
          </div>
        </>}

        {copyOpen && <section aria-label="Copy lessons to days" className="rounded-xl border border-[#CFE0F8] bg-[#F7FAFF] p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[13px] font-bold text-ink">Copy {day.name} to</p>
            <button type="button" aria-label="Close copy options" className="focus-ring rounded-md p-1.5" onClick={() => setCopyOpen(false)}><X size={16}/></button>
          </div>
          <p className="mt-2 text-[12px] text-muted">Choose destination days. Existing lessons on selected days will be replaced only after confirmation.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={outline} onClick={() => setCopyDays(SCHOOL_DAYS.filter((d) => d !== day.index))}>Select Sun–Fri</button>
            <button type="button" className={outline} onClick={() => setCopyDays([])}>Clear selection</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {WEEK_DAYS.filter((item) => item.index !== day.index).map((item) =>
              <label key={item.index} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#D9E4F4] bg-white px-3 text-[12px] font-semibold text-[#4D617A]">
                <input type="checkbox" className="accent-[#155EEF]" checked={copyDays.includes(item.index)}
                  onChange={(e) => setCopyDays((old) => e.target.checked
                    ? [...old, item.index] : old.filter((n) => n !== item.index))}/>
                {item.short}{draft.byDay[item.index]?.length ? ' · ' + draft.byDay[item.index].length + ' lessons' : ''}
              </label>)}
          </div>
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={applyCopy} className={primary} disabled={saving || !copyDays.length}>Apply to {copyDays.length} days</button>
          </div>
        </section>}

        {(localError || error) && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] font-semibold text-danger-strong">{localError || error}</p>}
        <details className="group rounded-xl border border-[#E5EBF3] bg-white px-4 py-3">
          <summary className="focus-ring flex cursor-pointer list-none items-center gap-2 text-[12px] font-semibold text-[#526782] [&::-webkit-details-marker]:hidden">
            More settings <ChevronDown size={14} className="transition-transform group-open:rotate-180"/>
          </summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-[12px] font-semibold text-[#62748D]">Timetable name
              <input className={field + ' mt-1'} maxLength={80} value={draft.label} onChange={(e) => setDraft((p) => ({ ...p, label: e.target.value }))}/>
            </label>
            {!draft.id && <label className="text-[12px] font-semibold text-[#62748D]">Starts on
              <input className={field + ' mt-1'} type="date" min={nepalToday()} value={draft.effective_from} onChange={(e) => setDraft((p) => ({ ...p, effective_from: e.target.value }))}/>
            </label>}
            <label className="text-[12px] font-semibold text-[#62748D]">Ends on (optional)
              <input className={field + ' mt-1'} type="date" min={draft.effective_from} value={draft.effective_until}
                onChange={(e) => setDraft((p) => ({ ...p, effective_until: e.target.value }))}/>
            </label>
            <div className="flex flex-col justify-center gap-3 text-[12px] font-medium text-[#455773]">
              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.auto_prepare} onChange={(e) => setDraft((p) => ({ ...p, auto_prepare: e.target.checked }))}/> Prepare board QR automatically</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft((p) => ({ ...p, enabled: e.target.checked }))}/> Timetable active</label>
            </div>
          </div>
        </details>

        <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4EBF4] bg-white px-4 py-3 shadow-[0_3px_12px_rgba(23,50,95,0.04)]">
          <p className="text-[11px] font-medium text-muted">
            {draft.activeDays.length} {draft.activeDays.length === 1 ? 'day' : 'days'} · {total} {total === 1 ? 'lesson' : 'lessons'}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={outline} disabled={saving}>Cancel</button>
            <button type="button" onClick={onSave} className={primary} disabled={saving || !draft.activeDays.length || !canSave || teacherPicker.busy || Boolean(teacherPicker.error) || !teacherPicker.assigned.length}>{saving ? 'Saving…' : 'Save timetable'} <Check size={15}/></button>
          </div>
        </footer>
      </div>
    </div>
    </fieldset>
  </section>
}
