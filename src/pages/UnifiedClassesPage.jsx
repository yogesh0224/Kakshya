import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  ChevronRight,
  Clock3,
  GraduationCap,
  Plus,
  Search,
  UsersRound,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { ClassroomLoadNotice } from '../components/ClassroomLoadNotice'
import CenteredPageLoader from '../components/CenteredPageLoader'
import { fetchMyClassJoinRequests } from '../lib/classroomsApi'
import { useClassroomDirectory, retryClassroomDirectory } from '../lib/useClassroomDirectory'
import { classesPage } from '../data/classesPage'
import { getStudentClass } from '../data/studentExperience'
import { getCreatedClasses } from '../lib/localClasses'
import { getAuthSession } from '../lib/localAuth'
import { useLocale } from '../lib/localization'
import { getLearningClassIds, getTeachingClassIds } from '../lib/localMemberships'
import { canCreateClass, getTeachingAccess, hasTeachingAccess } from '../lib/localTeachingAccess'

function resolveTeachingClass(classId) {
  return [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId) || null
}

function rolePresentation(role, t) {
  return role === 'teaching'
    ? {
        label: t('classes.teaching'),
        tone: 'bg-brand-soft text-brand',
        iconTone: 'bg-brand-soft text-brand',
      }
    : {
        label: t('classes.learning'),
        tone: 'bg-success-soft text-success-strong',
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
  const { t } = useLocale('account')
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
            ? t('classes.pausedPrivileges')
            : t('classes.noTeaching')
          : learning
            ? t('classes.noLearning')
            : t('classes.noClasses')}
      </h2>
      <p className="mx-auto mt-1.5 max-w-[460px] ui-body-sm text-muted">
        {teaching
          ? isSuspended
            ? t('classes.pausedHint')
            : teachingStatus === 'requested'
              ? t('classes.underReview')
              : creationAvailable
                ? t('classes.createHint')
                : t('classes.requestTeachingHint')
          : learning
            ? t('classes.joinHint')
            : t('classes.noClassesHint')}
      </p>

      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {!teaching ? (
          <Link to="/join" className="ui-control ui-control-md ui-button focus-ring bg-brand text-white hover:bg-brand-strong">
            <BookOpen size={15.5} strokeWidth={1.8} />
            {t('classes.join')}
          </Link>
        ) : null}
        {!learning ? (
          <Link
            to={isSuspended ? '/support' : creationAvailable ? '/classes/new' : '/teach'}
            className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand hover:bg-brand-soft"
          >
            {creationAvailable && !isSuspended ? <Plus size={15.5} strokeWidth={2} /> : <GraduationCap size={15.5} strokeWidth={1.8} />}
            {isSuspended
              ? t('classes.contactSupport')
              : creationAvailable
                ? t('classes.create')
                : teachingStatus === 'requested'
                  ? t('classes.viewRequest')
                  : t('classes.teachOn')}
          </Link>
        ) : null}
      </div>
    </div>
  )
}

function ClassRequestsPanel({ session }) {
  const { t } = useLocale('account')
  const userId = session?.userId
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState({ userId: null, status: 'loading', requests: [], error: '' })

  useEffect(() => {
    if (!userId || session?.authSource !== 'django') return undefined
    let active = true
    let fetching = false

    async function load() {
      if (document.hidden || fetching) return
      fetching = true
      setResult({ userId, status: 'loading', requests: [], error: '' })
      try {
        const response = await fetchMyClassJoinRequests()
        if (!active || getAuthSession()?.userId !== userId) return
        setResult(response.ok
          ? { userId, status: 'ready', requests: response.requests, error: '' }
          : { userId, status: 'error', requests: [], error: response.error })
      } finally {
        fetching = false
      }
    }

    function onFocus() {
      if (document.hidden) return
      void load()
      // A teacher can approve a request while this learner is away.
      // Revalidate memberships separately; an approval is never a
      // substitute for the active class directory.
      void retryClassroomDirectory()
    }

    function onVisible() {
      if (!document.hidden) onFocus()
    }

    void load()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId, session?.authSource, revision])

  if (!userId || session?.authSource !== 'django') return null
  const current = result.userId === userId
    ? result
    : { userId, status: 'loading', requests: [], error: '' }
  if (current.status === 'ready' && !current.requests.length) return null

  return (
    <section aria-labelledby="class-requests-heading" className="mt-4 rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2 id="class-requests-heading" className="ui-panel-title text-ink">{t('classes.requestPanel')}</h2>
          <p className="mt-0.5 ui-meta text-muted">{t('classes.requestsSeparate')}</p>
        </div>
        <button type="button" onClick={() => {
          setRevision((value) => value + 1)
          void retryClassroomDirectory()
        }} className="focus-ring rounded-control border border-line px-3 py-2 ui-label font-semibold text-brand hover:bg-brand-soft">
          {t('classes.refreshStatus')}
        </button>
      </div>
      {current.status === 'loading' ? (
        <p role="status" className="px-4 py-5 ui-body-sm text-muted">{t('classes.checkingRequests')}</p>
      ) : current.status === 'error' ? (
        <div role="alert" className="px-4 py-5">
          <p className="ui-body-sm text-danger">{current.error || 'Could not verify your class requests.'}</p>
          <p className="mt-1 ui-meta text-muted">This does not mean your previous requests were deleted.</p>
        </div>
      ) : (
        <div className="divide-y divide-line">
          {current.requests.map((item) => {
            const pending = item.status === 'pending'
            const declined = item.status === 'declined'
            const paused = item.status === 'paused'
            const active = item.operationalStatus === 'active'
            const canReopen = Boolean(item.classCode && active && !paused)
            const statusLabel = pending ? t('classes.awaitingApproval')
              : declined ? t('classes.requestDeclined')
                : paused ? t('classes.membershipPaused')
                  : t('classes.approvalRecorded')
            const detail = !active ? 'This class is unavailable. Contact your teacher.'
              : paused ? 'Your teacher must restore access before you can join.'
                : declined ? 'You can request again using your class invitation.'
                  : pending ? 'Your teacher has not approved this request yet.'
                    : 'Refresh your joined classes to verify access.'
            return (
              <div key={item.classId} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
                    <Clock3 size={18} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="break-words text-[15px] font-semibold text-ink">{item.title}</p>
                    {item.subject ? <p className="mt-0.5 ui-meta text-muted">{item.subject}</p> : null}
                    <p className="mt-1 ui-label font-semibold text-[#42516A]">{statusLabel}</p>
                    <p className="mt-0.5 ui-body-sm text-muted">{detail}</p>
                  </div>
                </div>
                {canReopen ? (
                  <Link to={'/join/' + encodeURIComponent(item.classCode)}
                    className="ui-control ui-control-md ui-button focus-ring w-full shrink-0 border border-line bg-white text-brand hover:bg-brand-soft sm:w-auto">
                    {declined ? t('classes.requestAgain') : pending ? t('classes.checkRequest') : t('classes.reviewInvitation')}
                    <ChevronRight size={16} aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

function UnifiedClassesPage() {
  const { t } = useLocale('account')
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

  function changeView(next) {
    const nextParams = new URLSearchParams(params)
    if (next === 'all') nextParams.delete('view')
    else nextParams.set('view', next)
    setParams(nextParams, { replace: true })
  }

  return (
    <WorkspaceShell>
      <div className="app-page-enter ui-container-standard ui-page">
        <ClassroomLoadNotice directory={directory} />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-muted">{t('classes.workspace')}</p>
            <h1 className="mt-1 ui-page-title text-ink">{t('classes.heading')}</h1>
            <p className="mt-1 ui-body text-muted">
              {t('classes.intro')}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/join"
              className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle"
            >
              <BookOpen size={15.5} strokeWidth={1.8} />
              {t('classes.join')}
            </Link>
            <Link
              to={creationAvailable ? '/classes/new' : '/teach'}
              className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
            >
              {creationAvailable
                ? <Plus size={15.5} strokeWidth={2} />
                : <GraduationCap size={15.5} strokeWidth={1.8} />}
              {creationAvailable
                ? t('classes.create')
                : teachingAccess.status === 'requested'
                  ? t('classes.teachingRequest')
                  : teachingEnabled
                    ? t('classes.teachingAccess')
                    : t('classes.teachOn')}
            </Link>
          </div>
        </div>

        <section className="app-panel-interactive mt-5 rounded-panel border border-line bg-surface p-3.5 shadow-panel">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="inline-flex w-fit rounded-[10px] bg-subtle p-1" aria-label={t('classes.filterLabel')}>
              {[
                ['all', t('classes.all')],
                ['teaching', t('classes.teaching')],
                ['learning', t('classes.learning')],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  onClick={() => changeView(key)}
                  className={
                    'focus-ring rounded-[8px] px-3 py-2 ui-label transition-colors ' +
                    (view === key ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink')
                  }
                >
                  {label}
                  <span className="ml-1.5 font-medium text-muted">{counts[key]}</span>
                </button>
              ))}
            </div>

            <label className="relative block w-full md:w-[300px]">
              <span className="sr-only">{t('classes.search')}</span>
              <Search size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('classes.search')}
                className="ui-control ui-control-md ui-control-leading focus-ring w-full placeholder:text-muted"
              />
            </label>
          </div>
        </section>

        {view !== 'teaching' ? <ClassRequestsPanel session={session} /> : null}

        <section className="mt-3.5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="flex min-h-[54px] items-center justify-between gap-3 border-b border-line px-4">
            <div>
              <h2 className="ui-panel-title text-ink">
                {view === 'all' ? t('classes.allClasses') : view === 'teaching' ? t('classes.teachingClasses') : t('classes.learningClasses')}
              </h2>
              <p className="mt-0.5 ui-meta text-muted">
                {filtered.length} {filtered.length === 1 ? 'class' : 'classes'} shown
                {session?.authSource === 'django' && directory.status === 'loading' ? ' · Verifying access…' : ''}
                {session?.authSource === 'django' && directory.status === 'error' ? ' · Last confirmed list' : ''}
              </p>
            </div>
          </div>

          {filtered.length ? (
            <div className="divide-y divide-line">
              {filtered.map(({ item, role, href, context }) => {
                const teaching = role === 'teaching'
                const roleUI = rolePresentation(role, t)
                const state = statePresentation(item)

                return (
                  <Link
                    key={role + ':' + item.id}
                    to={href}
                    className="focus-ring group grid gap-3 px-4 py-4 transition-colors hover:bg-subtle/70 sm:grid-cols-[minmax(0,1.25fr)_128px_minmax(190px,.72fr)_28px] sm:items-center"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-[11px] ' + roleUI.iconTone}>
                        {teaching
                          ? <UsersRound size={19} strokeWidth={1.8} />
                          : <BookOpen size={19} strokeWidth={1.8} />}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold tracking-[-0.015em] text-ink group-hover:text-brand">
                          {item.title}
                        </p>
                        <p className="mt-0.5 truncate ui-meta text-muted">
                          {item.serverBacked && teaching ? (
                            <span className="mr-1.5 font-semibold text-[#475467]">
                              {item.ownershipScope === 'institution' ? 'Institution' : 'Personal'}
                              {' · '}
                            </span>
                          ) : null}
                          {context}
                        </p>
                      </div>
                    </div>

                    <div className="ml-[56px] sm:ml-0">
                      <span className={'inline-flex rounded-full px-2.5 py-1 ui-meta font-semibold ' + roleUI.tone}>
                        {roleUI.label}
                      </span>
                    </div>

                    <div className="ml-[56px] min-w-0 sm:ml-0">
                      <p className={'flex items-center gap-2 truncate ui-label ' + state.tone}>
                        <span className={'h-1.5 w-1.5 shrink-0 rounded-full ' + state.dot} />
                        {state.label}
                      </p>
                      <p className="mt-0.5 truncate ui-meta text-muted">
                        {teaching ? (item.students || 0) + ' students' : 'Materials and live access'}
                      </p>
                    </div>

                    <ChevronRight size={17} strokeWidth={1.8} className="hidden text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand sm:block" />
                  </Link>
                )
              })}
            </div>
          ) : session?.authSource === 'django' && directory.status === 'error' ? (
            <div role="alert" className="px-5 py-10 text-center">
              <p className="ui-body-sm text-muted">{t('classes.classError')}</p>
              <button type="button" onClick={() => { void retryClassroomDirectory() }}
                className="ui-control ui-control-md ui-button focus-ring mt-3 border-brand bg-brand text-white hover:bg-brand-strong">
                {t('classes.retryClasses')}
              </button>
            </div>
          ) : session?.authSource === 'django' && directory.status !== 'ready' && !counts[view] ? (
            <div className="flex min-h-[310px] items-center justify-center px-4 py-6">
              <CenteredPageLoader
                title={t('classes.loadingClasses')}
                description={t('classes.loadingHint')}
              />
            </div>
          ) : query.trim() && counts[view] > 0 ? (
            <div role="status" className="px-5 py-12 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-[12px] bg-brand-soft text-brand">
                <Search size={22} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h2 className="mt-3 ui-panel-title text-ink">{t('classes.noMatches')}</h2>
              <p className="mx-auto mt-1.5 max-w-[460px] ui-body-sm text-muted">
                {t('classes.noMatchPrefix')} <strong className="break-words text-ink">“{query.trim()}”</strong> {t('classes.noMatchSuffix')}
                {t('classes.trySearch')}
              </p>
              <button type="button" onClick={() => setQuery('')}
                className="ui-control ui-control-md ui-button focus-ring mt-4 border-brand bg-brand text-white hover:bg-brand-strong">
                {t('classes.clearSearch')}
              </button>
            </div>
          ) : (
            <EmptyClasses
              view={view}
              creationAvailable={creationAvailable}
              teachingStatus={teachingAccess.status}
            />
          )}
        </section>
      </div>
    </WorkspaceShell>
  )
}

export default UnifiedClassesPage
