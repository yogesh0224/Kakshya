import {
  ArrowRight,
  Bell,
  BookOpen,
  Clock3,
  Download,
  FileText,
  Radio,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import StudentShell from '../components/StudentShell'
import { getStudentClass, studentExperience } from '../data/studentExperience'
import { getAssignmentStudentState, getAssignments } from '../lib/localAssignments'

function StudentClassPage() {
  const { classId } = useParams()
  const item = getStudentClass(classId)
  const isLive = item.state === 'live'
  const nearestAssignment = getAssignments(classId)
    .filter((assignment) => !['submitted', 'past'].includes(getAssignmentStudentState(assignment)))
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))[0]

  return (
    <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
      <div className="mx-auto max-w-[940px] px-4 pb-8 pt-5 sm:px-5 lg:px-7 lg:pt-7">
        <Link
          to="/student/classes"
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] text-[10px] font-medium text-muted hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          Classes
        </Link>

        <div className="mt-3">
          <p className="text-[10.5px] font-medium text-muted">{item.subject}</p>
          <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-[27px] font-semibold tracking-[-0.035em] text-ink">{item.title}</h1>
              <p className="mt-1 text-[10.5px] text-muted">Teacher · {item.teacher}</p>
            </div>

            {isLive ? (
              <Link
                to={'/student/classes/' + item.id + '/join'}
                className="focus-ring inline-flex h-11 items-center justify-center gap-2 rounded-control bg-success px-5 text-[12px] font-semibold text-white shadow-start hover:bg-success-strong"
              >
                <Radio size={16} strokeWidth={1.9} aria-hidden="true" />
                Join live class
              </Link>
            ) : null}
          </div>
        </div>

        <section className={
          'mt-5 rounded-panel border p-4 shadow-panel sm:p-5 ' +
          (isLive ? 'border-success/25 bg-success-soft' : 'border-line bg-surface')
        }>
          <div className="flex items-start gap-3">
            <span className={
              'grid h-10 w-10 shrink-0 place-items-center rounded-control ' +
              (isLive ? 'bg-success text-white' : 'bg-brand-soft text-brand')
            }>
              {isLive ? <Radio size={18} strokeWidth={1.9} /> : <Clock3 size={18} strokeWidth={1.8} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={'text-[9.5px] font-semibold uppercase tracking-[0.05em] ' + (isLive ? 'text-success-strong' : 'text-muted')}>
                {isLive ? 'Live now' : 'Next session'}
              </p>
              <p className="mt-1 text-[13px] font-semibold text-ink">
                {isLive ? item.liveTopic : item.nextTopic || item.nextLabel}
              </p>
              <p className="mt-1 text-[10px] text-muted">
                {isLive ? item.liveStarted : item.nextLabel}
              </p>
            </div>
          </div>
        </section>

        {item.announcement ? (
          <section className="mt-4 rounded-panel border border-line bg-surface p-4 shadow-panel">
            <div className="flex items-center gap-2">
              <Bell size={16} strokeWidth={1.8} className="text-attention" aria-hidden="true" />
              <h2 className="text-[13px] font-semibold text-ink">Latest announcement</h2>
            </div>
            <p className="mt-3 text-[10.5px] leading-[17px] text-[#42516A]">{item.announcement}</p>
          </section>
        ) : null}

        <section className="mt-4 rounded-panel border border-line bg-surface p-4 shadow-panel">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[13px] font-semibold text-ink">Recent resources</h2>
              <p className="mt-0.5 text-[9.5px] text-muted">Material your teacher has shared with this class.</p>
            </div>
            <Link
              to={'/student/classes/' + item.id + '/resources'}
              className="focus-ring shrink-0 rounded-[7px] px-2 py-1 text-[9.5px] font-semibold text-brand hover:bg-brand-soft"
            >
              View all
            </Link>
          </div>

          <div className="mt-2 divide-y divide-line">
            {item.resources.filter((resource) => resource.access !== 'present-only').map((resource) => (
              <Link
                key={resource.id}
                to={'/student/resources/' + resource.id}
                className="focus-ring flex w-full items-center gap-3 py-3 text-left"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                  <FileText size={16} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[10.8px] font-semibold text-ink">{resource.name}</span>
                  <span className="mt-0.5 block text-[9px] text-muted">{resource.meta} · {resource.status}</span>
                </span>
                {resource.access === 'downloadable' ? (
                  <Download size={15} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden="true" />
                ) : (
                  <ArrowRight size={15} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden="true" />
                )}
              </Link>
            ))}
          </div>
        </section>

        {nearestAssignment ? (
          <section className="mt-4 rounded-panel border border-line bg-surface p-4 shadow-panel">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-attention-soft text-attention">
                <FileText size={16} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.04em] text-muted">Nearest due</p>
                <h2 className="mt-1 text-[12px] font-semibold text-ink">{nearestAssignment.title}</h2>
                <p className="mt-1 text-[9.5px] text-muted">Due {nearestAssignment.dueLabel} · {getAssignmentStudentState(nearestAssignment) === 'draft' ? 'Draft saved' : 'Not submitted'}</p>
              </div>
              <Link
                to={'/student/assignments/' + nearestAssignment.id}
                className="focus-ring rounded-[7px] px-2 py-1 text-[10px] font-semibold text-brand hover:bg-brand-soft"
              >
                Open
              </Link>
            </div>
          </section>
        ) : null}
      </div>
    </StudentShell>
  )
}

export default StudentClassPage
