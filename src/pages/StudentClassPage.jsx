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
import WorkspaceShell from '../components/WorkspaceShell'
import { getStudentClass } from '../data/studentExperience'
import { getAssignmentStudentState, getAssignments } from '../lib/localAssignments'

function StudentClassPage() {
  const { classId } = useParams()
  const item = getStudentClass(classId)
  const isLive = item.state === 'live'
  const resources = item.resources.filter((resource) => resource.access !== 'present-only')
  const nearestAssignment = getAssignments(classId)
    .filter((assignment) => !['submitted', 'past'].includes(getAssignmentStudentState(assignment)))
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))[0]

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-[1050px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <Link
          to="/student/classes"
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] text-[10.5px] font-medium text-muted hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          Your classes
        </Link>

        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11.5px] font-medium text-muted">{item.subject}</p>
            <h1 className="mt-0.5 text-[25px] font-semibold tracking-[-0.035em] text-ink sm:text-[28px]">{item.title}</h1>
            <p className="mt-1 text-[10.5px] text-muted">Teacher · {item.teacher}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to={'/student/classes/' + item.id + '/resources'}
              className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control border border-line bg-white px-4 text-[11px] font-semibold text-[#42516A] hover:bg-subtle"
            >
              <FileText size={15.5} strokeWidth={1.8} />
              Materials
            </Link>

            {isLive ? (
              <Link
                to={'/student/classes/' + item.id + '/join'}
                className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-success px-4 text-[11px] font-semibold text-white hover:bg-success-strong"
              >
                <Radio size={15.5} strokeWidth={1.9} />
                Join live class
              </Link>
            ) : null}
          </div>
        </div>

        <section className="mt-5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="flex items-center justify-between gap-3 border-b border-line bg-[#FBFCFE] px-4 py-3">
            <div className="flex items-center gap-2">
              {isLive
                ? <Radio size={16} strokeWidth={1.9} className="text-success" />
                : <Clock3 size={16} strokeWidth={1.8} className="text-brand" />}
              <p className="text-[11px] font-semibold text-ink">{isLive ? 'Live now' : 'Next session'}</p>
            </div>
          </div>
          <div className="p-4">
            <p className="text-[13px] font-semibold text-ink">
              {isLive ? item.liveTopic : item.nextTopic || item.nextLabel}
            </p>
            <p className="mt-1 text-[10.5px] text-muted">
              {isLive ? item.liveStarted : item.nextLabel}
            </p>
          </div>
        </section>

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(300px,.7fr)] lg:items-start">
          <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[13.5px] font-semibold text-ink">Materials</h2>
                <p className="mt-0.5 text-[10px] text-muted">Recently shared in this class.</p>
              </div>
              <Link
                to={'/student/classes/' + item.id + '/resources'}
                className="focus-ring rounded-[7px] px-2 py-1 text-[10.5px] font-semibold text-brand hover:bg-brand-soft"
              >
                View all
              </Link>
            </div>

            <div className="mt-2 divide-y divide-line">
              {resources.slice(0, 4).map((resource) => (
                <Link
                  key={resource.id}
                  to={'/student/resources/' + resource.id}
                  className="focus-ring group flex w-full items-center gap-3 py-3 text-left"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand">
                    <FileText size={16} strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] font-semibold text-ink group-hover:text-brand">{resource.name}</span>
                    <span className="mt-0.5 block text-[10.5px] text-muted">{resource.meta} · {resource.status}</span>
                  </span>
                  {resource.access === 'downloadable'
                    ? <Download size={15} strokeWidth={1.8} className="shrink-0 text-muted" />
                    : <ArrowRight size={15} strokeWidth={1.8} className="shrink-0 text-muted" />}
                </Link>
              ))}
            </div>
          </section>

          <div className="space-y-4">
            {item.announcement ? (
              <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
                <div className="flex items-center gap-2">
                  <Bell size={16} strokeWidth={1.8} className="text-attention" />
                  <h2 className="text-[13px] font-semibold text-ink">Latest announcement</h2>
                </div>
                <p className="mt-3 text-[10.5px] leading-[17px] text-[#42516A]">{item.announcement}</p>
              </section>
            ) : null}

            {nearestAssignment ? (
              <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-attention-soft text-attention">
                    <FileText size={16} strokeWidth={1.8} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-muted">Nearest due</p>
                    <h2 className="mt-1 text-[11.5px] font-semibold text-ink">{nearestAssignment.title}</h2>
                    <p className="mt-1 text-[10px] text-muted">Due {nearestAssignment.dueLabel}</p>
                  </div>
                  <Link
                    to={'/student/assignments/' + nearestAssignment.id}
                    className="focus-ring rounded-[7px] px-2 py-1 text-[10px] font-semibold text-brand hover:bg-brand-soft"
                  >
                    Open
                  </Link>
                </div>
              </section>
            ) : (
              <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
                <div className="flex items-center gap-2">
                  <BookOpen size={16} strokeWidth={1.8} className="text-success" />
                  <h2 className="text-[13px] font-semibold text-ink">You’re caught up</h2>
                </div>
                <p className="mt-2 text-[10.5px] leading-[17px] text-muted">No urgent work is waiting in this class.</p>
              </section>
            )}
          </div>
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default StudentClassPage
