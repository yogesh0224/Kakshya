import {
  BookOpen,
  ChevronRight,
  Clock3,
  Radio,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import StudentShell from '../components/StudentShell'
import { getStudentClasses, studentExperience } from '../data/studentExperience'

const stateOrder = { live: 0, upcoming: 1, recent: 2 }

function StudentClassesPage() {
  const classes = [...getStudentClasses()].sort((a, b) => stateOrder[a.state] - stateOrder[b.state])

  return (
    <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
      <div className="mx-auto max-w-[900px] px-4 pb-8 pt-5 sm:px-5 lg:px-7 lg:pt-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10.5px] font-medium text-muted">Learning spaces</p>
            <h1 className="mt-0.5 text-[26px] font-semibold tracking-[-0.035em] text-ink sm:text-[30px]">Classes</h1>
            <p className="mt-1 text-[11px] text-muted">Live, upcoming and recent classes in one simple list.</p>
          </div>
          <Link
            to="/join"
            className="focus-ring inline-flex h-10 items-center justify-center rounded-control border border-brand/20 bg-brand-soft/40 px-4 text-[11px] font-semibold text-brand hover:bg-brand-soft"
          >
            Join with code
          </Link>
        </div>

        {classes.length ? (
          <div className="mt-5 space-y-2.5">
            {classes.map((item) => (
            <Link
              key={item.id}
              to={'/student/classes/' + item.id}
              className="focus-ring flex items-center gap-3 rounded-row border border-line bg-surface p-3.5 shadow-panel hover:border-brand/20 hover:bg-subtle"
            >
              <span className={
                'grid h-11 w-11 shrink-0 place-items-center rounded-control ' +
                (item.state === 'live' ? 'bg-success-soft text-success' : 'bg-brand-soft text-brand')
              }>
                {item.state === 'live' ? <Radio size={19} strokeWidth={1.9} /> : <BookOpen size={19} strokeWidth={1.8} />}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[12px] font-semibold text-ink">{item.title}</p>
                  {item.state === 'live' ? (
                    <span className="rounded-full bg-success px-2 py-0.5 text-[8px] font-semibold text-white">LIVE</span>
                  ) : null}
                </div>
                <p className="mt-0.5 text-[9.8px] text-muted">{item.teacher}</p>
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-[9.5px] text-[#42516A]">
                  <Clock3 size={12.5} strokeWidth={1.8} aria-hidden="true" />
                  {item.state === 'live' ? item.liveTopic + ' · ' + item.liveStarted : item.nextLabel}
                </p>
              </div>

              <ChevronRight size={17} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden="true" />
            </Link>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-row border border-dashed border-line-strong bg-surface px-5 py-10 text-center">
            <BookOpen size={25} strokeWidth={1.7} className="mx-auto text-muted" aria-hidden="true" />
            <p className="mt-2 text-[12px] font-semibold text-ink">No classes assigned yet</p>
            <p className="mx-auto mt-1 max-w-[380px] text-[10px] leading-4 text-muted">
              Ask your teacher to add you to a class. It will appear here automatically.
            </p>
          </div>
        )}
      </div>
    </StudentShell>
  )
}

export default StudentClassesPage
