/**
 * @deprecated ARCHIVED DEMO-ERA UI
 * This legacy assignment submission view is unrouted and retired.
 * Active route: /student/assignments/:assignmentId -> RetiredAssignmentsPage.jsx
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Paperclip,
  Send,
  Upload,
  X,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import StudentShell from '../components/StudentShell'
import { getStudentClass, studentExperience } from '../data/studentExperience'
import {
  getAssignment,
  getStudentSubmission,
  saveStudentDraft,
  submitStudentAssignment,
} from '../lib/localAssignments'

function StudentAssignmentSubmissionPage() {
  const { assignmentId } = useParams()
  const assignment = getAssignment(assignmentId)
  const fileInputRef = useRef(null)
  const initialSubmission = assignment ? getStudentSubmission(assignment.id) : null
  const [text, setText] = useState(initialSubmission?.text || '')
  const [files, setFiles] = useState(initialSubmission?.files || [])
  const [state, setState] = useState(initialSubmission?.state || 'not-started')
  const [submittedAt, setSubmittedAt] = useState(initialSubmission?.submittedAt || null)

  const classItem = useMemo(
    () => (assignment ? getStudentClass(assignment.classId) : null),
    [assignment?.classId],
  )

  useEffect(() => {
    if (!assignment || state === 'submitted') return

    const timer = window.setTimeout(() => {
      if (!text.trim() && !files.length) return
      const draft = saveStudentDraft(assignment.id, { text, files })
      setState(draft.state)
    }, 350)

    return () => window.clearTimeout(timer)
  }, [assignment, text, files, state])

  if (!assignment || !classItem) {
    return (
      <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
        <div className="mx-auto max-w-[720px] px-4 py-10 text-center">
          <FileText size={24} strokeWidth={1.7} className="mx-auto text-muted" />
          <h1 className="mt-2 text-[16px] font-semibold text-ink">Assignment not found</h1>
          <Link to="/student/assignments" className="focus-ring mt-3 inline-block rounded-[7px] px-2 py-1 text-[10px] font-semibold text-brand">
            Back to Tasks
          </Link>
        </div>
      </StudentShell>
    )
  }

  const referencedResources = classItem.resources.filter((resource) => assignment.resourceRefs.includes(resource.id))
  const submitted = state === 'submitted'

  function handleFiles(event) {
    const selected = Array.from(event.target.files || []).map((file) => ({
      id: 'file-' + Date.now() + '-' + file.name,
      name: file.name,
      size: file.size,
      type: file.type || 'file',
      status: 'uploaded',
    }))

    if (!selected.length) return
    setFiles((current) => [...current, ...selected])
    event.target.value = ''
  }

  function removeFile(fileId) {
    setFiles((current) => current.filter((file) => file.id !== fileId))
  }

  function submit() {
    const next = submitStudentAssignment(assignment.id)
    setState(next.state)
    setSubmittedAt(next.submittedAt)
  }

  return (
    <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
      <div className="mx-auto max-w-[820px] px-4 pb-8 pt-5 sm:px-5 lg:px-7 lg:pt-7">
        <Link
          to="/student/assignments"
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] text-[10px] font-medium text-muted hover:text-brand"
        >
          <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
          <span>Tasks</span>
        </Link>

        <div className="mt-3">
          <p className="text-[10px] font-medium text-muted">{classItem.title}</p>
          <h1 className="mt-1 text-[24px] font-semibold tracking-[-0.03em] text-ink">{assignment.title}</h1>
          <p className="mt-1 text-[10px] text-muted">Due {assignment.dueLabel}</p>
        </div>

        {submitted ? (
          <div role="status" className="mt-4 flex items-start gap-3 rounded-row border border-success/25 bg-success-soft p-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-success text-white">
              <CheckCircle2 size={17} strokeWidth={2} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11.5px] font-semibold text-success-strong">Assignment submitted</p>
              <p className="mt-0.5 text-[9.5px] leading-[15px] text-[#426A55]">
                Your response is saved{submittedAt ? ' · submitted ' + new Date(submittedAt).toLocaleString() : ''}.
              </p>
            </div>
          </div>
        ) : state === 'draft' ? (
          <div role="status" className="mt-4 rounded-control border border-brand/20 bg-brand-soft px-3 py-2.5 text-[9.5px] text-brand">
            Draft saved on this device.
          </div>
        ) : null}

        <section className="mt-4 rounded-panel border border-line bg-surface p-4 shadow-panel">
          <h2 className="text-[13px] font-semibold text-ink">Instructions</h2>
          <p className="mt-2 whitespace-pre-line text-[10.5px] leading-[17px] text-[#42516A]">{assignment.instructions}</p>

          {referencedResources.length ? (
            <div className="mt-4 border-t border-line pt-3">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.04em] text-muted">Reference material</p>
              <div className="mt-2 space-y-2">
                {referencedResources.map((resource) => (
                  <button
                    key={resource.id}
                    type="button"
                    className="focus-ring flex w-full items-center gap-3 rounded-control border border-line px-3 py-2.5 text-left hover:bg-subtle"
                  >
                    <span className="grid h-8 w-8 place-items-center rounded-control bg-brand-soft text-brand">
                      <FileText size={14} strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-semibold text-ink">{resource.name}</span>
                      <span className="mt-0.5 block text-[8.8px] text-muted">{resource.meta}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <section className="mt-4 rounded-panel border border-line bg-surface p-4 shadow-panel">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[13px] font-semibold text-ink">Your response</h2>
              <p className="mt-0.5 text-[9.5px] text-muted">Text and uploads are saved as a draft before final submission.</p>
            </div>
            <Paperclip size={16} strokeWidth={1.8} className="text-brand" aria-hidden="true" />
          </div>

          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            disabled={submitted}
            rows={7}
            placeholder="Write your response here…"
            className="focus-ring mt-3 w-full resize-none rounded-control border border-line px-3 py-2.5 text-[10.5px] leading-[17px] outline-none placeholder:text-muted disabled:bg-subtle disabled:text-muted"
          />

          <div className="mt-3">
            <input ref={fileInputRef} type="file" multiple onChange={handleFiles} className="hidden" disabled={submitted} />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={submitted}
              className="focus-ring inline-flex h-9 items-center gap-2 rounded-control border border-line px-3 text-[10px] font-semibold text-brand hover:bg-subtle disabled:cursor-not-allowed disabled:text-muted"
            >
              <Upload size={14} strokeWidth={1.8} aria-hidden="true" />
              Add file
            </button>
            <p className="mt-1.5 text-[8.5px] text-muted">Adding a file does not submit the assignment.</p>
          </div>

          {files.length ? (
            <div className="mt-3 space-y-2">
              {files.map((file) => (
                <div key={file.id} className="flex items-center gap-3 rounded-control bg-[#F8FAFD] px-3 py-2.5">
                  <FileText size={15} strokeWidth={1.8} className="shrink-0 text-brand" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[9.8px] font-semibold text-ink">{file.name}</p>
                    <p className="mt-0.5 text-[8.3px] text-success-strong">Uploaded · ready to submit</p>
                  </div>
                  {!submitted ? (
                    <button type="button" onClick={() => removeFile(file.id)} aria-label={'Remove ' + file.name} className="focus-ring grid h-8 w-8 place-items-center rounded-[7px] text-muted hover:bg-subtle">
                      <X size={14} strokeWidth={1.8} />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {!submitted ? (
            <button
              type="button"
              onClick={submit}
              disabled={!text.trim() && !files.length}
              className="focus-ring mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-brand text-[11.5px] font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-[#E4E7EC] disabled:text-muted"
            >
              <Send size={15} strokeWidth={1.9} aria-hidden="true" />
              Submit assignment
            </button>
          ) : null}
        </section>
      </div>
    </StudentShell>
  )
}

export default StudentAssignmentSubmissionPage
