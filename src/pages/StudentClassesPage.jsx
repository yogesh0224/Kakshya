import {
  BookOpen,
  ChevronRight,
  Clock3,
  FileText,
  Radio,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { ClassroomLoadNotice } from '../components/ClassroomLoadNotice'
import { useClassroomDirectory } from '../lib/useClassroomDirectory'
import { getStudentClasses } from '../data/studentExperience'

const stateOrder = { live: 0, upcoming: 1, recent: 2, noSchedule: 3 }

function StudentClassesPage() {
  const directory = useClassroomDirectory()
  const classes = [...getStudentClasses()].sort(
    (a, b) => (stateOrder[a.state] ?? 4) - (stateOrder[b.state] ?? 4),
  )

  return (
    <WorkspaceShell>
      <div className="app-page-enter ui-container-standard ui-page">
        <ClassroomLoadNotice directory={directory} />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[12.5px] font-medium leading-4 text-muted">Learning</p>
            <h1 className="mt-0.5 text-[25px] font-semibold leading-[31px] tracking-[-0.035em] text-ink">
              Your classes
            </h1>
            <p className="mt-0.5 text-[13.5px] leading-5 text-muted">
              Join live sessions, open materials and keep up with what is next.
            </p>
          </div>

          <Link
            to="/join"
            className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-brand px-4 text-[12.5px] font-semibold text-white hover:bg-brand-strong"
          >
            <BookOpen size={15.5} strokeWidth={1.8} />
            Join another class
          </Link>
        </div>

        {classes.length ? (
          <section className="mt-5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
            <div className="divide-y divide-line">
              {classes.map((item) => {
                const resources = (item.resources || []).filter((resource) => resource.access !== 'present-only')
                return (
                  <div
                    key={item.id}
                    className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_220px_auto] sm:items-center"
                  >
                    <Link
                      to={'/student/classes/' + item.id}
                      className="focus-ring group flex min-w-0 items-center gap-3 rounded-[8px]"
                    >
                      <span
                        className={
                          'grid h-11 w-11 shrink-0 place-items-center rounded-[10px] ' +
                          (item.state === 'live'
                            ? 'bg-success-soft text-success'
                            : 'bg-brand-soft text-brand')
                        }
                      >
                        {item.state === 'live'
                          ? <Radio size={19} strokeWidth={1.9} />
                          : <BookOpen size={19} strokeWidth={1.8} />}
                      </span>

                      <span className="min-w-0">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-[14px] font-semibold text-ink group-hover:text-brand">{item.title}</span>
                          {item.state === 'live' ? (
                            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[12px] font-semibold text-success-strong">Live</span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block truncate text-[12px] text-muted">{item.subject}</span>
                      </span>
                    </Link>

                    <div className="ml-[56px] min-w-0 sm:ml-0">
                      <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#42516A]">
                        <Clock3 size={13} strokeWidth={1.8} />
                        {item.state === 'live'
                          ? item.liveTopic + ' · ' + item.liveStarted
                          : item.nextLabel || 'No upcoming session'}
                      </p>
                      <Link
                        to={'/student/classes/' + item.id + '/resources'}
                        className="focus-ring mt-1 flex items-center gap-1.5 rounded-[5px] text-[12px] font-semibold text-brand hover:underline"
                      >
                        <FileText size={12.5} strokeWidth={1.8} />
                        {resources.length} {resources.length === 1 ? 'material' : 'materials'}
                      </Link>
                    </div>

                    <Link
                      to={'/student/classes/' + item.id}
                      aria-label={'Open ' + item.title}
                      className="focus-ring ml-[56px] inline-grid h-8 w-8 place-items-center rounded-[8px] text-muted hover:bg-subtle hover:text-brand sm:ml-0"
                    >
                      <ChevronRight size={16} strokeWidth={1.8} />
                    </Link>
                  </div>
                )
              })}
            </div>
          </section>
        ) : directory.status === 'loading' ? (
          <div role="status" className="mt-5 rounded-panel border border-line bg-surface px-5 py-10 text-center text-[13px] text-muted shadow-panel">
            Fetching your joined classes…
          </div>
        ) : (
          <div className="mt-5 rounded-panel border border-line bg-surface px-5 py-10 text-center shadow-panel">
            <BookOpen size={25} strokeWidth={1.7} className="mx-auto text-muted" />
            <p className="mt-2 text-[13px] font-semibold text-ink">No learning classes yet</p>
            <p className="mx-auto mt-1 max-w-[380px] text-[12px] leading-5 text-muted">
              Join with a class code or invitation link. Your classes will appear here.
            </p>
            <Link
              to="/join"
              className="focus-ring mt-4 inline-flex h-9 items-center rounded-control bg-brand px-4 text-[12px] font-semibold text-white hover:bg-brand-strong"
            >
              Join a class
            </Link>
          </div>
        )}
      </div>
    </WorkspaceShell>
  )
}

export default StudentClassesPage
