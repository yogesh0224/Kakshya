import { useMemo, useState } from 'react'
import {
  BookOpen,
  ChevronRight,
  GraduationCap,
  Plus,
  Search,
  UsersRound,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { classesPage } from '../data/classesPage'
import { getStudentClass } from '../data/studentExperience'
import { getCreatedClasses } from '../lib/localClasses'
import { getAuthSession } from '../lib/localAuth'
import { getLearningClassIds, getTeachingClassIds } from '../lib/localMemberships'
import { canCreateClass, getTeachingAccess, hasTeachingAccess } from '../lib/localTeachingAccess'

function resolveTeachingClass(classId) {
  return [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId) || null
}

function roleTone(role) {
  return role === 'teaching'
    ? 'bg-brand-soft text-brand'
    : 'bg-success-soft text-success-strong'
}

function classStateLabel(item) {
  if (item.state === 'live') return 'Live now'
  if (item.state === 'upcoming') return item.nextLabel || 'Upcoming'
  if (item.state === 'setup') return 'Setup needed'
  if (item.archived) return 'Archived'
  return item.nextLabel || 'Ready'
}

function UnifiedClassesPage() {
  const session = getAuthSession()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const view = ['all', 'teaching', 'learning'].includes(params.get('view')) ? params.get('view') : 'all'
  const teachingEnabled = hasTeachingAccess(session?.userId)
  const creationAvailable = canCreateClass(session?.userId)
  const teachingAccess = getTeachingAccess(session?.userId)

  const rows = useMemo(() => {
    const teaching = teachingEnabled
      ? getTeachingClassIds(session?.userId)
          .map((classId) => resolveTeachingClass(classId))
          .filter(Boolean)
          .map((item) => ({
            item,
            role: 'teaching',
            href: '/classes/' + item.id,
            context: item.context || item.subject || 'Teaching class',
          }))
      : []

    const learning = getLearningClassIds(session?.userId)
      .map((classId) => getStudentClass(classId))
      .filter(Boolean)
      .map((item) => ({
        item,
        role: 'learning',
        href: '/student/classes/' + item.id,
        context: item.context || item.subject || 'Learning class',
      }))

    return [...teaching, ...learning]
  }, [session?.userId, teachingEnabled])

  const counts = {
    all: rows.length,
    teaching: rows.filter((row) => row.role === 'teaching').length,
    learning: rows.filter((row) => row.role === 'learning').length,
  }

  const filtered = rows.filter((row) => {
    const roleMatch = view === 'all' || row.role === view
    const needle = query.trim().toLowerCase()
    const textMatch =
      !needle ||
      [row.item.title, row.item.subject, row.item.context, row.role]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    return roleMatch && textMatch
  })

  function changeView(next) {
    const nextParams = new URLSearchParams(params)
    if (next === 'all') nextParams.delete('view')
    else nextParams.set('view', next)
    setParams(nextParams, { replace: true })
  }

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-[1180px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11.5px] font-medium leading-4 text-muted">Workspace</p>
            <h1 className="mt-0.5 text-[25px] font-semibold leading-[31px] tracking-[-0.035em] text-ink">
              Classes
            </h1>
            <p className="mt-0.5 text-[12.5px] leading-5 text-muted">
              One place for the classes you teach and the classes you join.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/join"
              className="focus-ring inline-flex h-10 items-center gap-2 rounded-control border border-line bg-white px-4 text-[11px] font-semibold text-[#42516A] hover:bg-subtle"
            >
              <BookOpen size={15.5} strokeWidth={1.8} />
              Join class
            </Link>
            <Link
              to={creationAvailable ? '/classes/new' : '/teach'}
              className="focus-ring inline-flex h-10 items-center gap-2 rounded-control bg-brand px-4 text-[11px] font-semibold text-white hover:bg-brand-strong"
            >
              {creationAvailable
                ? <Plus size={15.5} strokeWidth={2} />
                : <GraduationCap size={15.5} strokeWidth={1.8} />}
              {creationAvailable
                ? 'Create class'
                : teachingAccess.status === 'requested'
                  ? 'Teaching request'
                  : teachingEnabled
                    ? 'Teaching access'
                    : 'Teach on Kakshya'}
            </Link>
          </div>
        </div>

        <div className="mt-5 rounded-panel border border-line bg-surface p-3 shadow-panel">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="inline-flex w-fit rounded-[10px] bg-subtle p-1">
              {[
                ['all', 'All'],
                ['teaching', 'Teaching'],
                ['learning', 'Learning'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => changeView(key)}
                  className={
                    'focus-ring rounded-[8px] px-3 py-1.5 text-[10.5px] font-semibold ' +
                    (view === key ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink')
                  }
                >
                  {label}
                  <span className="ml-1.5 text-[10.5px] font-medium text-muted">{counts[key]}</span>
                </button>
              ))}
            </div>

            <label className="relative block w-full md:w-[280px]">
              <Search size={15.5} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search classes"
                className="focus-ring h-9 w-full rounded-control border border-line bg-white pl-9 pr-3 text-[10.8px] text-ink placeholder:text-muted"
              />
            </label>
          </div>
        </div>

        <section className="mt-3.5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          {filtered.length ? (
            <div className="divide-y divide-line">
              {filtered.map(({ item, role, href, context }) => {
                const teaching = role === 'teaching'
                return (
                  <Link
                    key={role + ':' + item.id}
                    to={href}
                    className="focus-ring group grid gap-3 px-4 py-4 hover:bg-subtle/70 sm:grid-cols-[minmax(0,1.25fr)_150px_minmax(180px,.7fr)_28px] sm:items-center"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={'grid h-10 w-10 shrink-0 place-items-center rounded-[10px] ' + roleTone(role)}>
                        {teaching
                          ? <UsersRound size={18} strokeWidth={1.8} />
                          : <BookOpen size={18} strokeWidth={1.8} />}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-ink group-hover:text-brand">{item.title}</p>
                        <p className="mt-0.5 truncate text-[10.5px] text-muted">{context}</p>
                      </div>
                    </div>

                    <div className="ml-[52px] sm:ml-0">
                      <span className={'inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ' + roleTone(role)}>
                        {teaching ? 'Teaching' : 'Learning'}
                      </span>
                    </div>

                    <div className="ml-[52px] min-w-0 sm:ml-0">
                      <p className="truncate text-[10.5px] font-medium text-[#42516A]">{classStateLabel(item)}</p>
                      <p className="mt-0.5 truncate text-[10.5px] text-muted">
                        {teaching
                          ? (item.students || 0) + ' students'
                          : 'Materials and live access'}
                      </p>
                    </div>

                    <ChevronRight size={16} strokeWidth={1.8} className="hidden text-muted group-hover:text-brand sm:block" />
                  </Link>
                )
              })}
            </div>
          ) : (
            <div className="px-5 py-12 text-center">
              <BookOpen size={25} strokeWidth={1.7} className="mx-auto text-muted" />
              <p className="mt-2 text-[11.5px] font-semibold text-ink">No classes here yet</p>
              <p className="mx-auto mt-1 max-w-[420px] text-[10.5px] leading-5 text-muted">
                {view === 'teaching'
                  ? 'Teaching classes appear here after teaching access is enabled and you create or join one as a teacher.'
                  : view === 'learning'
                    ? 'Join a class with a code or invitation link.'
                    : 'Join a class to learn, or request teaching access when you want to teach.'}
              </p>
            </div>
          )}
        </section>
      </div>
    </WorkspaceShell>
  )
}

export default UnifiedClassesPage
