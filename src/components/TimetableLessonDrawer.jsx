import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'

const field = 'focus-ring min-h-10 w-full rounded-lg border border-[#D9E3F0] bg-white px-3 text-[13px] text-ink'
const button = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#155EEF] px-4 text-[13px] font-semibold text-white hover:bg-[#0E4CC4] disabled:opacity-50'
const outline = 'focus-ring inline-flex min-h-10 items-center justify-center rounded-lg border border-line bg-white px-4 text-[13px] font-semibold text-ink hover:bg-subtle disabled:opacity-50'

export default function TimetableLessonDrawer({
  mode = 'lesson', title, selectedDate, weekday, current, teachers = [],
  dateEditingAvailable = false, saving, error, onSave, onClose,
}) {
  const [scope, setScope] = useState(dateEditingAvailable ? 'date' : 'weekly')
  const [periods, setPeriods] = useState((mode === 'day' ? current : [current]).map((item) => ({
    start_time: item.start_time || item.start,
    end_time: item.end_time || item.end,
    subject: item.subject || '',
    teacher_id: String(item.teacher_id || item.teacherId || ''),
  })))
  const [localError, setLocalError] = useState('')
  const closeRef = useRef(null)
  const panelRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()
    function keyDown(event) {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return }
      if (event.key !== 'Tab') return
      const nodes = panelRef.current?.querySelectorAll('button:not(:disabled), input, select')
      if (!nodes?.length) return
      if (event.shiftKey && document.activeElement === nodes[0]) {
        event.preventDefault(); nodes[nodes.length - 1].focus()
      } else if (!event.shiftKey && document.activeElement === nodes[nodes.length - 1]) {
        event.preventDefault(); nodes[0].focus()
      }
    }
    document.addEventListener('keydown', keyDown)
    return () => {
      document.removeEventListener('keydown', keyDown)
      if (previous?.isConnected) previous.focus()
    }
  }, [])
  const update = (index, key, value) => setPeriods((old) => old.map((item, i) =>
    i === index ? { ...item, [key]: value } : item))
  const submit = (event) => {
    event.preventDefault()
    if (!periods.length || periods.some((p) => !p.teacher_id || !p.subject.trim()
      || !p.start_time || !p.end_time || p.start_time >= p.end_time)) {
      setLocalError('Complete every lesson and check its times.')
      return
    }
    setLocalError('')
    onSave({ scope: mode === 'day' ? 'date' : scope, periods })
  }
  return <div role="presentation" className="fixed inset-0 z-[76] flex justify-end bg-[#0E2041]/45">
    <aside ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="timetable-lesson-title"
      className="flex h-full w-full max-w-[500px] flex-col overflow-hidden bg-white shadow-2xl">
      <div className="flex items-center justify-between gap-3 border-b border-[#E9EDF4] px-5 py-5">
        <div>
          <h2 id="timetable-lesson-title" className="text-[19px] font-bold tracking-tight text-ink">{title}</h2>
          <p className="mt-0.5 text-[12px] text-muted">{selectedDate}</p>
        </div>
        <button type="button" ref={closeRef} aria-label="Close editor"
          className="focus-ring rounded-lg p-2 text-muted hover:bg-subtle"
          disabled={saving} onClick={onClose}><X size={19}/></button>
      </div>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {mode === 'lesson' && <fieldset>
            <legend className="mb-2 text-[12px] font-semibold text-ink">Apply changes to</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className={'cursor-pointer rounded-lg border p-3 text-[12px] font-semibold ' +
                (scope === 'date' ? 'border-[#85B2F4] bg-[#EDF5FF] text-[#1758AB]' : 'border-line text-muted')}>
                <input type="radio" name="lesson-scope" className="mr-2" value="date"
                  checked={scope === 'date'} disabled={!dateEditingAvailable}
                  onChange={() => setScope('date')}/> This date only
              </label>
              <label className={'cursor-pointer rounded-lg border p-3 text-[12px] font-semibold ' +
                (scope === 'weekly' ? 'border-[#85B2F4] bg-[#EDF5FF] text-[#1758AB]' : 'border-line text-muted')}>
                <input type="radio" name="lesson-scope" className="mr-2" value="weekly"
                  checked={scope === 'weekly'} onChange={() => setScope('weekly')}/>
                Every {weekday}
              </label>
            </div>
            {!dateEditingAvailable && <p className="mt-2 text-[11px] text-muted">
              One-date lesson edits aren't enabled on this server.
            </p>}
          </fieldset>}

          <div className="mt-5 space-y-4">
            {periods.map((item, index) => <div key={index}
              className="rounded-lg border border-[#E3EAF4] p-3">
              {mode === 'day' && <p className="mb-3 text-[12px] font-bold text-ink">Lesson {index + 1}</p>}
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[12px] font-semibold text-muted">Starts
                  <input required type="time" className={field + ' mt-1'} value={item.start_time}
                    onChange={(e) => update(index, 'start_time', e.target.value)}/>
                </label>
                <label className="text-[12px] font-semibold text-muted">Ends
                  <input required type="time" className={field + ' mt-1'} value={item.end_time}
                    onChange={(e) => update(index, 'end_time', e.target.value)}/>
                </label>
                <label className="text-[12px] font-semibold text-muted">Subject
                  <input required maxLength={180} className={field + ' mt-1'} value={item.subject}
                    onChange={(e) => update(index, 'subject', e.target.value)}/>
                </label>
                <label className="text-[12px] font-semibold text-muted">Teacher
                  <select required className={field + ' mt-1'} value={item.teacher_id}
                    onChange={(e) => update(index, 'teacher_id', e.target.value)}>
                    <option value="">Choose teacher</option>
                    {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>
                      {teacher.name || teacher.display_name || teacher.username}
                    </option>)}
                  </select>
                </label>
              </div>
              {mode === 'day' && <button type="button" className="mt-2 text-[12px] font-semibold text-danger-strong"
                onClick={() => setPeriods((old) => old.filter((_, i) => i !== index))}>
                Remove lesson
              </button>}
            </div>)}
          </div>
          {mode === 'day' && <button type="button" className={outline + ' mt-3'}
            onClick={() => setPeriods((old) => {
              const start = old.at(-1)?.end_time || '08:00'
              const [h, m] = start.split(':').map(Number)
              const endMinutes = Math.min(h * 60 + m + 45, 23 * 60 + 59)
              return [...old, {
                subject: '', teacher_id: '', start_time: start,
                end_time: String(Math.floor(endMinutes / 60)).padStart(2, '0') +
                  ':' + String(endMinutes % 60).padStart(2, '0'),
              }]
            })}>Add lesson</button>}
          {(localError || error) && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-[12px] text-danger-strong">
            {localError || error}
          </p>}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-[#E9EDF4] bg-white px-5 py-4">
          <button type="button" className={outline} disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" className={button} disabled={saving || !periods.length}>
            {saving ? 'Saving…' : 'Save changes'} <Check size={14}/>
          </button>
        </div>
      </form>
    </aside>
  </div>
}
