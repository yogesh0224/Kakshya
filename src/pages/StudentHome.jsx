import {
  ArrowRight,
  BookOpen,
  Clock3,
  FileText,
  Radio,
  RotateCcw,
  UsersRound,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import StudentShell from '../components/StudentShell'
import { getStudentClasses, studentExperience } from '../data/studentExperience'
import { getAssignmentStudentState, getAssignments } from '../lib/localAssignments'
import { getClassMemories, getMemoryTraceItems, getReadableMemoryTitle, subscribeToClassMemories } from '../lib/localSessions'
import { readStudyProgress, resumeMemoryPath } from '../lib/studentStudyProgress'

function StudentHome() {
  const [, setMemoryRevision] = useState(0)
  useEffect(() => subscribeToClassMemories(() => setMemoryRevision((value) => value + 1)), [])
  const classes = getStudentClasses()
  const continueLesson = classes.map((classItem) => {
    const progress = readStudyProgress(classItem.id)
    const memory = progress && getClassMemories(classItem.id).find(
      (candidate) => candidate.id === progress.sessionId && getMemoryTraceItems(candidate).length > 0,
    )
    return memory ? { classItem, progress, memory } : null
  }).filter(Boolean).sort((a, b) => b.progress.viewedAt - a.progress.viewedAt)[0] || null
  const classIds = new Set(classes.map((item) => item.id))
  const liveClass = classes.find((item) => item.state === 'live')
  const upcoming = classes.find((item) => item.state === 'upcoming')
  const dueAssignment = getAssignments()
    .filter((assignment) => classIds.has(assignment.classId))
    .filter((assignment) => !['submitted', 'past'].includes(getAssignmentStudentState(assignment)))
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))[0]
  const dueClass = dueAssignment
    ? classes.find((item) => item.id === dueAssignment.classId)
    : null
  const announcementUpdates = classes
    .filter((item) => item.announcement)
    .slice(0, 3)
    .map((item) => ({
      id: 'announcement-' + item.id,
      label: 'Announcement',
      title: item.announcement,
      className: item.title,
      time: 'Latest',
    }))
  const allowedClassTitles = new Set(classes.map((item) => item.title))
  const seededRecent = studentExperience.recent.filter((item) => allowedClassTitles.has(item.className))
  const recentUpdates = announcementUpdates.length ? announcementUpdates : seededRecent

  return (
    <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
      <div className="mx-auto max-w-[980px] px-4 pb-8 pt-5 sm:px-5 lg:px-7 lg:pt-7">
        <div>
          <p className="text-[10.5px] font-medium text-muted">Your day</p>
          <h1 className="mt-0.5 text-[26px] font-semibold tracking-[-0.035em] text-ink sm:text-[30px]">
            What’s happening now
          </h1>
          <p className="mt-1 text-[11px] leading-5 text-muted">Live class first, then what comes next.</p>
        </div>

        {liveClass ? (
          <section className="mt-5 overflow-hidden rounded-panel border border-success/25 bg-surface shadow-panel">
            <div className="flex items-center justify-between gap-3 border-b border-success/20 bg-success-soft px-4 py-3">
              <div className="flex items-center gap-2">
                <Radio size={17} strokeWidth={1.9} className="text-success" aria-hidden="true" />
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-success-strong">Live now</p>
              </div>
              <span className="rounded-full bg-success px-2.5 py-1 text-[9px] font-semibold text-white">In progress</span>
            </div>

            <div className="p-4 sm:p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">{liveClass.title}</h2>
                  <p className="mt-1 text-[11px] text-[#42516A]">{liveClass.subject}</p>
                  <p className="mt-2 text-[10px] text-muted">
                    {liveClass.teacher} · {liveClass.liveTopic} · {liveClass.liveStarted}
                  </p>
                </div>

                <Link
                  to={'/student/classes/' + liveClass.id + '/join'}
                  className="focus-ring inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-control bg-success px-5 text-[12px] font-semibold text-white shadow-start hover:bg-success-strong"
                >
                  Join live class
                  <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>
        ) : null}

        {upcoming ? (
          <section className="mt-4 rounded-panel border border-line bg-surface p-4 shadow-panel sm:p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                <Clock3 size={18} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.05em] text-muted">Up next</p>
                <h2 className="mt-1 text-[15px] font-semibold text-ink">{upcoming.title}</h2>
                <p className="mt-1 text-[10px] text-muted">{upcoming.nextLabel} · {upcoming.nextTopic}</p>
              </div>
              <Link
                to={'/student/classes/' + upcoming.id}
                className="focus-ring rounded-[7px] px-2 py-1 text-[10px] font-semibold text-brand hover:bg-brand-soft"
              >
                Open
              </Link>
            </div>
          </section>
        ) : null}

        {continueLesson ? (
          <section aria-label="Continue learning" className="mt-5 rounded-panel border border-brand/20 bg-white p-4 shadow-panel sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-5">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
                  <RotateCcw size={19} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-brand">Pick up where you left off</p>
                  <h2 className="mt-1 break-words text-[15px] font-semibold text-ink">
                    {getReadableMemoryTitle(continueLesson.memory, continueLesson.classItem.subject)}
                  </h2>
                  <p className="mt-1 text-[11px] text-muted">
                    {continueLesson.classItem.title} · Moment {continueLesson.progress.momentIndex + 1} of {getMemoryTraceItems(continueLesson.memory).length}
                  </p>
                </div>
              </div>
              <Link to={resumeMemoryPath(continueLesson.classItem.id, continueLesson.memory, continueLesson.progress)}
                className="focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-control bg-brand px-4 text-[12px] font-semibold text-white hover:bg-brand-strong">
                Resume lesson <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </section>
        ) : null}

        <section className="mt-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-semibold text-ink">Your classes</h2>
              <p className="mt-0.5 text-[9.8px] text-muted">Teacher and current context first.</p>
            </div>
            <Link to="/student/classes" className="focus-ring rounded-[7px] px-2 py-1 text-[10px] font-semibold text-brand hover:bg-brand-soft">
              View all
            </Link>
          </div>

          {classes.length ? (
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {classes.slice(0, 4).map((item) => (
              <Link
                key={item.id}
                to={'/student/classes/' + item.id}
                className="focus-ring rounded-row border border-line bg-surface p-4 shadow-panel hover:border-brand/20 hover:bg-subtle"
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                    <BookOpen size={18} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold text-ink">{item.title}</p>
                    <p className="mt-0.5 truncate text-[9.8px] text-muted">{item.teacher}</p>
                    <p className="mt-2 text-[9.8px] text-[#42516A]">
                      {item.state === 'live' ? 'Live now' : item.nextLabel}
                    </p>
                  </div>
                </div>
              </Link>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-row border border-dashed border-line-strong bg-surface px-5 py-8 text-center">
              <BookOpen size={24} strokeWidth={1.7} className="mx-auto text-muted" aria-hidden="true" />
              <p className="mt-2 text-[12px] font-semibold text-ink">No classes assigned yet</p>
              <p className="mx-auto mt-1 max-w-[360px] text-[10px] leading-4 text-muted">
                Classes your teacher adds you to will appear here automatically after you sign in.
              </p>
            </div>
          )}
        </section>

        <section className="mt-5 grid gap-3 md:grid-cols-2">
          {dueAssignment ? (
            <div className="rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div className="flex items-center gap-2">
                <FileText size={17} strokeWidth={1.8} className="text-attention" aria-hidden="true" />
                <h2 className="text-[13px] font-semibold text-ink">Due soon</h2>
              </div>
              <p className="mt-3 text-[11.5px] font-semibold text-ink">{dueAssignment.title}</p>
              <p className="mt-1 text-[9.8px] text-muted">{dueClass?.title || 'Class'} · Due {dueAssignment.dueLabel}</p>
              <Link
                to={'/student/assignments/' + dueAssignment.id}
                className="focus-ring mt-3 inline-flex h-9 items-center rounded-control border border-line px-3 text-[10px] font-semibold text-brand hover:bg-subtle"
              >
                Open assignment
              </Link>
            </div>
          ) : null}

          <div className="rounded-panel border border-line bg-surface p-4 shadow-panel">
            <div className="flex items-center gap-2">
              <UsersRound size={17} strokeWidth={1.8} className="text-brand" aria-hidden="true" />
              <h2 className="text-[13px] font-semibold text-ink">Recent updates</h2>
            </div>
            <div className="mt-2 divide-y divide-line">
              {recentUpdates.length ? (
                recentUpdates.map((item) => (
                  <div key={item.id} className="py-2.5">
                    <p className="text-[9px] font-semibold uppercase tracking-[0.04em] text-muted">{item.label}</p>
                    <p className="mt-1 text-[10.5px] font-medium text-ink">{item.title}</p>
                    <p className="mt-0.5 text-[9px] text-muted">{item.className} · {item.time}</p>
                  </div>
                ))
              ) : (
                <div className="py-4 text-[10px] text-muted">No class updates yet.</div>
              )}
            </div>
          </div>
        </section>
      </div>
    </StudentShell>
  )
}

export default StudentHome
