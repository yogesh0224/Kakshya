import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Code2,
  Database,
  FileText,
  GraduationCap,
  Laptop,
  Layers3,
  Network,
  Radio,
  SquareTerminal,
  UsersRound,
  Video,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import './WorkspaceHome.css'
import DailyBoardPin from '../components/DailyBoardPin'
import WorkspaceShell from '../components/WorkspaceShell'
import { ClassroomLoadNotice } from '../components/ClassroomLoadNotice'
import { useClassroomDirectory } from '../lib/useClassroomDirectory'
import { classesPage } from '../data/classesPage'
import { getStudentVisibleResources } from '../data/studentExperience'
import { getCreatedClasses } from '../lib/localClasses'
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { getLearningClassIds, getTeachingClassIds } from '../lib/localMemberships'
import { canCreateClass, getTeachingAccess, hasTeachingAccess } from '../lib/localTeachingAccess'
import { getLatestClassMemory, getReadableMemoryTitle, subscribeToClassMemories } from '../lib/localSessions'
import { fetchTeacherMemorySummaryPage } from '../lib/teachingApi'
import { chooseFocus } from '../lib/teacherHomePriority'

function resolveClass(classId) {
  return [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId) || null
}

function ClassIcon({ item, mode, compact = false }) {
  const iconMap = {
    database: Database,
    laptop: Laptop,
    code: Code2,
    terminal: SquareTerminal,
    nodes: Network,
  }

  const Icon = iconMap[item.icon] || (mode === 'learning' ? BookOpen : GraduationCap)
  const box = compact ? 'h-10 w-10' : 'h-[52px] w-[52px]'
  const iconSize = compact ? 18 : 22

  return (
    <span className={'grid shrink-0 place-items-center rounded-[10px] bg-[#F2F4F7] text-[#475467] ' + box}>
      <Icon size={iconSize} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

function statusLabel(item) {
  if (item.operationalStatus === 'suspended') return 'Paused'
  if (item.archived || item.operationalStatus === 'archived') return 'Archived'
  if (item.state === 'live') return 'Live now'
  if (item.state === 'setup') return 'Setup needed'
  if (item.state === 'noSchedule') return 'Ready'
  return 'Upcoming'
}

function StatusPill({ item }) {
  const label = statusLabel(item)

  const tone = label === 'Live now' ? 'bg-success-soft text-success-strong'
    : label === 'Setup needed' ? 'bg-attention-soft text-attention-strong'
    : 'text-[#475467]'

  return (
    <span className={'inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[12px] font-semibold ' + tone}>
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  )
}

function classDetails(item) {
  return [...new Set([item.context, item.subject].filter(Boolean))].join(' · ')
}

function activityDetail(item, mode) {
  if (item.archived || ['archived', 'suspended'].includes(item.operationalStatus)) return item.archivedLabel || ''
  if (item.state === 'live') {
    return mode === 'teaching'
      ? item.liveTopic || 'Class in progress'
      : item.liveTopic || 'Your class is live'
  }

  if (item.state === 'upcoming') return item.nextLabel || item.nextTopic || 'Upcoming class'
  if (item.state === 'setup') return item.setupMessage || 'Finish class setup'
  const detail = item.nextLabel || item.nextTopic
  return detail && detail !== item.subject && detail !== item.context ? detail : ''
}

function collectMaterials(learning) {
  const seen = new Set()
  const resources = []

  learning.forEach((classItem) => {
    getStudentVisibleResources(classItem.id).forEach((resource) => {
      const key = classItem.id + ':' + resource.id
      if (seen.has(key)) return
      seen.add(key)
      resources.push({
        ...resource,
        classId: classItem.id,
        classTitle: classItem.title,
      })
    })
  })

  return resources.slice(0, 4)
}

function FirstClass({ name, creationAvailable, status }) {
  const pending = status === 'requested'
  const review = status === 'declined' || status === 'suspended' || status === 'approved' || status === 'trial'
  const title = creationAvailable ? 'Create a class' : pending ? 'Request under review'
    : review ? 'Teaching access' : 'Teach on Kakshya'
  const description = creationAvailable ? 'Set up your classroom, add materials and invite students.'
    : pending ? 'You can keep learning while we review your teaching request.'
    : review ? 'Check your teaching status and see what you can do next.'
    : 'Request teaching access to create classes and lead live lessons.'
  return (
    <div className="home-start mx-auto max-w-[840px] py-4">
      <h1 className="ui-page-title break-words text-ink">{greetingForNow()}, {name}</h1>
      <div className="mt-6 grid overflow-hidden rounded-[14px] border border-line bg-surface shadow-panel md:grid-cols-2">
        <section className="flex flex-col items-start p-6 sm:p-8">
          <h2 className="ui-section-title text-ink">Join your first class</h2>
          <p className="mt-2 mb-6 ui-body-sm text-muted">Use the class code or invitation link from your teacher.</p>
          <Link to="/join" className="focus-ring mt-auto inline-flex min-h-11 items-center gap-3 rounded-control bg-brand px-5 ui-label text-white hover:bg-brand-strong">
            Join class <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
        <section className="flex flex-col items-start border-t border-line p-6 sm:p-8 md:border-l md:border-t-0">
          <h2 className="ui-section-title text-ink">{title}</h2>
          <p className="mt-2 mb-6 ui-body-sm text-muted">{description}</p>
          <Link to={creationAvailable ? '/classes/new' : '/teach'} className="focus-ring mt-auto inline-flex min-h-11 items-center gap-3 rounded-control border border-line px-5 ui-label text-brand hover:bg-brand-soft">
            {creationAvailable ? 'Create class' : pending ? 'View request' : review ? 'View status' : 'Request access'}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  )
}

function FocusPanel({ focus, latestMemory = null, memoryLoading = false, memoryError = '', onRetryMemory }) {
  if (!focus) return (
    <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
      <h2 className="ui-section-title text-ink">No active classes</h2>
      <Link className="focus-ring mt-2 inline-block ui-label text-brand" to="/classes">View all classes</Link>
    </section>
  )

  const { item, mode } = focus
  const learning = mode === 'learning'
  const live = item.state === 'live'
  const classHref = learning ? '/student/classes/' + item.id : '/classes/' + item.id
  const detail = activityDetail(item, mode)
  const managed = !learning && item.serverBacked && item.organizationId
  const primaryHref = managed ? '/institution-workspace/' + encodeURIComponent(item.organizationId)
    : learning
    ? live ? '/student/classes/' + item.id + '/join' : classHref
    : live && !item.serverBacked ? '/classes/' + item.id + '/live' : '/classes/' + item.id + '/start'

  return (
    <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex items-center gap-2 px-5 pt-4">
        <div className="flex items-center gap-2">
          {live
            ? <Radio size={16} strokeWidth={1.9} className="text-success" aria-hidden="true" />
            : <CalendarDays size={16} strokeWidth={1.9} className="text-brand" aria-hidden="true" />}
          <p className="text-[12px] font-semibold text-ink">
            {live && !item.serverBacked ? 'Happening now' : learning ? 'Continue learning' : 'Your class'}
          </p>
        </div>
      </div>

      {/* Long lesson actions wrap below the class name. */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-4 px-5 pb-5 pt-3">
        <div className="flex min-w-0 flex-[1_1_270px] items-center gap-3">
          <ClassIcon item={item} mode={mode} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <h2 className="min-w-0 break-words text-[19px] font-semibold leading-snug tracking-[-0.025em] text-ink">
                {item.title}
              </h2>
              <StatusPill item={item} />
            </div>
            <p className="mt-1 break-words text-[13px] text-muted">{classDetails(item)}</p>
            {detail && <p className="mt-1 break-words text-[13px] font-medium text-[#42516A]">{detail}</p>}
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {learning ? (
            <Link
              to={'/student/classes/' + item.id + '/resources'}
              className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control border border-line bg-white px-4 text-[12px] font-semibold text-[#42516A] hover:bg-subtle"
            >
              <FileText size={15.5} strokeWidth={1.8} />
              Materials
            </Link>
          ) : null}

          <Link
            to={primaryHref}
            className={'focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control px-4 text-[12px] font-semibold text-white ' + (live ? 'ui-priority-action ui-priority-action--live' : 'bg-brand hover:bg-brand-strong')}
          >
            {live ? <Video size={16} strokeWidth={2} /> : <ArrowRight size={15} strokeWidth={2} />}
            {managed ? 'Board access & PIN' : learning ? live ? 'Join live class' : 'Open class'
              : live && !item.serverBacked ? 'Open live class' : 'Teach on this device'}
          </Link>
          {!learning && latestMemory ? (
            <Link to={'/classes/' + item.id + '/memory/' + latestMemory.id}
              title={'Review: ' + getReadableMemoryTitle(latestMemory, item.subject)}
              className="focus-ring inline-flex min-h-10 min-w-0 max-w-full items-center gap-2 rounded-control border border-line bg-white px-3 text-[12px] font-semibold text-brand hover:bg-subtle sm:max-w-[28rem]">
              <span className="min-w-0 truncate">Review: {getReadableMemoryTitle(latestMemory, item.subject)}</span>
            </Link>
          ) : null}
          {!learning && memoryLoading ? <span role="status" className="text-[12px] text-muted">Checking saved lessons…</span> : null}
          {!learning && memoryError ? <span role="status" className="text-[12px] text-muted">
            Saved lessons unavailable{' '}
            <button type="button" onClick={onRetryMemory}
              className="focus-ring font-semibold text-brand underline">Retry lessons</button>
          </span> : null}
        </div>
      </div>
    </section>
  )
}

// The existing list or switch owns one background. CSS retargets its
// transition from the current frame, including during rapid reversals.
function HomeTrack({ children, className = '', selected, ...props }) {
  const track = useRef(null)

  useLayoutEffect(() => {
    const root = track.current
    const isSwitch = Boolean(selected)
    let hovered = null
    let focused = null

    function place() {
      const target = isSwitch ? root.querySelector('[aria-pressed="true"]') : focused || hovered
      if (!target || !root.contains(target)) {
        delete root.dataset.tracking
        delete root.dataset.moving
        return
      }
      if (root.dataset.tracking) root.dataset.moving = 'true'
      root.style.setProperty('--track-x', target.offsetLeft + 'px')
      root.style.setProperty('--track-y', target.offsetTop + 'px')
      root.style.setProperty('--track-width', target.offsetWidth + 'px')
      root.style.setProperty('--track-height', target.offsetHeight + 'px')
      root.dataset.tracking = 'true'
    }

    function point(event) {
      if (event.pointerType === 'touch') return
      const row = event.target.closest('.home-row')
      if (hovered === row) return
      hovered = row
      place()
    }

    function leave() {
      hovered = null
      place()
    }

    function focus(event) {
      focused = event.target.matches(':focus-visible') ? event.target.closest('.home-row') : null
      place()
    }

    function blur(event) {
      if (root.contains(event.relatedTarget)) return
      focused = null
      place()
    }

    const listeners = { pointerover: point, pointerleave: leave, pointercancel: leave, focusin: focus, focusout: blur }
    if (!isSwitch) {
      for (const [name, handler] of Object.entries(listeners)) root.addEventListener(name, handler)
    }
    place()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    observer?.observe(root)
    for (const child of root.children) observer?.observe(child)
    return () => {
      observer?.disconnect()
      if (!isSwitch) {
        for (const [name, handler] of Object.entries(listeners)) root.removeEventListener(name, handler)
      }
    }
  }, [selected])

  return <div ref={track} className={'home-track ' + className} {...props}>{children}</div>
}

function anchorPress(event) {
  const control = event.target.closest('a, button')
  if (!control || !event.isPrimary || event.button !== 0) return
  const box = control.getBoundingClientRect()
  control.style.setProperty('--press-origin', (event.clientX - box.left) + 'px ' + (event.clientY - box.top) + 'px')
}

function ContextRow({ item, mode }) {
  const learning = mode === 'learning'
  const classHref = learning ? '/student/classes/' + item.id : '/classes/' + item.id
  const resources = learning ? getStudentVisibleResources(item.id) : []
  const visibleResourceCount = resources.length
  const detail = activityDetail(item, mode)

  return (
    <div className="home-row grid min-h-[72px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1.5fr)_minmax(110px,.75fr)_auto_auto]">
      <Link to={classHref} className="focus-ring group flex min-w-0 items-center gap-3 rounded-[8px]">
        <ClassIcon item={item} mode={mode} compact />
        <div className="min-w-0">
          <h3 title={item.title} className="line-clamp-2 break-words text-[15px] leading-[22px] font-semibold tracking-[-0.015em] text-ink group-hover:text-brand">{item.title}</h3>
          <p className="mt-0.5 truncate text-[13px] text-muted" title={classDetails(item)}>{classDetails(item)}</p>
        </div>
      </Link>

      <div className="col-span-2 min-w-0 pl-[52px] sm:col-span-1 sm:pl-0">
        {detail && <p className="truncate text-[12px] font-medium text-[#42516A]">{detail}</p>}
        {learning ? (
          <Link
            to={'/student/classes/' + item.id + '/resources'}
            className="focus-ring mt-1 inline-flex items-center gap-1.5 rounded-[5px] text-[12px] font-semibold text-brand hover:underline"
          >
            <FileText size={12.5} strokeWidth={1.8} />
            {visibleResourceCount} {visibleResourceCount === 1 ? 'material' : 'materials'}
          </Link>
        ) : (
          <p className="inline-flex items-center gap-1.5 text-[13px] text-muted">
            <UsersRound size={12.5} strokeWidth={1.8} aria-hidden="true" />
            {item.students || 0} {item.students === 1 ? 'student' : 'students'}
          </p>
        )}
      </div>

      <div className="col-start-2 row-start-1 sm:col-auto sm:row-auto">
        <StatusPill item={item} />
      </div>

      <Link
        to={classHref}
        aria-label={'Open ' + item.title}
        className="focus-ring hidden h-10 w-10 place-items-center rounded-[8px] text-muted hover:bg-subtle hover:text-brand sm:grid"
      >
        <ChevronRight size={16} strokeWidth={1.8} />
      </Link>
    </div>
  )
}

function PrimaryContextPanel({ mode, items }) {
  const learning = mode === 'learning'
  const title = learning ? 'Your learning' : 'Teaching'
  const [query, setQuery] = useState('')
  const searchable = items.length > 4
  const term = searchable ? query.trim().toLowerCase() : ''
  const rows = term
    ? items.filter((item) => [item.title, item.context, item.subject].some((value) =>
        String(value || '').toLowerCase().includes(term)))
    : items.slice(0, 4)
  const viewAll = '/classes?view=' + (learning ? 'learning' : 'teaching')
  const Icon = learning ? BookOpen : Layers3

  return (
    <section className="home-panel overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <Icon size={17} strokeWidth={1.8} className={learning ? 'text-success' : 'text-[#1C3158]'} aria-hidden="true" />
          <h2>{title} <span className="home-count">· {items.length}</span></h2>
        </div>
        <div className="flex items-center gap-3">
          <Link to={viewAll} className="focus-ring whitespace-nowrap rounded-[7px] px-2 py-1 text-[13px] font-semibold text-brand hover:bg-brand-soft">
            View all
          </Link>
        </div>
      </div>

      {searchable && (
        <div className="border-b border-line px-4 py-2">
          <input type="search" aria-label={'Search ' + title.toLowerCase()} placeholder="Search classes"
            className="focus-ring min-h-10 w-full rounded-lg border border-line px-3 text-sm text-ink"
            value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
      )}
      {rows.length ? (
        <HomeTrack>
          {rows.map((item) => <ContextRow key={item.id} item={item} mode={mode} />)}
        </HomeTrack>
      ) : <p role="status" className="p-4 text-sm text-muted">No matching classes.</p>}
    </section>
  )
}

function MaterialsPanel({ materials }) {
  return (
    <section className="home-panel overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <FileText size={17} strokeWidth={1.8} className="text-brand" aria-hidden="true" />
          <h2>Materials</h2>
        </div>
        <Link to="/materials" className="focus-ring rounded-[7px] px-2 py-1 text-[13px] font-semibold text-brand hover:bg-brand-soft">
          View all
        </Link>
      </div>

      <HomeTrack className="divide-y divide-line">
          {materials.map((resource) => (
            <Link
              key={resource.classId + ':' + resource.id}
              to={'/student/resources/' + resource.id}
              className="home-row focus-ring group flex min-h-[64px] items-center gap-3 px-4 py-3"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand">
                <FileText size={16} strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold text-ink group-hover:text-brand">{resource.name}</span>
                <span className="mt-0.5 block truncate text-[13px] text-muted">{resource.classTitle}</span>
              </span>
              <ChevronRight size={14.5} strokeWidth={1.8} className="text-muted group-hover:text-brand" />
            </Link>
          ))}
      </HomeTrack>
    </section>
  )
}

function SecondaryContextPanel({ mode, items }) {
  const learning = mode === 'learning'
  const Icon = learning ? BookOpen : Layers3
  return (
    <section className="home-panel overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex min-h-[52px] items-center gap-2.5 border-b border-line px-4">
        <Icon size={17} strokeWidth={1.8} className={learning ? 'text-success' : 'text-[#1C3158]'} aria-hidden="true" />
        <h2>{learning ? 'Learning' : 'Teaching'} <span className="home-count">· {items.length}</span></h2>
      </div>

      <HomeTrack className="divide-y divide-line">
        {items.slice(0, 3).map((item) => (
          <Link
            key={item.id}
            to={(learning ? '/student/classes/' : '/classes/') + item.id}
            className="home-row focus-ring group flex min-h-[66px] items-center gap-3 px-4 py-3"
          >
            <ClassIcon item={item} mode={mode} compact />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold text-ink group-hover:text-brand">{item.title}</p>
              <p className="mt-0.5 truncate text-[13px] text-muted">{item.subject || item.context || 'Class'}</p>
            </div>
            <ChevronRight size={15} strokeWidth={1.8} className="text-muted group-hover:text-brand" />
          </Link>
        ))}
      </HomeTrack>
    </section>
  )
}

function greetingForNow() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function WorkspaceHome() {
  const directory = useClassroomDirectory()
  const authRevision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  const session = getAuthSession()
  const teachingAccess = getTeachingAccess(session?.userId)
  const teachingEnabled = hasTeachingAccess(session?.userId)
  const teaching = teachingEnabled
    ? getTeachingClassIds(session?.userId).map(resolveClass).filter(Boolean)
    : []
  const learning = getLearningClassIds(session?.userId).map(resolveClass).filter(Boolean)
  const [view, setView] = useState(null)
  const canSwitch = teaching.length > 0 && learning.length > 0
  const selected = canSwitch ? view : null
  const defaultFocus = chooseFocus(teaching, learning)
  const learnerFocus = chooseFocus([], learning)
  const showLiveLesson = learnerFocus?.item.state === 'live' && defaultFocus?.item.state !== 'live'
  const candidateFocus = selected === 'teaching' ? chooseFocus(teaching, [])
    : selected === 'learning' || showLiveLesson ? learnerFocus : defaultFocus
  const focus = teaching.length > 1 && candidateFocus?.mode === 'teaching' && candidateFocus.item.state !== 'live' ? null : candidateFocus
  const creationAvailable = canCreateClass(session?.userId)
  const [memoryRevision, setMemoryRevision] = useState(0)
  const [memoryState, setMemoryState] = useState(null)
  const [memoryRetry, setMemoryRetry] = useState(0)
  const focusedClassId = focus?.mode === 'teaching' ? focus.item.id : ''
  const focusedServerClass = Boolean(focusedClassId && focus.item.serverBacked)

  useEffect(() => subscribeToClassMemories(() => setMemoryRevision((revision) => revision + 1)), [])

  useLayoutEffect(() => {
    if (!focusedClassId || !focusedServerClass) {
      setMemoryState(null)
      return undefined
    }
    // Home needs only a review link, never a full lesson snapshot. Keep
    // this result separate from the local replay cache, scoped to the
    // focused class and verified auth revision (including same-account login).
    let active = true
    const scope = { classId: focusedClassId, authRevision }
    setMemoryState({ ...scope, status: 'loading', memory: null, error: '' })
    fetchTeacherMemorySummaryPage(focusedClassId, 1, 1).then((result) => {
      if (!active || getAuthRevision() !== authRevision) return
      setMemoryState({
        ...scope,
        status: result.ok ? 'ready' : 'error',
        memory: result.ok ? result.memories[0] || null : null,
        error: result.ok ? '' : result.error || 'Could not load saved lessons.',
      })
    })
    return () => { active = false }
  }, [focusedClassId, focusedServerClass, authRevision, memoryRetry])

  const verifiedScope = memoryState?.classId === focusedClassId &&
    memoryState?.authRevision === authRevision
  const memoryLoading = focusedServerClass && (!verifiedScope || memoryState.status === 'loading')
  const memoryError = focusedServerClass && verifiedScope ? memoryState.error : ''
  const latestMemory = !focusedClassId ? null : focusedServerClass
    ? (verifiedScope && memoryState.status === 'ready' ? memoryState.memory : null)
    : getLatestClassMemory(focusedClassId)
  void memoryRevision

  const primaryMode = selected || focus?.mode || (teaching.length ? 'teaching' : 'learning')
  const primarySource = primaryMode === 'teaching' ? teaching : learning
  const primaryItems = focus?.item
    ? [
        focus.item,
        ...primarySource.filter((item) => item.id !== focus.item.id),
      ]
    : primarySource
  const secondaryMode = primaryMode === 'teaching' ? 'learning' : 'teaching'
  const secondaryItems = secondaryMode === 'teaching' ? teaching : learning

  const materials = collectMaterials(learning)
  const hasSidePanel = secondaryItems.length > 0 || materials.length > 0
  const empty = !teaching.length && !learning.length
  const checking = session?.authSource === 'django' && directory.status !== 'ready'
  if (empty) {
    return (
      <WorkspaceShell mode="home" label="Home" hideClassShortcuts>
        <div onPointerDownCapture={anchorPress} className="kakshya-home ui-container-workspace ui-page">
          {checking ? (
            <>
              <h1 className="mb-3 ui-section-title text-ink">
                {directory.status === 'error' ? 'Could not verify your classes' : 'Your classes'}
              </h1>
              <ClassroomLoadNotice directory={directory} compact />
            </>
          ) : <FirstClass name={session?.name?.split(' ')[0] || 'there'}
            creationAvailable={creationAvailable} status={teachingAccess.status} />}
        </div>
      </WorkspaceShell>
    )
  }

  return (
    <WorkspaceShell mode="home" label="Home">
      <div onPointerDownCapture={anchorPress} className="kakshya-home ui-container-workspace ui-page">
        <ClassroomLoadNotice directory={directory} compact />
        <header className="workspace-greeting relative mb-4 flex flex-wrap items-center justify-between gap-2">
          <h1 className="ui-page-title min-w-0 break-words text-ink">
            {greetingForNow()}, {session?.name?.split(' ')[0] || 'there'}
          </h1>
          <div className={'flex flex-wrap items-center gap-2' + (teachingEnabled ? '' : ' sm:hidden')}>
            <Link to="/join" className="focus-ring inline-flex min-h-11 items-center rounded-lg bg-brand px-3 text-sm font-semibold text-white sm:hidden">Join class</Link>
            {creationAvailable && <Link to="/classes/new" className="focus-ring inline-flex min-h-11 items-center rounded-lg border border-line bg-white px-3 text-sm font-semibold sm:hidden">Create class</Link>}
            {teachingEnabled && <>
              <Link to="/my-routine" className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-white px-3 text-sm font-semibold text-[#475467]">
                <CalendarDays size={16} /> My routine
              </Link>
              <DailyBoardPin label="Board PIN" />
            </>}
          </div>
        </header>

        {canSwitch && (
          <HomeTrack selected={primaryMode} className="home-views" role="group" aria-label="Primary classes">
            {['learning', 'teaching'].map((mode) => (
              <button key={mode} type="button" className="focus-ring"
                aria-pressed={primaryMode === mode} onClick={() => setView(mode)}>
                {mode === 'learning' ? 'Learning' : 'Teaching'}
              </button>
            ))}
          </HomeTrack>
        )}

        {focus && <div className="home-focus">
          <FocusPanel focus={focus}
            latestMemory={latestMemory} memoryLoading={memoryLoading} memoryError={memoryError}
            onRetryMemory={() => setMemoryRetry((value) => value + 1)} />
        </div>}

        {primaryItems.length ? (
          <div className={'home-grid mt-4 grid items-start gap-4 ' +
            (hasSidePanel ? 'xl:grid-cols-[minmax(0,1fr)_minmax(260px,30%)]' : '')}>
            <PrimaryContextPanel key={primaryMode + ':' + session?.userId} mode={primaryMode} items={primaryItems} />
            {hasSidePanel && (
              <div className="min-w-0 space-y-4">
                {secondaryItems.length > 0 && <SecondaryContextPanel mode={secondaryMode} items={secondaryItems} />}
                {materials.length > 0 && <MaterialsPanel materials={materials} />}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </WorkspaceShell>
  )
}

export default WorkspaceHome
