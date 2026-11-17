import { useState } from 'react'
import {
  ArrowLeft, Check, ChevronDown, Copy, Ellipsis, Plus, Trash2, X,
} from 'lucide-react'
import {
  WEEK_DAYS, SCHOOL_DAYS, addLessonToDay, clockMinutes, clockString,
  copyLessonsBetweenDays, validateTimetable,
} from '../lib/timetableModel'

const primary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#155EEF] px-4 text-[13px] font-semibold text-white hover:bg-[#0E4CC4] disabled:opacity-50'
const outline = 'focus-ring inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[#D9E3F0] bg-white px-3 text-[12px] font-semibold text-[#435570] hover:bg-[#F5F8FD] disabled:opacity-50'
const field = 'focus-ring min-h-10 w-full min-w-0 rounded-lg border border-[#D9E3F0] bg-white px-2.5 text-[13px] text-ink focus:border-[#8AADF2]'
const duration = (from, to) => {
  const start = clockMinutes(from), end = clockMinutes(to)
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? end - start : 40
}

export default function TimetableEditor({
  draft, setDraft, classroom, rooms, teachers, saving, error, canSave = true,
  onClose, onSave, onOpenRooms, onOpenTeachers,
}) {
  const [copyOpen, setCopyOpen] = useState(false)
  const [copyDays, setCopyDays] = useState([])
  const [copyNotice, setCopyNotice] = useState('')
  const [localError, setLocalError] = useState('')
  const [rowMenu, setRowMenu] = useState(-1)
  if (!draft) return null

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
  const toggleDay = () => {
    if (saving) return
    if (active && draft.activeDays.length === 1) {
      setLocalError('Keep at least one teaching day.')
      return
    }
    if (active && rows.length && !window.confirm('Remove ' + day.name + ' from this timetable?')) return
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
    const map = addLessonToDay(draft.byDay, day.index)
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
    setCopyDays(SCHOOL_DAYS.filter((d) => d !== day.index))
    setCopyOpen(true); setCopyNotice(''); setLocalError('')
  }
  const applyCopy = () => {
    if (!copyDays.length) { setLocalError('Choose a destination day.'); return }
    const hasLessons = copyDays.some((d) => draft.activeDays.includes(d) && draft.byDay[d]?.length)
    if (hasLessons && !window.confirm('Replace existing lessons on the selected days?')) return
    setDraft((previous) => copyLessonsBetweenDays(previous, day.index, copyDays))
    setCopyOpen(false); setLocalError('')
    setCopyNotice('Copied to ' + copyDays.length + (copyDays.length === 1 ? ' day' : ' days') + '.')
  }
  return <section aria-label="Weekly timetable editor" className="w-full space-y-5 pb-5">
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5EBF3] pb-4">
      <div className="space-y-1">
        <button type="button" onClick={onClose} className="focus-ring mb-1 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#527093] hover:text-brand">
          <ArrowLeft size={15}/> Timetable
        </button>
        <h2 className="text-[23px] font-bold tracking-tight text-ink">
          {draft.id ? 'Edit weekly timetable' : 'Set up weekly timetable'}
        </h2>
        <p className="text-[12px] text-muted">{classroom.name} · Repeats every week</p>
      </div>
      <label className="block w-full text-[12px] font-semibold text-[#52637D] sm:w-[230px]">
        Teaching room
        <select required aria-label="Teaching room" className={field + ' mt-1.5'} value={draft.room_id}
          onChange={(event) => setDraft((prev) => ({ ...prev, room_id: event.target.value }))}>
          <option value="">Choose room</option>
          {options.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
        </select>
        {!options.length && <button type="button" onClick={onOpenRooms} className="mt-1 text-[11px] font-semibold text-brand underline">Set up room</button>}
      </label>
    </header>

    <div className="grid min-w-0 gap-5 lg:grid-cols-[184px_minmax(0,1fr)] lg:gap-7">
      <nav aria-label="Edit timetable weekday" className="min-w-0">
        <p className="mb-2 text-[12px] font-bold text-ink">Weekdays</p>
        <div className="flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
          {WEEK_DAYS.map((item) => {
            const on = draft.activeDays.includes(item.index)
            const count = draft.byDay[item.index]?.length || 0
            return <button key={item.index} type="button" aria-current={day.index === item.index ? 'true' : undefined}
              onClick={() => switchDay(item.index)}
              className={'focus-ring flex min-w-[82px] flex-col rounded-lg border px-3 py-2.5 text-left transition-colors lg:w-full lg:min-w-0 lg:flex-row lg:items-center lg:justify-between ' +
                (day.index === item.index
                  ? 'border-[#B4CCF6] bg-[#EBF3FF] text-[#1659B4]'
                  : 'border-transparent bg-white text-[#55677F] hover:border-[#E3EAF4] hover:bg-[#F8FAFE]')}>
              <span className="text-[12px] font-semibold">{item.name}</span>
              <span className="mt-0.5 text-[11px] text-[#7B8CA4] lg:mt-0">
                {!on ? 'Off' : count ? count + (count === 1 ? ' lesson' : ' lessons') : 'Draft'}
              </span>
            </button>
          })}
        </div>
      </nav>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-[18px] font-bold tracking-tight text-ink">{day.name}</h3>
            <p className="text-[11px] text-muted">{active ? 'Teaching day' : 'No classes scheduled'}</p>
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-[#F7F9FD] px-3 py-2 text-[12px] font-semibold text-[#50617B]">
            <input type="checkbox" disabled={saving} checked={active} onChange={toggleDay} className="h-4 w-4 accent-[#155EEF]"/>
            Classes on this day
          </label>
        </div>

        {!active ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#DBE4F0] bg-[#FAFBFE] px-4 py-8">
          <span className="text-[13px] text-muted">No classes on {day.name}.</span>
          <button type="button" className={outline} onClick={toggleDay}><Plus size={15}/> Add classes</button>
        </div> : <>
          <div className="space-y-3">
            <div className="overflow-hidden rounded-xl border border-[#E4EBF4] bg-white">
            <div className="hidden grid-cols-[28px_94px_94px_minmax(110px,1fr)_minmax(126px,1fr)_32px] items-center gap-2 bg-[#F8FAFD] px-3 py-2.5 text-[11px] font-semibold text-muted xl:grid">
              <span/><span>From</span><span>To</span><span>Subject</span><span>Teacher</span><span/>
            </div>
            {rows.map((row, i) => <div key={i} className="border-t border-[#EDF1F6] bg-white px-3 py-3">
              <div className="grid grid-cols-2 items-end gap-2 xl:grid-cols-[28px_94px_94px_minmax(110px,1fr)_minmax(126px,1fr)_32px] xl:items-center">
                <span className="col-span-2 text-[11px] font-bold text-[#7B8CA4] xl:col-span-1">
                  <span className="xl:hidden">Lesson </span>{String(i + 1).padStart(2, '0')}
                </span>
                <label className="min-w-0 text-[11px] font-semibold text-[#697A92] xl:text-[0px]">
                  <span className="xl:sr-only">From</span>
                  <input aria-label={'Lesson ' + (i + 1) + ' start'} type="time" required
                    value={row.start_time} className={field + ' mt-1 px-1.5 xl:mt-0 xl:px-1.5'}
                    onChange={(e) => edit(i, 'start_time', e.target.value)}/>
                </label>
                <label className="min-w-0 text-[11px] font-semibold text-[#697A92] xl:text-[0px]">
                  <span className="xl:sr-only">To</span>
                  <input aria-label={'Lesson ' + (i + 1) + ' end'} type="time" required
                    value={row.end_time} className={field + ' mt-1 px-1.5 xl:mt-0 xl:px-1.5'}
                    onChange={(e) => edit(i, 'end_time', e.target.value)}/>
                </label>
                <label className="min-w-0 text-[11px] font-semibold text-[#697A92] xl:text-[0px]">
                  <span className="xl:sr-only">Subject</span>
                  <input aria-label={'Lesson ' + (i + 1) + ' subject'} maxLength={180} required
                    placeholder="Subject" value={row.subject} className={field + ' mt-1 xl:mt-0'}
                    onChange={(e) => edit(i, 'subject', e.target.value)}/>
                </label>
                <label className="min-w-0 text-[11px] font-semibold text-[#697A92] xl:text-[0px]">
                  <span className="xl:sr-only">Teacher</span>
                  <select aria-label={'Lesson ' + (i + 1) + ' teacher'} required value={row.teacher_id}
                    className={field + ' mt-1 xl:mt-0'} onChange={(e) => edit(i, 'teacher_id', e.target.value)}>
                    <option value="">Choose teacher</option>
                    {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>
                      {teacher.name || teacher.display_name || teacher.username}
                    </option>)}
                  </select>
                </label>
                <button type="button" aria-label={'Lesson ' + (i + 1) + ' actions'}
                  aria-expanded={rowMenu === i}
                  onClick={() => setRowMenu(rowMenu === i ? -1 : i)}
                  className="focus-ring col-span-2 justify-self-end rounded-md p-2 text-[#7286A0] hover:bg-[#F2F6FC] xl:col-span-1">
                  <Ellipsis size={18}/>
                </button>
              </div>
              {rowMenu === i && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#EDF1F6] pt-3">
                <button type="button" className={outline} onClick={() => append(row)}><Copy size={13}/> Duplicate</button>
                <button type="button" className={outline} onClick={() => insertBelow(i)}><Plus size={13}/> Insert below</button>
                <button type="button" className={outline + ' text-[#A04D55]'} onClick={() =>
                  editAll((items) => items.filter((_, n) => n !== i))}><Trash2 size={13}/> Remove</button>
              </div>}
            </div>)}
            </div>
            {!rows.length && <p className="rounded-lg bg-[#FAFBFD] px-3 py-5 text-[12px] text-muted">No lessons yet.</p>}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button type="button" className={outline} onClick={() => append(null)} disabled={saving}><Plus size={15}/> Add lesson</button>
              <button type="button" className={outline} onClick={openCopy} disabled={saving || !rows.length}><Copy size={14}/> Copy to other days</button>
              {copyNotice && <span role="status" className="text-[11px] font-semibold text-[#23764E]"><Check size={13} className="mr-1 inline"/>{copyNotice}</span>}
            </div>
          </div>
        </>}

        {copyOpen && <section aria-label="Copy lessons to days" className="rounded-xl border border-[#CFE0F8] bg-[#F7FAFF] p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[13px] font-bold text-ink">Copy {day.name} to</p>
            <button type="button" aria-label="Close copy options" className="focus-ring rounded-md p-1.5" onClick={() => setCopyOpen(false)}><X size={16}/></button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {WEEK_DAYS.filter((item) => item.index !== day.index).map((item) =>
              <label key={item.index} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#D9E4F4] bg-white px-3 text-[12px] font-semibold text-[#4D617A]">
                <input type="checkbox" className="accent-[#155EEF]" checked={copyDays.includes(item.index)}
                  onChange={(e) => setCopyDays((old) => e.target.checked
                    ? [...old, item.index] : old.filter((n) => n !== item.index))}/>
                {item.short}
              </label>)}
          </div>
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={applyCopy} className={primary} disabled={saving || !copyDays.length}>Apply to {copyDays.length} days</button>
          </div>
        </section>}

        {(localError || error) && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] font-semibold text-danger-strong">{localError || error}</p>}
        {!teachers.length && <p className="text-[12px] text-muted">No teachers assigned. <button type="button" className="font-semibold text-brand underline" onClick={onOpenTeachers}>Manage teachers</button></p>}
      </div>
    </div>

    <details className="group rounded-xl border border-[#E5EBF3] bg-white px-4 py-3">
      <summary className="focus-ring flex cursor-pointer list-none items-center gap-2 text-[12px] font-semibold text-[#526782] [&::-webkit-details-marker]:hidden">
        More settings <ChevronDown size={14} className="transition-transform group-open:rotate-180"/>
      </summary>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-[12px] font-semibold text-[#62748D]">Timetable name
          <input className={field + ' mt-1'} maxLength={80} value={draft.label} onChange={(e) => setDraft((p) => ({ ...p, label: e.target.value }))}/>
        </label>
        <label className="text-[12px] font-semibold text-[#62748D]">Starts on
          <input className={field + ' mt-1'} type="date" value={draft.effective_from} onChange={(e) => setDraft((p) => ({ ...p, effective_from: e.target.value }))}/>
        </label>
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

    <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4EBF4] bg-white px-4 py-3 shadow-[0_-5px_20px_rgba(23,50,95,0.05)]">
      <p className="text-[11px] font-medium text-muted">{draft.activeDays.length} days · {total} lessons</p>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onClose} className={outline} disabled={saving}>Cancel</button>
        <button type="button" onClick={onSave} className={primary} disabled={saving || !canSave}>{saving ? 'Saving…' : 'Save timetable'} <Check size={15}/></button>
      </div>
    </footer>
  </section>
}
