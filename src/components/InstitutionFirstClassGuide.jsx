import { CheckCircle2, Circle, ArrowRight } from 'lucide-react'
import { firstClassSetup } from '../lib/institutionFirstClass'

export default function InstitutionFirstClassGuide({ overview, disabled, onOpenPeople, onOpenClasses, onCreateClass, onOpenClassrooms }) {
  if (!['owner', 'coordinator'].includes(overview?.role)) return null
  const setup = disabled ? null : firstClassSetup(overview)
  // Routine schools already have an assigned class; keep their overview compact.
  // The actual room, schedule and PIN checks remain in Classroom operations.
  if (setup?.hasAssignedTeacher && !onOpenClassrooms) return null
  const steps = setup ? [
    { label: 'Create an active academic class', done: setup.hasClass },
    { label: 'Add an eligible teacher', done: setup.hasTeacher },
    { label: 'Assign a teacher to an active class', done: setup.hasAssignedTeacher },
  ] : []
  const actions = {
    'create-class': ['Create first class', onCreateClass],
    people: ['Review teacher access in People', onOpenPeople],
    'assign-teacher': ['Assign teacher in Classes', () => onOpenClasses?.(setup.targetClassId)],
    classrooms: ['Check classroom operations', onOpenClassrooms && (() => onOpenClassrooms(setup.targetClassId))],
  }
  const next = setup && actions[setup.next]
  return <section aria-label="First classroom setup" className="mt-5 rounded-xl border border-line bg-white p-4 sm:p-5">
    <details open={setup ? !setup.hasAssignedTeacher : true}>
      <summary className="focus-ring cursor-pointer text-[16px] font-semibold text-ink">First classroom setup</summary>
      <p className="mt-2 text-[13px] text-muted">Start with one class. Institution approval alone does not mean the classroom is ready to teach.</p>
      {!setup ? <p role="status" className="mt-3 text-[13px] text-muted">Setup records are being checked or could not be verified. Refresh institution records before proceeding.</p> : <>
        <ol className="mt-3 space-y-2">
          {steps.map(step => <li key={step.label} className="flex items-center gap-2 text-[13px] text-ink">
            {step.done ? <CheckCircle2 size={17} className="shrink-0 text-success-strong" aria-hidden="true"/> : <Circle size={17} className="shrink-0 text-muted" aria-hidden="true"/>}
            <span>{step.label}</span><span className="ml-auto text-[12px] text-muted">{step.done ? 'Verified' : 'To do'}</span>
          </li>)}
        </ol>
        {next?.[1] && <button type="button" disabled={disabled} onClick={next[1]}
          className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white disabled:opacity-50">
          {next[0]} <ArrowRight size={15}/>
        </button>}
        <div className="mt-4 border-t border-line pt-3 text-[13px] text-muted">
          <p className="font-semibold text-ink">Before the first lesson</p>
          <p className="mt-1">In Classrooms, assign a room and pair its dedicated board, then set the timetable and check teacher access. The teacher prepares materials on their own account, approves the board and enters their daily PIN. Finish a test lesson and check Class Memory.</p>
          <p className="mt-2">Room connection, schedule, PIN and saved lesson are not verified by this checklist.</p>
        </div>
      </>}
    </details>
  </section>
}
