import {
  ArrowRight,
  BookOpen,
  GraduationCap,
  LogOut,
  Plus,
  Settings,
  UsersRound,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { classesPage } from '../data/classesPage'
import { getCreatedClasses } from '../lib/localClasses'
import { getAuthSession, logout } from '../lib/localAuth'
import {
  getClassRole,
  getLearningClassIds,
  getTeachingClassIds,
} from '../lib/localMemberships'

function initials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'K'
}

function classDirectory() {
  return [...getCreatedClasses(), ...classesPage.classes]
}

function RoleBadge({ role }) {
  const teaching = role === 'owner' || role === 'teacher'
  return (
    <span
      className={
        'inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ' +
        (teaching
          ? 'bg-brand-soft text-brand'
          : 'bg-success-soft text-success-strong')
      }
    >
      {role === 'owner' ? 'Owner' : teaching ? 'Teaching' : 'Learning'}
    </span>
  )
}

function ClassCard({ item, role }) {
  const teaching = role === 'owner' || role === 'teacher'
  const href = teaching ? '/classes/' + item.id : '/student/classes/' + item.id

  return (
    <Link
      to={href}
      className="focus-ring group rounded-panel border border-line bg-surface p-4 shadow-panel transition-all hover:-translate-y-0.5 hover:border-brand/20 hover:shadow-[0_14px_32px_rgba(32,52,90,0.08)]"
    >
      <div className="flex items-start justify-between gap-3">
        <span
          className={
            'grid h-11 w-11 shrink-0 place-items-center rounded-control ' +
            (teaching ? 'bg-brand-soft text-brand' : 'bg-success-soft text-success')
          }
        >
          {teaching
            ? <GraduationCap size={20} strokeWidth={1.8} aria-hidden="true" />
            : <BookOpen size={20} strokeWidth={1.8} aria-hidden="true" />}
        </span>
        <RoleBadge role={role} />
      </div>

      <h3 className="mt-4 truncate text-[15px] font-semibold tracking-[-0.015em] text-ink">
        {item.title}
      </h3>
      <p className="mt-1 truncate text-[11px] text-muted">
        {item.subject || item.context || 'Class'}
      </p>

      <div className="mt-4 flex items-center justify-between gap-3 text-[10.5px]">
        <span className="inline-flex items-center gap-1.5 text-muted">
          <UsersRound size={14} strokeWidth={1.8} aria-hidden="true" />
          {item.students || 0} learners
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-brand">
          Open
          <ArrowRight
            size={14}
            strokeWidth={2}
            className="transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </div>
    </Link>
  )
}

function EmptyState({ kind }) {
  const teaching = kind === 'teaching'
  return (
    <div className="rounded-panel border border-dashed border-line-strong bg-surface px-5 py-8 text-center">
      <span
        className={
          'mx-auto grid h-11 w-11 place-items-center rounded-full ' +
          (teaching ? 'bg-brand-soft text-brand' : 'bg-success-soft text-success')
        }
      >
        {teaching
          ? <Plus size={19} strokeWidth={1.9} aria-hidden="true" />
          : <BookOpen size={19} strokeWidth={1.9} aria-hidden="true" />}
      </span>
      <p className="mt-3 text-[13px] font-semibold text-ink">
        {teaching ? 'You are not teaching a class yet' : 'You have not joined a class yet'}
      </p>
      <p className="mx-auto mt-1 max-w-[360px] text-[11px] leading-5 text-muted">
        {teaching
          ? 'Create a class and you become its owner automatically.'
          : 'Join with a class code and this account becomes a learner in that class.'}
      </p>
      <Link
        to={teaching ? '/classes/new' : '/join'}
        className={
          'focus-ring mt-4 inline-flex h-9 items-center justify-center rounded-control px-4 text-[11px] font-semibold ' +
          (teaching
            ? 'bg-brand text-white'
            : 'border border-success/25 bg-success-soft text-success-strong')
        }
      >
        {teaching ? 'Create a class' : 'Join a class'}
      </Link>
    </div>
  )
}

function WorkspaceHome() {
  const navigate = useNavigate()
  const session = getAuthSession()
  const directory = classDirectory()
  const directoryById = new Map(directory.map((item) => [item.id, item]))

  const teaching = getTeachingClassIds(session?.userId)
    .map((classId) => directoryById.get(classId))
    .filter(Boolean)

  const learning = getLearningClassIds(session?.userId)
    .map((classId) => directoryById.get(classId))
    .filter(Boolean)

  function signOut() {
    logout()
    navigate('/auth/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-[#F3F6FA]">
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[66px] max-w-[1240px] items-center px-4 sm:px-6">
          <Link to="/app" className="focus-ring rounded-[8px]" aria-label="Kakshya home">
            <BrandMark />
          </Link>

          <div className="ml-auto flex items-center gap-2">
            <Link
              to="/settings/profile"
              className="focus-ring grid h-9 w-9 place-items-center rounded-control text-muted hover:bg-subtle hover:text-ink"
              aria-label="Account settings"
            >
              <Settings size={17} strokeWidth={1.8} />
            </Link>
            <button
              type="button"
              onClick={signOut}
              className="focus-ring grid h-9 w-9 place-items-center rounded-control text-muted hover:bg-danger-soft hover:text-danger"
              aria-label="Sign out"
            >
              <LogOut size={17} strokeWidth={1.8} />
            </button>
            <span className="ml-1 grid h-9 w-9 place-items-center rounded-full bg-live-chrome text-[10px] font-semibold text-white">
              {initials(session?.name)}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1240px] px-4 pb-12 pt-8 sm:px-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-brand">
              Your Kakshya
            </p>
            <h1 className="mt-1.5 text-[30px] font-semibold tracking-[-0.04em] text-ink sm:text-[34px]">
              Welcome, {session?.name?.split(' ')[0] || 'there'}
            </h1>
            <p className="mt-1.5 max-w-[620px] text-[12.5px] leading-5 text-muted">
              Your account is neutral. Each class decides whether you teach, learn, or own it.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/join"
              className="focus-ring inline-flex h-10 items-center gap-2 rounded-control border border-line bg-white px-4 text-[11.5px] font-semibold text-[#34415B] hover:bg-subtle"
            >
              <BookOpen size={16} strokeWidth={1.8} aria-hidden="true" />
              Join a class
            </Link>
            <Link
              to="/classes/new"
              className="focus-ring inline-flex h-10 items-center gap-2 rounded-control bg-brand px-4 text-[11.5px] font-semibold text-white shadow-[0_5px_14px_rgba(21,94,239,0.16)] hover:bg-brand-strong"
            >
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              Create a class
            </Link>
          </div>
        </div>

        <section className="mt-8" aria-labelledby="teaching-heading">
          <div className="mb-3 flex items-end justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-brand">Teaching</p>
              <h2 id="teaching-heading" className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-ink">
                Classes you teach
              </h2>
            </div>
            {teaching.length ? (
              <Link to="/classes" className="focus-ring rounded-[7px] px-2 py-1 text-[10.5px] font-semibold text-brand hover:bg-brand-soft">
                View all
              </Link>
            ) : null}
          </div>

          {teaching.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {teaching.slice(0, 6).map((item) => (
                <ClassCard key={item.id} item={item} role={getClassRole(session?.userId, item.id)} />
              ))}
            </div>
          ) : (
            <EmptyState kind="teaching" />
          )}
        </section>

        <section className="mt-9" aria-labelledby="learning-heading">
          <div className="mb-3 flex items-end justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-success">Learning</p>
              <h2 id="learning-heading" className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-ink">
                Classes you learn in
              </h2>
            </div>
            {learning.length ? (
              <Link to="/student/classes" className="focus-ring rounded-[7px] px-2 py-1 text-[10.5px] font-semibold text-success-strong hover:bg-success-soft">
                View all
              </Link>
            ) : null}
          </div>

          {learning.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {learning.slice(0, 6).map((item) => (
                <ClassCard key={item.id} item={item} role="student" />
              ))}
            </div>
          ) : (
            <EmptyState kind="learning" />
          )}
        </section>
      </main>
    </div>
  )
}

export default WorkspaceHome
