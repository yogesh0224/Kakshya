import { ArrowRight, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react'

// A quiet "where am I?" companion for genuinely unused space beside a
// complete slide. It never shrinks the slide or invents teaching notes.
export default function StudyLessonContext({ current, previous, next, step, total, onNavigate }) {
  return (
    <aside aria-label="Lesson context" className="w-full rounded-[12px] border border-[#E2E8F0] bg-white p-3.5 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
      <p className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-[#64748B]">Lesson journey</p>
      <div className="mt-3 rounded-[9px] bg-[#EFF5FF] p-3">
        <p className="text-[11px] font-semibold tabular-nums text-[#3561A2]">Moment {step} of {total}</p>
        <p className="mt-1 truncate text-[13px] font-semibold text-[#13233F]">{current?.label || 'Current moment'}</p>
        {current?.time ? (
          <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#58677D]">
            <Clock3 size={12} aria-hidden="true" /> {current.time} into class
          </p>
        ) : null}
      </div>
      <div className="mt-3 space-y-1.5">
        <button type="button" disabled={!previous} onClick={() => previous && onNavigate(previous.key)}
          className="focus-ring flex w-full items-center gap-2 rounded-[8px] px-2 py-2 text-left text-[12px] text-[#334155] hover:bg-[#F2F6FC] disabled:cursor-default disabled:opacity-40"
          aria-label={previous ? 'Previous: ' + previous.label : 'No previous moment'}>
          <ChevronLeft size={15} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1"><span className="block text-[10px] text-[#64748B]">Previous</span>
            <span className="block truncate font-semibold">{previous?.label || 'Start of lesson'}</span></span>
        </button>
        <button type="button" disabled={!next} onClick={() => next && onNavigate(next.key)}
          className="focus-ring flex w-full items-center gap-2 rounded-[8px] px-2 py-2 text-left text-[12px] text-[#334155] hover:bg-[#F2F6FC] disabled:cursor-default disabled:opacity-40"
          aria-label={next ? 'Next: ' + next.label : 'No next moment'}>
          <span className="min-w-0 flex-1"><span className="block text-[10px] text-[#64748B]">Coming next</span>
            <span className="block truncate font-semibold">{next?.label || 'End of lesson'}</span></span>
          <ChevronRight size={15} className="shrink-0" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-3 border-t border-[#E8EDF4] pt-3 text-[11px] leading-[1.5] text-[#64748B]">
        Follow the saved teaching order with <ArrowRight size={12} className="inline" aria-hidden="true" /> or the arrow keys.
      </p>
    </aside>
  )
}
