import { useMemo, useState } from 'react'
import {
  BookOpen,
  ChevronRight,
  CalendarDays,
  Plus,
  Search,
  UsersRound,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import './UnifiedClassesPage.css'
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

function statePresentation(item, teaching) {
  if (item.operationalStatus === 'suspended') {
    return { label: 'Paused by administrator', tone: 'text-attention-strong', dot: 'bg-attention' }
  }
  if (item.archived || item.operationalStatus === 'archived') {
    return { label: 'Archived', tone: 'text-muted', dot: 'bg-[#98A2B3]' }
  }
  if (!teaching) return { label: 'Joined', tone: 'text-muted', dot: 'bg-[#98A2B3]' }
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
      dot: 'bg-[#98A2B3]',
    }
  }
  return {
    label: item.nextLabel || 'Ready',
    tone: 'text-[#42516A]',
    dot: 'bg-[#98A2B3]',
  }
}

function EmptyClasses({ view, teachingStatus }) {
  const paused = view === 'teaching' && teachingStatus === 'suspended'
  const pending = view === 'teaching' && teachingStatus === 'requested'
  const titles = { all: 'No classes yet', teaching: 'No teaching classes yet', learning: 'No learning classes yet' }

  return (
    <div className="px-4 py-10 text-center text-sm text-muted">
      <h2 className="font-semibold text-ink">
        {paused ? 'Teaching access paused' : pending ? 'Teaching request under review' : titles[view]}
      </h2>
      {paused && <Link to="/support" className="focus-ring mt-2 inline-flex items-center text-brand">Contact support</Link>}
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
      }))

    return [...teaching, ...learning]
  }, [session?.userId, teachingEnabled, directory.revision])

  const counts = {
    all: rows.length,
    teaching: rows.filter((row) => row.role === 'teaching').length,
    learning: rows.filter((row) => row.role === 'learning').length,
  }

  const needle = query.trim().toLowerCase()
  const filtered = rows.filter((row) => {
    const roleMatch = view === 'all' || row.role === view
    const textMatch =
      !needle ||
      [row.item.title, row.item.subject, row.item.organizationName, row.item.context, row.role]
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
    <WorkspaceShell mode="home" hideClassShortcuts>
      <div className="classes-page ui-container-standard ui-page">
        <ClassroomLoadNotice directory={directory} />
        <header className="classes-heading">
          <h1 className="ui-page-title text-ink">Classes</h1>
          <div className="classes-actions">
            {teachingEnabled && <>
              <Link to="/my-routine" className="focus-ring">
                <CalendarDays size={16} aria-hidden="true" /> My routine
              </Link>
              <DailyBoardPin label="Board PIN" />
            </>}
            {!creationAvailable && (!teachingEnabled || teachingAccess.status === 'requested') && (
              <Link to="/teach" className="focus-ring classes-access">
                {teachingAccess.status === 'requested' ? 'Teaching request'
                  : teachingAccess.status === 'suspended' ? 'Teaching access' : 'Teach on Kakshya'}
              </Link>
            )}
            <Link to="/join" className={creationAvailable ? 'focus-ring' : 'focus-ring classes-primary'}>
              Join class
            </Link>
            {creationAvailable && (
              <Link to="/classes/new" className="focus-ring classes-primary">
                <Plus size={16} aria-hidden="true" /> Create class
              </Link>
            )}
          </div>
        </header>

        <section className="classes-list overflow-hidden border border-line bg-surface">
          {showFilters && (
            <div className="classes-toolbar">
              <div className="classes-filters" data-view={view} role="group" aria-label="Filter classes by role">
                {[
                  ['all', 'All'],
                  ['teaching', 'Teaching'],
                  ['learning', 'Learning'],
                ].map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={view === key}
                    className="focus-ring" onClick={() => changeView(key)}>
                    {label} <span>{counts[key]}</span>
                  </button>
                ))}
              </div>
              <label className="classes-search">
                <span className="sr-only">Search classes</span>
                <Search size={16} strokeWidth={1.8} aria-hidden="true" />
                <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search classes" />
              </label>
            </div>
          )}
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
              {filtered.map(({ item, role, href }) => {
                const teaching = role === 'teaching'
                const state = statePresentation(item, teaching)
                const metadata = [...new Set([
                  view === 'all' && (teaching ? 'Teaching' : 'Learning'),
                  item.serverBacked && teaching && !item.organizationId && 'Personal',
                  item.organizationName || item.context,
                  item.subject,
                ].filter((text) => text && text !== 'Kakshya class' && text !== 'No subject selected'))]

                const canTeach = teaching && !item.archived &&
                  (!item.operationalStatus || item.operationalStatus === 'active')
                const managed = item.serverBacked && item.organizationId

                return (
                  <div key={role + ':' + item.id} className="classes-row">
                    <Link to={href} className="classes-open focus-ring">
                      <span className="classes-icon" aria-hidden="true">
                        {teaching ? <UsersRound size={18} /> : <BookOpen size={18} />}
                      </span>
                      <div className="classes-name">
                        <h3>{item.title}</h3>
                        {metadata.length > 0 && <p>{metadata.join(' · ')}</p>}
                      </div>
                      {teaching && (
                        <span className="classes-size">
                          {item.students || 0} {Number(item.students) === 1 ? 'student' : 'students'}
                        </span>
                      )}
                      <span className={'classes-state ' + state.tone}>
                        <span aria-hidden="true" className={state.dot} />
                        {state.label}
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="classes-chevron" />
                    </Link>
                    {canTeach && (managed || !item.organizationId) && (
                      <Link
                        to={managed ? '/institution-workspace/' + encodeURIComponent(item.organizationId) : '/classes/' + item.id + '/start'}
                        className="focus-ring classes-shortcut"
                      >
                        {managed ? 'Board access & PIN' : 'Teach'}
                      </Link>
                    )}
                  </div>
                )
              })}
            </div>
          ) : query.trim() && directory.status !== 'error' && rows.length ? (
            <div role="status" className="p-6 text-center text-sm text-muted">No classes match your search. <button className="focus-ring font-semibold text-brand" onClick={() => setQuery('')}>Clear search</button></div>
          ) : session?.authSource === 'django' && directory.status === 'error' ? (
            <div role="alert" className="px-5 py-10 text-center">
              <p className="ui-body-sm text-muted">Could not verify your class list.</p>
              <button type="button" onClick={() => { void retryClassroomDirectory() }}
                className="ui-control ui-control-md ui-button focus-ring mt-3 border-brand bg-brand text-white hover:bg-brand-strong">
                Retry loading classes
              </button>
            </div>
          ) : session?.authSource === 'django' && directory.status !== 'ready' && !rows.length ? (
            <div role="status" className="px-5 py-10 text-center text-[13px] text-muted">
              Loading classes…
            </div>
          ) : (
            <EmptyClasses
              view={view}
              teachingStatus={teachingAccess.status}
            />
          )}
        </section>
        {view !== 'teaching' ? (
          <ClassRequestList directory={directory} compact />
        ) : null}
      </div>
    </WorkspaceShell>
  )
}

export default UnifiedClassesPage
