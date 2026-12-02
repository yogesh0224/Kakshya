import { useLayoutEffect, useState } from 'react'
import { ArrowLeft, CalendarClock, Check, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { clockMinutes, clockString, shortDate } from '../lib/timetableModel'
import { nepalDate } from '../lib/classroomAccessApi'

const primary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#155EEF] px-4 text-[13px] font-semibold text-white hover:bg-[#0F4EC7] disabled:cursor-not-allowed disabled:opacity-45'
const outline = 'focus-ring inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[#D9E3F0] bg-white px-3 text-[12px] font-semibold text-[#425670] hover:bg-[#F5F8FC] disabled:cursor-not-allowed disabled:opacity-45'
const field = 'focus-ring min-h-10 w-full min-w-0 rounded-lg border border-[#D9E3F0] bg-white px-2.5 text-[13px] text-ink'
const nextTime = (value, minutes = 40) => {
  const n = clockMinutes(value)
  return Number.isFinite(n) ? clockString(Math.min(n + minutes, 1439)) : '08:40'
}
const fromPeriod = (p) => ({
  start_time: p.start,
  end_time: p.end,
  subject: p.subject,
  teacher_id: String(p.teacherId || ''),
})
export default function TimetableDatePage({
  date, classroom, rows, teachers, loading, saving, error,
  extraDraft, onSetExtraDraft, onOpenExtra, onCloseExtra, onSaveExtra,
  onBack, onSaveDate, onSkip, onRestore, onRestoreRegular, onCancelExtra,
  canChange, canRestore, onEditWeekly, onDirtyChange, shiftsReady = true,
}) {
  const [editingRule, setEditingRule] = useState('')
  const [lessonDraft, setLessonDraft] = useState([])
  const [localError, setLocalError] = useState('')
  useLayoutEffect(() => {
    onDirtyChange?.(Boolean(editingRule || extraDraft))
    return () => onDirtyChange?.(false)
  }, [editingRule, extraDraft, onDirtyChange])
  const isPast = date < nepalDate()
  const recurring = rows.filter((row) => row.kind === 'recurring')
  const extras = rows.filter((row) => row.kind === 'one-time')
  const changed = recurring.filter((row) => row.changed && !row.skipped)
  const skipped = recurring.filter((row) => row.skipped)
  const canAddExtra = shiftsReady && !isPast && !saving
  const activeEditing = recurring.find((row) => row.ruleId === editingRule)
  const beginDateEdit = (row) => {
    if (saving || !shiftsReady || !canChange(row) || !row.dateChangesAvailable) return
    if (editingRule || extraDraft) return
    setEditingRule(row.ruleId)
    setLessonDraft((row.lessonPeriods || []).map(fromPeriod))
    setLocalError('')
  }
  const updateLesson = (index, key, value) => {
    if (saving) return
    setLessonDraft((old) => old.map((item, i) => i === index ? { ...item, [key]: value } : item))
    setLocalError('')
  }
  const addLesson = () => !saving && setLessonDraft((old) => {
    const end = old.at(-1)?.end_time || '08:00'
    return [...old, { start_time: end, end_time: nextTime(end),
      subject: '', teacher_id: '' }]
  })
  const saveDate = async () => {
    if (!shiftsReady || !activeEditing || saving) return
    if (!lessonDraft.length) { setLocalError('Add at least one lesson. Use Skip to cancel classes.'); return }
    const ordered = [...lessonDraft].sort((a, b) => a.start_time.localeCompare(b.start_time))
    if (ordered.some((item) => !item.teacher_id || !item.subject.trim()
      || !Number.isFinite(clockMinutes(item.start_time))
      || !Number.isFinite(clockMinutes(item.end_time))
      || item.end_time <= item.start_time)
      || ordered.some((item, i) => i > 0 && ordered[i - 1].end_time > item.start_time)) {
      setLocalError('Check each lesson’s teacher, subject and times. Lessons cannot overlap.')
      return
    }
    const saved = await onSaveDate(activeEditing, ordered)
    if (saved) { setEditingRule(''); setLessonDraft([]); setLocalError('') }
  }
  const confirmLeave = () => {
    if (saving) return false
    if ((editingRule || extraDraft) && !window.confirm('Discard unsaved changes for this date?')) return false
    onDirtyChange?.(false)
    return true
  }
  const back = () => { if (confirmLeave()) onBack() }
  const editWeekly = () => { if (confirmLeave()) onEditWeekly() }
  const hasOpenEditor = Boolean(editingRule || extraDraft)
  const closeDateEditor = () => {
    if (!saving && window.confirm('Discard unsaved changes for this date?')) { setEditingRule(''); setLessonDraft([]); setLocalError('') }
  }
  const closeExtraEditor = () => {
    if (!saving && window.confirm('Discard the extra class form?')) onCloseExtra()
  }
  return <section className="w-full space-y-5 pb-8" aria-label="Change one date">
    <header className="border-b border-[#E6EBF3] pb-4">
      <button type="button" onClick={back}
        className="focus-ring mb-2 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#547296] hover:text-brand">
        <ArrowLeft size={15}/> Timetable
      </button>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[23px] font-bold tracking-tight text-ink">
            {shortDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </h2>
          <p className="mt-1 text-[12px] text-muted">{classroom.name} · Changes to this date only</p>
          <p className="mt-2 text-[13px] text-muted">Substitutions, cancellations and extra classes here do not change the regular weekly timetable.</p>
        </div>
        {!isPast && <button type="button" className={outline} onClick={editWeekly} disabled={!shiftsReady}>
          <CalendarClock size={15}/> Weekly timetable
        </button>}
      </div>
    </header>

    {loading && <p role="status" className="py-8 text-[13px] text-muted">Loading classes…</p>}
    {!loading && shiftsReady && !rows.length && <div className="rounded-xl border border-[#E4EBF4] bg-white px-5 py-8 text-center">
      <p className="text-[14px] font-semibold text-ink">No regular lessons for this date</p>
    </div>}
    {recurring.map((row) => <section key={row.id} aria-label={row.label}
      className="overflow-hidden rounded-xl border border-[#DFE7F1] bg-white">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF1F5] px-4 py-3 sm:px-5">
        <div className="space-y-0.5">
          <h3 className="text-[14px] font-bold text-ink">{row.label}</h3>
          <p className="text-[11px] text-muted">{row.roomSource === 'unknown' ? 'Room not historically verified' : row.room || 'Room unconfirmed'} · {row.start}–{row.end}</p>
        </div>
        <span className={'text-[11px] font-semibold ' +
          (row.skipped ? 'text-[#B05B5B]' : row.changed ? 'text-[#2264AD]' : 'text-[#7B899F]')}>
          {row.skipped ? 'Skipped' : row.recorded ? 'Recorded · ' + row.status : isPast ? 'Template projection · not recorded' : row.changed ? 'Changed this date' : 'Regular timetable'}
        </span>
      </header>

      {row.skipped ? <p className="px-5 py-7 text-[13px] text-muted">Classes skipped for this date.</p>
        : editingRule === row.ruleId ? <div className="space-y-3 px-4 py-4 sm:px-5">
          <p className="text-[12px] font-semibold text-ink">Edit lessons for this date</p>
          <div className="space-y-2">
            {lessonDraft.map((item, index) => <div key={index}
              className="grid grid-cols-2 gap-2 rounded-lg border border-[#E5EAF3] p-3 sm:grid-cols-[90px_90px_minmax(110px,1fr)_minmax(130px,1fr)_28px] sm:items-end">
              <label className="min-w-0 text-[11px] font-medium text-muted">From
                <input disabled={saving} type="time" className={field + ' mt-1 !px-1.5'} value={item.start_time}
                  onChange={(e) => updateLesson(index, 'start_time', e.target.value)}/>
              </label>
              <label className="min-w-0 text-[11px] font-medium text-muted">To
                <input disabled={saving} type="time" className={field + ' mt-1 !px-1.5'} value={item.end_time}
                  onChange={(e) => updateLesson(index, 'end_time', e.target.value)}/>
              </label>
              <label className="min-w-0 text-[11px] font-medium text-muted">Subject
                <input disabled={saving} className={field + ' mt-1'} maxLength={180} value={item.subject}
                  onChange={(e) => updateLesson(index, 'subject', e.target.value)}/>
              </label>
              <label className="min-w-0 text-[11px] font-medium text-muted">Teacher
                <select disabled={saving} className={field + ' mt-1'} value={item.teacher_id}
                  onChange={(e) => updateLesson(index, 'teacher_id', e.target.value)}>
                  <option value="">Choose teacher</option>
                  {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>
                    {teacher.name || teacher.display_name || teacher.username}
                  </option>)}
                </select>
              </label>
              <button type="button" aria-label={'Remove lesson ' + (index + 1)}
                className="focus-ring col-span-2 justify-self-end rounded-md p-2 text-muted hover:text-[#AE4751] sm:col-span-1 sm:self-end"
                disabled={saving} onClick={() => setLessonDraft((old) => old.filter((_, i) => i !== index))}><X size={15}/></button>
            </div>)}
          </div>
          <button type="button" className={outline} disabled={saving} onClick={addLesson}><Plus size={14}/> Add lesson</button>
          {localError && <p role="alert" className="text-[12px] text-danger-strong">{localError}</p>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-[#E8EEF5] pt-3">
            <button type="button" className={outline} disabled={saving} onClick={closeDateEditor}>Cancel</button>
            <button type="button" disabled={saving} className={primary} onClick={saveDate}>
              {saving ? 'Saving…' : 'Save this date'} <Check size={14}/>
            </button>
          </div>
        </div> : <div className="divide-y divide-[#EEF2F6] px-4 sm:px-5">
          {(row.lessonPeriods || []).map((lesson, i) => <div key={i}
            className="grid grid-cols-[105px_minmax(0,1fr)] items-center gap-2 py-3 sm:grid-cols-[140px_minmax(0,1fr)_minmax(0,1fr)]">
            <span className="text-[12px] font-semibold tabular-nums text-[#52647C]">{lesson.start}–{lesson.end}</span>
            <span className="text-[13px] font-semibold text-ink">{lesson.subject}</span>
            <span className="col-start-2 text-[12px] text-muted sm:col-auto">{lesson.teacher || 'Teacher not assigned'}</span>
          </div>)}
          {!row.lessonPeriods?.length && <p className="py-5 text-[12px] text-muted">No individual lessons recorded for this block.</p>}
        </div>}

      {editingRule !== row.ruleId && <footer className="flex flex-wrap items-center gap-2 border-t border-[#EDF1F6] bg-[#FCFDFF] px-4 py-3 sm:px-5">
        {canChange(row) && !row.skipped && <button type="button" className={outline}
          disabled={saving || hasOpenEditor || !row.dateChangesAvailable}
          title={!row.dateChangesAvailable ? 'One-date lesson edits are not enabled on this server' : ''}
          onClick={() => beginDateEdit(row)}><Pencil size={14}/> Edit this date</button>}
        {canChange(row) && !row.skipped && <button type="button" className={outline}
          disabled={saving || hasOpenEditor} onClick={() => onSkip(row)}>Skip classes</button>}
        {row.skipped && canRestore(row) && <button type="button" className={outline}
          disabled={saving || hasOpenEditor} onClick={() => onRestore(row)}><RotateCcw size={14}/> Restore classes</button>}
        {row.changed && !row.skipped && canChange(row) && row.dateChangesAvailable && <button type="button" className={outline}
          disabled={saving || hasOpenEditor} onClick={() => onRestoreRegular(row)}>Use regular timetable</button>}
        {canChange(row) && !row.dateChangesAvailable && !row.skipped &&
          <span className="text-[11px] text-muted">One-date lesson edits are not enabled.</span>}
      </footer>}
    </section>)}

    {extras.length > 0 && <section className="rounded-xl border border-[#DFE7F1] bg-white px-4 py-4 sm:px-5">
      <h3 className="mb-3 text-[14px] font-bold text-ink">Extra classes</h3>
      <div className="divide-y divide-[#EEF2F6]">
        {extras.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div>
            <p className="text-[13px] font-semibold text-ink">{row.label}</p>
            <p className="text-[12px] text-muted">{row.start}–{row.end}{row.status === 'cancelled' ? ' · Cancelled' : ' · Manual opening'}</p>
          </div>
          {canChange(row) && <div className="flex items-center gap-2">
            <button type="button" className={outline} disabled={saving || hasOpenEditor} onClick={() => onOpenExtra(row)}>Edit</button>
            <button type="button" className={outline} disabled={saving || hasOpenEditor} onClick={() => onCancelExtra(row)}><Trash2 size={14}/> Cancel</button>
          </div>}
        </div>)}
      </div>
    </section>}

    {extraDraft ? <section className="rounded-xl border border-[#CADBF4] bg-[#FBFDFF] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-bold text-ink">{extraDraft.id ? 'Edit extra class' : 'Add extra class'}</h3>
        <button type="button" aria-label="Close extra class" className="focus-ring rounded-md p-2"
          disabled={saving} onClick={closeExtraEditor}><X size={16}/></button>
      </div>
      <form onSubmit={onSaveExtra} className="mt-4 grid gap-3 sm:grid-cols-[minmax(180px,1.4fr)_minmax(125px,1fr)_minmax(125px,1fr)]">
        <label className="min-w-0 text-[12px] font-semibold text-muted">Class name
          <input disabled={saving} required maxLength={80} className={field + ' mt-1'} value={extraDraft.label}
            onChange={(e) => onSetExtraDraft((old) => ({ ...old, label: e.target.value }))}/>
        </label>
        <label className="min-w-0 text-[12px] font-semibold text-muted">From
          <input disabled={saving} required type="time" className={field + ' mt-1'} value={extraDraft.start}
            onChange={(e) => onSetExtraDraft((old) => ({ ...old, start: e.target.value }))}/>
        </label>
        <label className="min-w-0 text-[12px] font-semibold text-muted">To
          <input disabled={saving} required type="time" className={field + ' mt-1'} value={extraDraft.end}
            onChange={(e) => onSetExtraDraft((old) => ({ ...old, end: e.target.value }))}/>
        </label>
        <p className="text-[11px] text-muted sm:col-span-3">Extra classes are opened manually from Today.</p>
        <div className="flex flex-wrap justify-end gap-2 sm:col-span-3">
          <button type="button" className={outline} disabled={saving} onClick={closeExtraEditor}>Cancel</button>
          <button type="submit" className={primary} disabled={saving}>
            {saving ? 'Saving…' : 'Save class'} <Check size={14}/>
          </button>
        </div>
      </form>
    </section> : canAddExtra && <button type="button" className={outline} disabled={hasOpenEditor} onClick={() => onOpenExtra(null)}>
      <Plus size={15}/> Add extra class
    </button>}

    {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[12px] font-semibold text-danger-strong">{error}</p>}
    {isPast && <p className="text-[12px] text-muted">Past classes and teaching records are read-only.</p>}
  </section>
}
