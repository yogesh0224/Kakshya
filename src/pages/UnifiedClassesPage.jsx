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
import DailyBoardPin from '../components/DailyBoardPin'
import WorkspaceShell from '../components/WorkspaceShell'
import { ClassroomLoadNotice } from '../components/ClassroomLoadNotice'
import ClassRequestList from '../components/ClassRequestList'
import { useClassroomDirectory, retryClassroomDirectory } from '../lib/useClassroomDirectory'
import { classesPage } from '../data/classesPage'
import { getStudentClass } from '../data/studentExperience'
import { getCreatedClasses } from '../lib/localClasses'
import { getAuthSession } from '../lib/localAuth'
import { getLearningClassIds, getTeachingClassIds } from '../lib/localMemberships'
import { canCreateClass, getTeachingAccess, hasTeachingAccess } from '../lib/localTeachingAccess'

function resolveTeachingClass(classId) {
  return [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId) || null
}

function rolePresentation(role) {
  return role === 'teaching'
    ? {
        label: 'Teaching',
        iconTone: 'bg-brand-soft text-brand',
      }
    : {
        label: 'Learning',
        iconTone: 'bg-success-soft text-success',
      }
}

function statePresentation(item) {
  if (item.operationalStatus === 'suspended') {
    return { label: 'Paused by administrator', tone: 'text-attention-strong', dot: 'bg-attention' }
  }
  if (item.archived || item.operationalStatus === 'archived') {
    return { label: 'Archived', tone: 'text-muted', dot: 'bg-[#98A2B3]' }
  }
  if (item.state === 'live') {
    return { label: 'Live now', tone: 'text-success-strong', dot: 'bg-success' }
  }
  if (item.state === 'setup') {
    return { label: 'Setup needed', tone: 'text-attention-strong', dot: 'bg-attention' }
  }
  if (item.state === 'upcoming') {
    return {
      label: item.nextLabel || 'Upcoming',
      tone: 'text-[#42516A]',
      dot: 'bg-brand',
    }
  }
  return {
    label: item.nextLabel || 'Ready',
    tone: 'text-[#42516A]',
    dot: 'bg-brand',
  }
}

function EmptyClasses({ view, creationAvailable, teachingStatus }) {
  const teaching = view === 'teaching'
  const learning = view === 'learning'
  const isSuspended = teachingStatus === 'suspended'

  return (
    <div className="px-5 py-12 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-[12px] bg-brand-soft text-brand">
        {teaching ? <GraduationCap size={22} strokeWidth={1.8} /> : <BookOpen size={22} strokeWidth={1.8} />}
      </span>
      <h2 className="mt-3 ui-panel-title text-ink">
        {teaching
          ? isSuspended
            ? 'Teaching privileges are paused'
            : 'No teaching classes yet'
          : learning
            ? 'No learning classes yet'
            : 'No classes yet'}
      </h2>
      <p className="mx-auto mt-1.5 max-w-[460px] ui-body-sm text-muted">
        {teaching
          ? isSuspended
            ? 'Your teaching access is currently paused. Your learning classes and materials are completely unaffected.'
            : teachingStatus === 'requested'
              ? 'Your teaching request is under review. You can keep learning while we review it.'
              : creationAvailable
                ? 'Create a class when you are ready to bring learners in.'
                : 'Request teaching access to start creating and running classes.'
          : learning
            ? 'Join a class with a code or invitation link.'
            : creationAvailable
              ? 'Create a class to teach, or join one with a code or invitation link.'
              : 'Join a class with a code or invitation link.'}
      </p>

      {teaching && isSuspended && (
        <Link to="/support" className="focus-ring mt-4 inline-block text-sm font-semibold text-brand">
          Contact support
        </Link>
      )}
    </div>
  )
}

function UnifiedClassesPage() {
  const directory = useClassroomDirectory()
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
            context: item.organizationName || item.context || item.subject || 'Teaching class',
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
  }, [session?.userId, teachingEnabled, directory.revision])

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

  const showFilters = rows.length > 0 || view !== 'all' || Boolean(query.trim())

  function changeView(next) {
    const nextParams = new URLSearchParams(params)
    if (next === 'all') nextParams.delete('view')
    else nextParams.set('view', next)
    setParams(nextParams, { replace: true })
  }

  return (
    <WorkspaceShell hideClassShortcuts>
      <div className="app-page-enter ui-container-standard ui-page">
        <ClassroomLoadNotice directory={directory} />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="ui-page-title text-ink">Classes</h1>
          <div className="flex flex-wrap gap-2">
            {teachingEnabled && <><Link to="/my-routine" className="focus-ring inline-flex min-h-10 items-center rounded-lg border border-line bg-white px-3 text-sm font-semibold text-brand">My routine</Link><DailyBoardPin/></>}
            <Link
              to="/join"
              className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle"
            >
              <BookOpen size={15.5} strokeWidth={1.8} />
              Join class
            </Link>
            <Link
              to={creationAvailable ? '/classes/new' : '/teach'}
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white hover:bg-brand-strong"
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

        {showFilters && (
          <section className="mt-5 rounded-t-panel border border-line bg-surface p-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="grid grid-cols-3 rounded-[10px] bg-subtle p-1" role="group" aria-label="Filter classes by role">
                {[
                  ['all', 'All'],
                  ['teaching', 'Teaching'],
                  ['learning', 'Learning'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={view === key}
                    onClick={() => changeView(key)}
                    className={
                      'focus-ring min-h-10 rounded-lg px-0.5 py-2 text-xs font-semibold transition-colors sm:px-3 sm:text-sm ' +
                      (view === key ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink')
                    }
                  >
                    {label}
                    <span className="ml-1.5 font-medium text-muted">{counts[key]}</span>
                  </button>
                ))}
              </div>

              <label className="relative block w-full md:w-[300px]">
                <span className="sr-only">Search classes</span>
                <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search classes"
                  className="ui-control ui-control-md ui-control-leading focus-ring w-full placeholder:text-muted"
                />
              </label>
            </div>
          </section>
        )}

        <section className={'overflow-hidden border border-line bg-surface ' + (showFilters ? 'rounded-b-panel border-t-0' : 'mt-5 rounded-panel')}>
          <div className="sr-only" role="status">
              <h2 className="ui-panel-title text-ink">
                {view === 'all' ? 'All classes' : view === 'teaching' ? 'Teaching classes' : 'Learning classes'}
              </h2>
              <p className="mt-0.5 ui-meta text-muted">
                {filtered.length} {filtered.length === 1 ? 'class' : 'classes'} shown
                {session?.authSource === 'django' && directory.status === 'loading' ? ' · Verifying access…' : ''}
                {session?.authSource === 'django' && directory.status === 'error' ? ' · Last confirmed list' : ''}
              </p>
          </div>

          {filtered.length ? (
            <div className="divide-y divide-line">
              {filtered.map(({ item, role, href, context }) => {
                const teaching = role === 'teaching'
                const roleUI = rolePresentation(role)
                const state = statePresentation(item)

                return (
                  <div key={role + ':' + item.id} className="flex flex-col gap-3 px-4 py-4 hover:bg-subtle/50 md:flex-row md:items-center">
                    <Link to={href} className="focus-ring group flex min-w-0 flex-1 items-center justify-between gap-3 rounded-lg">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-[11px] ' + roleUI.iconTone}>
                          {teaching
                            ? <UsersRound size={19} strokeWidth={1.8} />
                            : <BookOpen size={19} strokeWidth={1.8} />}
                        </span>
                        <div className="min-w-0">
                          <p className="break-words text-[15px] font-semibold tracking-[-0.015em] text-ink group-hover:text-brand">
                            {item.title}
                          </p>
                          <p className="mt-1 break-words ui-meta text-muted">
                            {[
                              roleUI.label,
                              item.serverBacked && teaching && !item.organizationId && 'Personal',
                              context && context !== 'Kakshya class' && context !== 'No subject selected' && context,
                              teaching && (item.students || 0) + (Number(item.students) === 1 ? ' student' : ' students'),
                            ].filter(Boolean).join(' · ')}
                            {' '}
                            {state.label !== 'Ready' && <span className={'font-semibold ' + state.tone}>{state.label}</span>}
                          </p>
                        </div>
                      </div>
                      <ChevronRight size={17} className="shrink-0 text-muted group-hover:text-brand" />
                    </Link>
                    {teaching && (item.serverBacked && item.organizationId && !item.archived &&
                      (!item.operationalStatus || item.operationalStatus === 'active') ? (
                      <Link to={'/institution-workspace/' + encodeURIComponent(item.organizationId)}
                        className="focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-[13px] font-semibold text-brand hover:bg-brand-soft">
                        Board access &amp; PIN
                      </Link>
                    ) : !item.organizationId && (!item.operationalStatus || item.operationalStatus === 'active') && !item.archived ? <Link to={'/classes/'+item.id+'/start'} className="focus-ring rounded-lg border border-line px-3 py-2 text-sm font-semibold text-brand hover:bg-brand-soft">Teach</Link> : null)}
                  </div>
                )
              })}
            </div>
          ) : query.trim() && directory.status !== 'error' && rows.length ? (
            <div role="status" className="p-6 text-center text-sm text-muted">No classes match your search. <button className="focus-ring font-semibold text-brand" onClick={() => setQuery('')}>Clear search</button></div>
          ) : session?.authSource === 'django' && directory.status === 'error' ? (
            <div role="alert" className="px-5 py-10 text-center">
              <p className="ui-body-sm text-muted">Could not verify your class list. This is not confirmation that you have no classes.</p>
              <button type="button" onClick={() => { void retryClassroomDirectory() }}
                className="ui-control ui-control-md ui-button focus-ring mt-3 border-brand bg-brand text-white hover:bg-brand-strong">
                Retry loading classes
              </button>
            </div>
          ) : session?.authSource === 'django' && directory.status !== 'ready' && !rows.length ? (
            <div role="status" className="px-5 py-10 text-center text-[13px] text-muted">
              Fetching your joined and teaching classes…
            </div>
          ) : (
            <EmptyClasses
              view={view}
              creationAvailable={creationAvailable}
              teachingStatus={teachingAccess.status}
            />
          )}
        </section>
        {view !== 'teaching' ? (
          <ClassRequestList directory={directory} showEmpty={view === 'learning'} />
        ) : null}
      </div>
    </WorkspaceShell>
  )
}

export default UnifiedClassesPage
