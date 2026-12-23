import { Pencil, Plus } from 'lucide-react'
import { WEEK_DAYS, timetableDraft, shortDate } from '../lib/timetableModel'

export default function WeeklyRoutine({ rule, teachers, disabled, onEdit }) {
  const { activeDays, byDay } = timetableDraft(rule)
  const names = new Map(teachers.map(t => [String(t.id), t.name || t.display_name || t.username]))
  const format = date => shortDate(date, { day: 'numeric', month: 'short', year: 'numeric' })
  return <section aria-label="Weekly routine" className="overflow-hidden rounded-xl border border-line bg-white">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 text-[13px]">
      <h3 className="font-semibold text-ink">{rule.enabled === false ? 'Paused' : 'Repeats weekly'}</h3>
      <p className="text-muted">From {format(rule.effective_from)}{rule.effective_until && ' to ' + format(rule.effective_until)}</p>
    </header>
    <div className="divide-y divide-line">
      {WEEK_DAYS.map(({ index, name }) => {
        const rows = activeDays.includes(index) ? byDay[index] : []
        const Icon = rows.length ? Pencil : Plus
        return <div key={index} className="grid grid-cols-[1fr_auto] items-center gap-x-3 px-4 py-2 sm:grid-cols-[105px_minmax(0,1fr)_auto]">
          <h4 className="text-[14px] font-semibold text-ink">{name}</h4>
          <div className="col-span-2 row-start-2 min-w-0 divide-y divide-line sm:col-span-1 sm:row-auto">
            {rows.length ? rows.map((lesson, i) =>
              <div key={i} className="grid min-w-0 gap-x-3 gap-y-0.5 py-2 text-[13px] md:grid-cols-[112px_minmax(0,1fr)_minmax(0,1fr)]">
                <span className="font-semibold tabular-nums text-brand">{lesson.start_time}–{lesson.end_time}</span>
                <span className="break-words font-semibold text-ink">{lesson.subject}</span>
                <span className="break-words text-muted">{names.get(lesson.teacher_id) || 'Check teacher assignment'}</span>
              </div>) : <span className="text-xs text-muted">No lessons</span>}
          </div>
          <button type="button" className="focus-ring col-start-2 row-start-1 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-semibold text-brand hover:bg-brand-soft disabled:opacity-50 sm:col-start-3"
            disabled={disabled} aria-label={(rows.length ? 'Edit ' : 'Add lessons on ') + name} onClick={() => onEdit(index)}>
            <Icon size={14}/>{rows.length ? 'Edit' : 'Add'}
          </button>
        </div>
      })}
    </div>
  </section>
}
