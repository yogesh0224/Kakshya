/**
 * @deprecated ARCHIVED DEMO-ERA UI
 * This legacy assignment view is unrouted and retired in the Django-backed Kakshya stack.
 * Active route: /classes/:classId/assignments -> RetiredAssignmentsPage.jsx
 */
import { useMemo, useState } from 'react'
import {
  CalendarClock,
  Check,
  FileText,
  Plus,
  UsersRound,
  X,
} from 'lucide-react'
import { useParams } from 'react-router-dom'
import AppShell from '../components/AppShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { teacherHome } from '../data/teacherHome'
import { createAssignment, getAssignments } from '../lib/localAssignments'
import { resolveClassWorkspace } from '../lib/classWorkspace'

function formatDueLabel(value) {
  if (!value) return 'No due date'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function AssignmentRow({ assignment, studentCount }) {
  const submitted = assignment.submissionSummary?.submitted || 0
  const pending = Math.max(
    assignment.submissionSummary?.pending ?? studentCount - submitted,
    0,
  )

  return (
    <article className="rounded-row border border-line bg-surface p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[13px] font-semibold text-ink">{assignment.title}</h3>
            <span className={
              'rounded-full px-2 py-1 text-[8.5px] font-semibold ' +
              (assignment.status === 'closed'
                ? 'bg-[#F2F4F7] text-muted'
                : 'bg-success-soft text-success-strong')
            }>
              {assignment.status === 'closed' ? 'Closed' : 'Published'}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-[10px] leading-[16px] text-muted">{assignment.instructions}</p>
        </div>

        <button
          type="button"
          className="focus-ring shrink-0 rounded-[7px] px-2 py-1 text-[9.5px] font-semibold text-brand hover:bg-brand-soft"
        >
          Open
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-[9.5px] text-[#42516A]">
        <span className="inline-flex items-center gap-1.5">
          <CalendarClock size={13} strokeWidth={1.8} aria-hidden="true" />
          Due {assignment.dueLabel || formatDueLabel(assignment.dueAt)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Check size={13} strokeWidth={1.9} className="text-success" aria-hidden="true" />
          {submitted} submitted
        </span>
        <span className="inline-flex items-center gap-1.5">
          <UsersRound size={13} strokeWidth={1.8} aria-hidden="true" />
          {pending} pending
        </span>
      </div>
    </article>
  )
}

function CreateAssignmentModal({ open, item, onClose, onCreated }) {
  const [title, setTitle] = useState('')
  const [instructions, setInstructions] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [resourceRefs, setResourceRefs] = useState([])

  if (!open) return null

  function toggleResource(resourceId) {
    setResourceRefs((current) =>
      current.includes(resourceId)
        ? current.filter((id) => id !== resourceId)
        : [...current, resourceId],
    )
  }

  function create() {
    if (!title.trim() || !instructions.trim() || !dueAt) return

    const assignment = createAssignment({
      classId: item.id,
      title,
      instructions,
      dueAt,
      dueLabel: formatDueLabel(dueAt),
      resourceRefs,
      studentCount: item.students,
    })

    onCreated(assignment)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-[#0D1730]/40 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-assignment-title"
        className="max-h-[90vh] w-full max-w-[620px] overflow-y-auto rounded-panel border border-line bg-surface p-4 shadow-[0_24px_70px_rgba(13,23,48,0.2)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[9px] font-semibold uppercase tracking-[0.05em] text-muted">Class assignment</p>
            <h2 id="create-assignment-title" className="mt-1 text-[19px] font-semibold text-ink">Create assignment</h2>
            <p className="mt-1 text-[10px] text-muted">Keep it lightweight: instructions, due time and the material students need.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close create assignment" className="focus-ring grid h-9 w-9 place-items-center rounded-control text-muted hover:bg-subtle">
            <X size={17} strokeWidth={1.8} />
          </button>
        </div>

        <div className="mt-4">
          <label htmlFor="assignment-title" className="mb-1.5 block text-[10.5px] font-semibold text-ink">Title</label>
          <input
            id="assignment-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Normalization Practice"
            className="focus-ring h-10 w-full rounded-control border border-line px-3 text-[11px] outline-none placeholder:text-muted"
            autoFocus
          />
        </div>

        <div className="mt-3">
          <label htmlFor="assignment-instructions" className="mb-1.5 block text-[10.5px] font-semibold text-ink">Instructions</label>
          <textarea
            id="assignment-instructions"
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            rows={5}
            placeholder="Tell students exactly what to submit."
            className="focus-ring w-full resize-none rounded-control border border-line px-3 py-2.5 text-[11px] leading-[17px] outline-none placeholder:text-muted"
          />
        </div>

        <div className="mt-3">
          <label htmlFor="assignment-due" className="mb-1.5 block text-[10.5px] font-semibold text-ink">Due date and time</label>
          <input
            id="assignment-due"
            type="datetime-local"
            value={dueAt}
            onChange={(event) => setDueAt(event.target.value)}
            className="focus-ring h-10 w-full rounded-control border border-line px-3 text-[10.5px] text-[#42516A] outline-none"
          />
        </div>

        {item.resources?.length ? (
          <fieldset className="mt-4">
            <legend className="text-[10.5px] font-semibold text-ink">Reference material <span className="font-normal text-muted">(optional)</span></legend>
            <div className="mt-2 space-y-2">
              {item.resources.map((resource) => {
                const checked = resourceRefs.includes(resource.id)
                return (
                  <button
                    key={resource.id}
                    type="button"
                    onClick={() => toggleResource(resource.id)}
                    aria-pressed={checked}
                    className={
                      'focus-ring flex w-full items-center gap-3 rounded-control border px-3 py-2.5 text-left ' +
                      (checked ? 'border-brand/30 bg-brand-soft' : 'border-line hover:bg-subtle')
                    }
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                      <FileText size={14} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[10px] font-medium text-ink">{resource.name}</span>
                    <span className={
                      'grid h-5 w-5 place-items-center rounded-[5px] border ' +
                      (checked ? 'border-brand bg-brand text-white' : 'border-line-strong text-transparent')
                    }>
                      <Check size={12} strokeWidth={2} aria-hidden="true" />
                    </span>
                  </button>
                )
              })}
            </div>
          </fieldset>
        ) : null}

        <div className="mt-5 grid grid-cols-[1fr_120px] gap-2">
          <button
            type="button"
            onClick={create}
            disabled={!title.trim() || !instructions.trim() || !dueAt}
            className="focus-ring h-10 rounded-control bg-brand text-[11px] font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-[#E4E7EC] disabled:text-muted"
          >
            Publish assignment
          </button>
          <button type="button" onClick={onClose} className="focus-ring h-10 rounded-control border border-line text-[11px] font-semibold text-[#42516A] hover:bg-subtle">
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

function ClassAssignmentsPage() {
  const { classId } = useParams()
  const item = resolveClassWorkspace(classId)
  const [assignments, setAssignments] = useState(() => getAssignments(classId))
  const [createOpen, setCreateOpen] = useState(false)

  const ordered = useMemo(
    () => [...assignments].sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt)),
    [assignments],
  )

  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      <ClassWorkspaceHeader item={item} />

      <div className="mx-auto max-w-[1180px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[21px] font-semibold tracking-[-0.025em] text-ink">Assignments</h2>
            <p className="mt-0.5 text-[11px] text-muted">Create lightweight work and see submission progress without leaving the class.</p>
          </div>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-brand px-4 text-[11.5px] font-semibold text-white shadow-[0_5px_14px_rgba(21,94,239,0.14)] hover:bg-brand-strong"
          >
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            Create Assignment
          </button>
        </div>

        {ordered.length ? (
          <div className="mt-4 space-y-2.5">
            {ordered.map((assignment) => (
              <AssignmentRow key={assignment.id} assignment={assignment} studentCount={item.students} />
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-panel border border-dashed border-line-strong bg-surface px-5 py-10 text-center">
            <FileText size={24} strokeWidth={1.7} className="mx-auto text-muted" aria-hidden="true" />
            <h3 className="mt-2 text-[12px] font-semibold text-ink">No assignments yet</h3>
            <p className="mt-1 text-[10px] text-muted">Create the first assignment when students need something to complete after class.</p>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="focus-ring mt-3 h-9 rounded-control bg-brand px-4 text-[10px] font-semibold text-white hover:bg-brand-strong"
            >
              Create assignment
            </button>
          </div>
        )}
      </div>

      <CreateAssignmentModal
        open={createOpen}
        item={item}
        onClose={() => setCreateOpen(false)}
        onCreated={(assignment) => setAssignments((current) => [assignment, ...current])}
      />
    </AppShell>
  )
}

export default ClassAssignmentsPage
