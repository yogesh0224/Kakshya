/**
 * @deprecated ARCHIVED DEMO-ERA UI
 * This legacy student assignment list is unrouted and retired.
 * Active route: /student/assignments -> RetiredAssignmentsPage.jsx
 */
import {
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  FileText,
  PencilLine,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import StudentShell from '../components/StudentShell'
import { getStudentClasses, studentExperience } from '../data/studentExperience'
import { getAssignmentStudentState, getAssignments } from '../lib/localAssignments'

const stateCopy = {
  'not-started': { label: 'Not started', tone: 'bg-attention-soft text-attention-strong' },
  draft: { label: 'Draft saved', tone: 'bg-brand-soft text-brand' },
  submitted: { label: 'Submitted', tone: 'bg-success-soft text-success-strong' },
  past: { label: 'Past due', tone: 'bg-danger-soft text-danger' },
}

function classNameFor(classId, classes) {
  return classes.find((item) => item.id === classId)?.title || 'Class'
}

function AssignmentCard({ assignment, classes }) {
  const state = getAssignmentStudentState(assignment)
  const copy = stateCopy[state] || stateCopy['not-started']

  return (
    <Link
      to={'/student/assignments/' + assignment.id}
      className="focus-ring flex items-center gap-3 rounded-row border border-line bg-surface p-3.5 shadow-panel hover:border-brand/20 hover:bg-subtle"
    >
      <span className={
        'grid h-10 w-10 shrink-0 place-items-center rounded-control ' +
        (state === 'submitted' ? 'bg-success-soft text-success' : state === 'draft' ? 'bg-brand-soft text-brand' : 'bg-attention-soft text-attention')
      }>
        {state === 'submitted' ? <CheckCircle2 size={18} strokeWidth={1.9} /> : state === 'draft' ? <PencilLine size={18} strokeWidth={1.8} /> : <FileText size={18} strokeWidth={1.8} />}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate text-[11.5px] font-semibold text-ink">{assignment.title}</span>
          <span className={'rounded-full px-2 py-1 text-[8px] font-semibold ' + copy.tone}>{copy.label}</span>
        </span>
        <span className="mt-0.5 block text-[9.5px] text-muted">{classNameFor(assignment.classId, classes)}</span>
        <span className="mt-1.5 inline-flex items-center gap-1.5 text-[9px] text-[#42516A]">
          <CalendarClock size={12.5} strokeWidth={1.8} aria-hidden="true" />
          Due {assignment.dueLabel}
        </span>
      </span>

      <ChevronRight size={16} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden="true" />
    </Link>
  )
}

function StudentAssignmentsPage() {
  const classes = getStudentClasses()
  const classIds = new Set(classes.map((item) => item.id))
  const assignments = getAssignments().filter((assignment) => classIds.has(assignment.classId))
  const grouped = assignments.reduce(
    (groups, assignment) => {
      const state = getAssignmentStudentState(assignment)
      if (state === 'submitted' || state === 'past' || assignment.status === 'closed') {
        groups.submitted.push(assignment)
      } else {
        const due = new Date(assignment.dueAt).getTime()
        const soon = Number.isFinite(due) && due - Date.now() <= 36 * 60 * 60 * 1000
        if (soon) groups.dueSoon.push(assignment)
        else groups.active.push(assignment)
      }
      return groups
    },
    { dueSoon: [], active: [], submitted: [] },
  )

  const sections = [
    ['Due soon', 'Finish these first.', grouped.dueSoon],
    ['Active', 'Assignments you can work on now.', grouped.active],
    ['Submitted & past', 'Completed work and older assignments.', grouped.submitted],
  ]

  return (
    <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
      <div className="mx-auto max-w-[860px] px-4 pb-8 pt-5 sm:px-5 lg:px-7 lg:pt-7">
        <div>
          <p className="text-[10.5px] font-medium text-muted">Your work</p>
          <h1 className="mt-0.5 text-[26px] font-semibold tracking-[-0.035em] text-ink sm:text-[30px]">Tasks</h1>
          <p className="mt-1 text-[11px] text-muted">Due soon, active and submitted work in one place.</p>
        </div>

        <div className="mt-5 space-y-5">
          {sections.map(([title, subtitle, items]) => (
            <section key={title}>
              <div className="mb-2.5">
                <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
                <p className="mt-0.5 text-[9.5px] text-muted">{subtitle}</p>
              </div>

              {items.length ? (
                <div className="space-y-2">
                  {items.map((assignment) => (
                    <AssignmentCard key={assignment.id} assignment={assignment} classes={classes} />
                  ))}
                </div>
              ) : (
                <div className="rounded-row border border-dashed border-line-strong bg-surface px-4 py-5 text-center">
                  <p className="text-[9.5px] text-muted">Nothing here right now.</p>
                </div>
              )}
            </section>
          ))}
        </div>
      </div>
    </StudentShell>
  )
}

export default StudentAssignmentsPage
