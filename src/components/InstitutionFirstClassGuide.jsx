import { CheckCircle2, Circle, ArrowRight } from 'lucide-react'
import { firstClassSetup } from '../lib/institutionFirstClass'

export default function InstitutionFirstClassGuide({ overview, disabled, onOpenPeople, onOpenClasses, onCreateClass }) {
  if (!['owner', 'coordinator'].includes(overview?.role)) return null
  const setup = disabled ? null : firstClassSetup(overview)
  // Routine schools already have an assigned class; keep their overview compact.
  // The actual room, schedule and PIN checks remain in Classroom operations.
  if (setup?.hasAssignedTeacher) return null
  const steps = setup ? [
    { label: 'Create a class', done: setup.hasClass },
    { label: 'Add an eligible teacher', done: setup.hasTeacher },
    { label: 'Assign a teacher', done: setup.hasAssignedTeacher },
  ] : []
  const actions = {
    'create-class': ['Create first class', onCreateClass],
    people: ['Review teachers', onOpenPeople],
    'assign-teacher': ['Assign teacher', () => onOpenClasses?.(setup.targetClassId)],
  }
  const next = setup && actions[setup.next]
  return <section aria-label="First classroom setup" className="institution-guide rounded-xl border border-line bg-white p-4 sm:p-5">
    <h2 className="ui-section-title text-ink">First classroom setup</h2>
      {!setup ? <p role="status" className="mt-3 text-[13px] text-muted">{disabled ? 'Checking classroom setup…' : 'Setup unavailable. Refresh institution records.'}</p> : <>
        <ol className="institution-setup mt-4">
          {steps.map(step => <li key={step.label} className="flex items-center gap-2 text-sm text-ink">
            {step.done ? <CheckCircle2 size={17} className="shrink-0 text-success-strong" aria-hidden="true"/> : <Circle size={17} className="shrink-0 text-muted" aria-hidden="true"/>}
            <span>{step.label}</span><span className="sr-only">{step.done ? 'Verified' : 'To do'}</span>
          </li>)}
        </ol>
        {next?.[1] && <button type="button" disabled={disabled} onClick={next[1]}
          className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white disabled:opacity-50">
          {next[0]} <ArrowRight size={15}/>
        </button>}
        <p className="sr-only">Room connection, schedule, PIN and saved lesson are not verified by this checklist.</p>
      </>}
  </section>
}
