import {
  ArrowRight,
  BookOpen,
  LogOut,
  Plus,
  UsersRound,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { classesPage } from '../data/classesPage'
import { getCreatedClasses } from '../lib/localClasses'
import { getAuthSession, logout } from '../lib/localAuth'
import { getLearningClassIds, getTeachingClassIds } from '../lib/localMemberships'

function resolveClass(classId) {
  return [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId) || null
}

function ClassCard({ item, mode }) {
  const teaching = mode === 'teaching'
  const href = teaching ? '/classes/' + item.id : '/student/classes/' + item.id

  return (
    <Link
      to={href}
      className="focus-ring group rounded-[16px] border border-line bg-surface p-5 shadow-panel transition-all hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_14px_34px_rgba(16,24,40,0.08)]"
    >
      <div className="flex items-start justify-between gap-4">
        <span className={'grid h-11 w-11 place-items-center rounded-[11px] ' + (teaching ? 'bg-brand-soft text-brand' : 'bg-success-soft text-success')}>
          {teaching ? <UsersRound size={20} strokeWidth={1.8} /> : <BookOpen size={20} strokeWidth={1.8} />}
        </span>
        <ArrowRight size={17} strokeWidth={1.9} className="mt-1 text-muted transition-transform group-hover:translate-x-1" />
      </div>
      <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.02em] text-ink">{item.title}</h3>
      <p className="mt-1 text-[12.5px] text-muted">{item.subject || item.context || 'Class'}</p>
      <p className={'mt-4 text-[11px] font-semibold uppercase tracking-[0.06em] ' + (teaching ? 'text-brand' : 'text-success-strong')}>
        {teaching ? 'Teaching' : 'Learning'}
      </p>
    </Link>
  )
}

function EmptyState({ mode }) {
  const teaching = mode === 'teaching'
  return (
    <div className="rounded-[16px] border border-dashed border-line-strong bg-subtle/40 px-5 py-6">
      <p className="text-[14px] font-semibold text-ink">
        {teaching ? 'No classes you teach yet' : 'No classes you are learning in yet'}
      </p>
      <p className="mt-1 text-[12.5px] leading-5 text-muted">
        {teaching ? 'Create a class and you become its owner.' : 'Join a class with a code or invitation link.'}
      </p>
    </div>
  )
}

function WorkspaceHome() {
  const navigate = useNavigate()
  const session = getAuthSession()
  const teaching = getTeachingClassIds(session?.userId).map(resolveClass).filter(Boolean)
  const learning = getLearningClassIds(session?.userId).map(resolveClass).filter(Boolean)

  function signOut() {
    logout()
    navigate('/', { replace: true })
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex min-h-[68px] max-w-[1180px] items-center gap-4 px-5 sm:px-6">
          <Link to="/app" className="focus-ring rounded-[8px]" aria-label="Kakshya home">
            <BrandMark />
          </Link>

          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-[12.5px] font-medium text-muted sm:block">{session?.name}</span>
            <button
              type="button"
              onClick={signOut}
              className="focus-ring inline-flex h-10 items-center gap-2 rounded-[9px] border border-line bg-white px-3 text-[12px] font-semibold text-[#42516A] hover:bg-subtle"
            >
              <LogOut size={15} strokeWidth={1.8} />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1180px] px-5 pb-12 pt-8 sm:px-6 lg:pt-11">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-brand">Your Kakshya</p>
            <h1 className="mt-2 text-[32px] font-semibold tracking-[-0.045em] text-ink sm:text-[38px]">
              Welcome, {session?.name?.split(' ')[0] || 'there'}
            </h1>
            <p className="mt-2 max-w-[560px] text-[14px] leading-6 text-muted">
              The same account can teach in one class and learn in another.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/join"
              className="focus-ring inline-flex h-[44px] items-center gap-2 rounded-[10px] border border-brand/30 bg-white px-4 text-[13px] font-semibold text-brand hover:bg-brand-soft"
            >
              <BookOpen size={16} strokeWidth={1.8} />
              Join a class
            </Link>
            <Link
              to="/classes/new"
              className="focus-ring inline-flex h-[44px] items-center gap-2 rounded-[10px] bg-brand px-4 text-[13px] font-semibold text-white hover:bg-brand-strong"
            >
              <Plus size={16} strokeWidth={2} />
              Create a class
            </Link>
          </div>
        </div>

        <section className="mt-10">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-[20px] font-semibold tracking-[-0.025em] text-ink">Teaching</h2>
              <p className="mt-1 text-[12.5px] text-muted">Classes where you are an owner or teacher.</p>
            </div>
            {teaching.length ? <Link to="/classes" className="text-[12px] font-semibold text-brand">View all</Link> : null}
          </div>

          {teaching.length ? (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {teaching.map((item) => <ClassCard key={item.id} item={item} mode="teaching" />)}
            </div>
          ) : <EmptyState mode="teaching" />}
        </section>

        <section className="mt-10">
          <div className="mb-4">
            <h2 className="text-[20px] font-semibold tracking-[-0.025em] text-ink">Learning</h2>
            <p className="mt-1 text-[12.5px] text-muted">Classes you have joined as a learner.</p>
          </div>

          {learning.length ? (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {learning.map((item) => <ClassCard key={item.id} item={item} mode="learning" />)}
            </div>
          ) : <EmptyState mode="learning" />}
        </section>
      </main>
    </div>
  )
}

export default WorkspaceHome
