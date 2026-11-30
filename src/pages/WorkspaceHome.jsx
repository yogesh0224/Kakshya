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
  Plus,
  Radio,
  SquareTerminal,
  UsersRound,
  Video,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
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

  const Icon = mode === 'learning' ? BookOpen : iconMap[item.icon] || GraduationCap
  const box = compact ? 'h-10 w-10' : 'h-[52px] w-[52px]'
  const iconSize = compact ? 18 : 22

  const tone =
    mode === 'learning'
      ? 'bg-success-soft text-success'
      : item.archived
        ? 'bg-[#F2F4F7] text-muted'
        : item.state === 'live'
          ? 'bg-success-soft text-success'
          : item.state === 'setup'
            ? 'bg-attention-soft text-attention'
            : 'bg-brand-soft text-brand'

  return (
    <span className={'grid shrink-0 place-items-center rounded-[11px] ' + box + ' ' + tone}>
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

  const tone = item.archived || item.operationalStatus === 'archived' || item.operationalStatus === 'suspended'
    ? 'bg-[#F2F4F7] text-muted'
    : item.state === 'live'
      ? 'bg-success-soft text-success-strong'
      : item.state === 'setup'
        ? 'bg-attention-soft text-attention-strong'
        : 'bg-brand-soft text-brand'

  const dot = item.archived || item.operationalStatus === 'archived' || item.operationalStatus === 'suspended'
    ? 'bg-[#98A2B3]'
    : item.state === 'live'
      ? 'bg-success'
      : item.state === 'setup'
        ? 'bg-attention'
        : 'bg-brand'

  return (
    <span className={'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ' + tone}>
      <span className={'h-1.5 w-1.5 rounded-full ' + dot} />
      {label}
    </span>
  )
}

function activityDetail(item, mode) {
  if (item.state === 'live') {
    return mode === 'teaching'
      ? item.liveTopic || 'Class in progress'
      : item.liveTopic || 'Your class is live'
  }

  if (item.state === 'upcoming') return item.nextLabel || item.nextTopic || 'Upcoming class'
  if (item.state === 'setup') return item.setupMessage || 'Finish class setup'
  if (item.archived) return item.archivedLabel || 'Archived class'
  return item.nextLabel || item.nextTopic || 'Ready when you are'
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

function FocusPanel({ focus, creationAvailable, latestMemory = null, memoryLoading = false, memoryError = '', onRetryMemory }) {
  if (!focus) {
    return (
      <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
        <div className="flex min-h-[116px] flex-wrap items-center justify-between gap-5">
          <div>
            <p className="text-[12px] font-medium text-muted">Start here</p>
            <h2 className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-ink">Your Kakshya workspace is ready</h2>
            <p className="mt-1 text-[12px] leading-5 text-muted">Join a class to learn, or create one to teach.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={creationAvailable ? '/classes/new' : '/teach'} className="focus-ring inline-flex h-9 items-center gap-2 rounded-control border border-line bg-white px-3 text-[12px] font-semibold text-[#42516A] hover:bg-subtle">
              <Plus size={14.5} strokeWidth={2} />
              {creationAvailable ? 'Create class' : 'Teach on Kakshya'}
            </Link>
            <Link to="/join" className="focus-ring inline-flex h-9 items-center gap-2 rounded-control bg-brand px-3 text-[12px] font-semibold text-white hover:bg-brand-strong">
              <BookOpen size={14.5} strokeWidth={1.8} />
              Join class
            </Link>
          </div>
        </div>
      </section>
    )
  }

  const { item, mode } = focus
  const learning = mode === 'learning'
  const live = item.state === 'live'
  const classHref = learning ? '/student/classes/' + item.id : '/classes/' + item.id
  const primaryHref = learning
    ? live ? '/student/classes/' + item.id + '/join' : classHref
    : live && !item.serverBacked ? '/classes/' + item.id + '/live' : '/classes/' + item.id + '/start'

  return (
    <section className="app-panel-interactive overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex h-[42px] items-center justify-between border-b border-line bg-[#FBFCFE] px-4">
        <div className="flex items-center gap-2">
          {live
            ? <Radio size={16} strokeWidth={1.9} className="text-success" aria-hidden="true" />
            : <CalendarDays size={16} strokeWidth={1.9} className="text-brand" aria-hidden="true" />}
          <p className="text-[12px] font-semibold text-ink">
            {live && !item.serverBacked ? 'Happening now' : learning ? 'Continue learning' : 'Your next teaching action'}
          </p>
        </div>
        <span className="text-[12px] font-medium text-muted">{learning ? 'Learning' : 'Teaching'}</span>
      </div>

      {/* Keep class identity full width: a long review title must never
          shrink the class name into a few characters. */}
      <div className="grid min-w-0 gap-4 p-4">
        <div className="flex min-w-0 items-start gap-3.5">
          <ClassIcon item={item} mode={mode} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <h2 className="min-w-0 break-words text-[19px] font-semibold leading-snug tracking-[-0.025em] text-ink">
                {item.title}
              </h2>
              <StatusPill item={item} />
            </div>
            <p className="mt-1 break-words text-[12px] text-muted">{item.context} · {item.subject}</p>
            <p className="mt-2 text-[12px] font-medium text-[#42516A]">{activityDetail(item, mode)}</p>
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-3">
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
            {learning ? live ? 'Join live class' : 'Open class'
              : live && !item.serverBacked ? 'Open live class' : 'Prepare to teach'}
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

function WorkspaceSummary({ teaching, learning }) {
  const live = [...teaching, ...learning].filter((item) => item.state === 'live').length

  const metrics = [
    { label: 'Learning', value: learning.length },
    { label: 'Teaching', value: teaching.length },
    { label: 'Live now', value: live },
  ]

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface px-4 py-3.5 shadow-panel">
      <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Workspace</p>
      <div className="mt-3 grid grid-cols-3 divide-x divide-line">
        {metrics.map((metric) => (
          <div key={metric.label} className="px-3 first:pl-0 last:pr-0">
            <p className="text-[20px] font-semibold tracking-[-0.04em] text-ink">{metric.value}</p>
            <p className="mt-0.5 text-[12px] font-semibold text-[#42516A]">{metric.label}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function ContextRow({ item, mode }) {
  const learning = mode === 'learning'
  const classHref = learning ? '/student/classes/' + item.id : '/classes/' + item.id
  const resources = learning ? getStudentVisibleResources(item.id) : []
  const visibleResourceCount = resources.length

  return (
    <div className="grid min-h-[82px] gap-3 border-b border-line px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1.35fr)_minmax(190px,.8fr)_118px_auto] sm:items-center">
      <Link to={classHref} className="focus-ring group flex min-w-0 items-center gap-3 rounded-[8px]">
        <ClassIcon item={item} mode={mode} compact />
        <div className="min-w-0">
          <h3 className="truncate text-[14px] font-semibold tracking-[-0.015em] text-ink group-hover:text-brand">{item.title}</h3>
          <p className="mt-0.5 truncate text-[12px] text-muted">{item.context} · {item.subject}</p>
        </div>
      </Link>

      <div className="min-w-0 pl-[52px] sm:pl-0">
        <p className="truncate text-[12px] font-medium text-[#42516A]">{activityDetail(item, mode)}</p>
        {learning ? (
          <Link
            to={'/student/classes/' + item.id + '/resources'}
            className="focus-ring mt-1 inline-flex items-center gap-1.5 rounded-[5px] text-[12px] font-semibold text-brand hover:underline"
          >
            <FileText size={12.5} strokeWidth={1.8} />
            {visibleResourceCount} {visibleResourceCount === 1 ? 'material' : 'materials'}
          </Link>
        ) : (
          <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] text-muted">
            <UsersRound size={12.5} strokeWidth={1.8} aria-hidden="true" />
            {item.students || 0} students
          </p>
        )}
      </div>

      <div className="pl-[52px] sm:pl-0">
        <StatusPill item={item} />
      </div>

      <Link
        to={classHref}
        aria-label={'Open ' + item.title}
        className="focus-ring hidden h-8 w-8 place-items-center rounded-[8px] text-muted hover:bg-subtle hover:text-brand sm:grid"
      >
        <ChevronRight size={16} strokeWidth={1.8} />
      </Link>
    </div>
  )
}

function PrimaryContextPanel({ mode, items }) {
  const learning = mode === 'learning'
  const title = learning ? 'Your learning' : 'Teaching'
  const subtitle = learning ? 'Classes, live sessions and materials' : 'Classes where you lead the room'
  const viewAll = '/classes?view=' + (learning ? 'learning' : 'teaching')
  const Icon = learning ? BookOpen : Layers3

  return (
    <section className="app-panel-interactive overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <Icon size={17} strokeWidth={1.8} className={learning ? 'text-success' : 'text-[#1C3158]'} aria-hidden="true" />
          <div>
            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">{title}</h2>
            <p className="text-[12px] text-muted">{subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {learning ? (
            <Link
              to="/join"
              className="focus-ring hidden rounded-[7px] px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft sm:inline-flex"
            >
              Join another
            </Link>
          ) : null}
          <Link to={viewAll} className="focus-ring rounded-[7px] px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft">
            View all
          </Link>
        </div>
      </div>

      <div>
        {items.slice(0, 4).map((item) => <ContextRow key={item.id} item={item} mode={mode} />)}
      </div>
    </section>
  )
}

function MaterialsPanel({ learning }) {
  const materials = collectMaterials(learning)

  // This is only a preview. The full Materials screen stays available
  // from navigation; an empty preview should not consume dashboard space.
  if (!materials.length) return null

  return (
    <section className="app-panel-interactive overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <FileText size={17} strokeWidth={1.8} className="text-brand" aria-hidden="true" />
          <div>
            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">Materials</h2>
            <p className="text-[12px] text-muted">Shared across your classes</p>
          </div>
        </div>
        <Link to="/materials" className="focus-ring rounded-[7px] px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft">
          View all
        </Link>
      </div>

      <div className="divide-y divide-line">
          {materials.map((resource) => (
            <Link
              key={resource.classId + ':' + resource.id}
              to={'/student/resources/' + resource.id}
              className="focus-ring group flex min-h-[64px] items-center gap-3 px-4 py-3 hover:bg-subtle"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand">
                <FileText size={16} strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-ink group-hover:text-brand">{resource.name}</span>
                <span className="mt-0.5 block truncate text-[12px] text-muted">{resource.classTitle}</span>
              </span>
              <ChevronRight size={14.5} strokeWidth={1.8} className="text-muted group-hover:text-brand" />
            </Link>
          ))}
      </div>
    </section>
  )
}

function SecondaryContextPanel({ mode, items, teachingEnabled, creationAvailable, teachingStatus }) {
  const learning = mode === 'learning'
  const title = learning ? 'Learning' : teachingEnabled ? 'Teaching' : 'Teach on Kakshya'
  const subtitle = learning
    ? 'Classes you join'
    : teachingEnabled
      ? 'Classes you lead'
      : teachingStatus === 'requested'
        ? 'Request under review'
        : 'Teaching access is intentional'
  const Icon = learning ? BookOpen : Layers3
  const actionTo = learning ? '/join' : creationAvailable ? '/classes/new' : '/teach'
  const actionLabel = learning
    ? 'Join a class'
    : creationAvailable
      ? 'Create class'
      : teachingStatus === 'requested'
        ? 'View request'
        : teachingEnabled
          ? 'Teaching access'
          : 'Request access'

  return (
    <section className="app-panel-interactive overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex min-h-[52px] items-center gap-2.5 border-b border-line px-4">
        <Icon size={17} strokeWidth={1.8} className={learning ? 'text-success' : 'text-[#1C3158]'} aria-hidden="true" />
        <div>
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">{title}</h2>
          <p className="text-[12px] text-muted">{subtitle}</p>
        </div>
      </div>

      {items.length ? (
        <div className="divide-y divide-line">
          {items.slice(0, 3).map((item) => (
            <Link
              key={item.id}
              to={(learning ? '/student/classes/' : '/classes/') + item.id}
              className="focus-ring group flex min-h-[66px] items-center gap-3 px-4 py-3 hover:bg-subtle"
            >
              <ClassIcon item={item} mode={mode} compact />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-ink group-hover:text-brand">{item.title}</p>
                <p className="mt-0.5 truncate text-[12px] text-muted">{item.subject || item.context || 'Class'}</p>
              </div>
              <ChevronRight size={15} strokeWidth={1.8} className="text-muted group-hover:text-brand" />
            </Link>
          ))}
        </div>
      ) : (
        <div className="p-4">
          <p className="text-[12px] font-semibold text-ink">
            {learning
              ? 'Join another class whenever you need.'
              : teachingEnabled
                ? 'Create another teaching space when you need one.'
                : teachingStatus === 'requested'
                  ? 'Your teaching request is being reviewed.'
                  : 'Want to teach on Kakshya?'}
          </p>
          <p className="mt-1 text-[12px] leading-4 text-muted">
            {learning
              ? 'Use a class code or invitation link.'
              : teachingEnabled
                ? 'Your teaching access is active.'
                : teachingStatus === 'requested'
                  ? 'You can keep learning while the team reviews your request.'
                  : 'Request access, complete a short onboarding and try the teaching workflow.'}
          </p>
          <Link
            to={actionTo}
            className="focus-ring mt-3 inline-flex h-9 items-center gap-2 rounded-control border border-line bg-white px-3 text-[12px] font-semibold text-brand hover:bg-brand-soft"
          >
            {learning ? <BookOpen size={14.5} strokeWidth={1.8} /> : <Plus size={14.5} strokeWidth={2} />}
            {actionLabel}
          </Link>
        </div>
      )}
    </section>
  )
}

function greetingForNow() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function workspaceGreetingCopy({ teaching, learning, teachingEnabled }) {
  if (teaching.length && learning.length) {
    return 'Everything you teach and learn is ready in one place.'
  }

  if (learning.length) {
    return 'Your classes, materials and live sessions are ready when you are.'
  }

  if (teaching.length) {
    return 'Your classes, students and teaching materials are ready.'
  }

  if (teachingEnabled) {
    return 'Create your first class or join one to start learning.'
  }

  return 'Join a class now, and teach later when you are ready.'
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
  const focus = chooseFocus(teaching, learning)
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

  const primaryMode = focus?.mode || (learning.length ? 'learning' : teaching.length ? 'teaching' : 'learning')
  const primarySource = primaryMode === 'teaching' ? teaching : learning
  const primaryItems = focus?.item
    ? [
        focus.item,
        ...primarySource.filter((item) => item.id !== focus.item.id),
      ]
    : primarySource
  const secondaryMode = primaryMode === 'teaching' ? 'learning' : 'teaching'
  const secondaryItems = secondaryMode === 'teaching' ? teaching : learning

  return (
    <WorkspaceShell>
      <div className="app-page-enter ui-container-workspace ui-page">
        <ClassroomLoadNotice directory={directory} compact />
        <section className="workspace-greeting relative mb-4 overflow-hidden rounded-[20px] px-4 py-4 text-center sm:py-5">
          <span className="workspace-greeting-orb workspace-greeting-orb-a" aria-hidden="true" />
          <span className="workspace-greeting-orb workspace-greeting-orb-b" aria-hidden="true" />

          <div className="relative z-10 mx-auto max-w-[760px]">
            <p className="workspace-greeting-kicker text-[12px] font-semibold uppercase tracking-[0.10em] text-brand">
              Your Kakshya
            </p>
            <h1 className="workspace-greeting-title mt-1.5 text-[27px] font-semibold leading-[34px] tracking-[-0.045em] text-ink sm:text-[31px] sm:leading-[38px]">
              {greetingForNow()},{' '}
              <span className="workspace-greeting-name">
                {session?.name?.split(' ')[0] || 'there'}
              </span>
              <span className="text-brand">.</span>
            </h1>
            <p className="workspace-greeting-copy mx-auto mt-2 max-w-[620px] text-[13px] leading-5 text-muted sm:text-[13.5px]">
              {workspaceGreetingCopy({ teaching, learning, teachingEnabled })}
            </p>
          </div>
        </section>

        <div className="app-stagger grid gap-3.5 xl:grid-cols-[minmax(0,1.45fr)_minmax(330px,.55fr)]">
          {session?.authSource === 'django' &&
            directory.status !== 'ready' && !teaching.length && !learning.length ? (
            <section role={directory.status === 'error' ? 'alert' : 'status'} className="rounded-panel border border-line bg-white p-6 text-[13px] text-muted shadow-panel">
              {directory.status === 'error'
                ? 'Could not verify your classes. Use Retry classes above; this is not an empty workspace.'
                : 'Fetching your teaching and learning classes…'}
            </section>
          ) : <FocusPanel focus={focus} creationAvailable={creationAvailable}
            latestMemory={latestMemory} memoryLoading={memoryLoading} memoryError={memoryError}
            onRetryMemory={() => setMemoryRetry((value) => value + 1)} />}
          <WorkspaceSummary teaching={teaching} learning={learning} />
        </div>

        {primaryItems.length ? (
          <div className="app-stagger mt-3.5 grid gap-3.5 xl:grid-cols-[minmax(0,1.55fr)_minmax(330px,.65fr)] xl:items-start">
            <PrimaryContextPanel mode={primaryMode} items={primaryItems} />

            <div className="space-y-3.5">
              {learning.length && primaryMode === 'teaching' ? <MaterialsPanel learning={learning} /> : null}
              <SecondaryContextPanel
                mode={secondaryMode}
                items={secondaryItems}
                teachingEnabled={teachingEnabled}
                creationAvailable={creationAvailable}
                teachingStatus={teachingAccess.status}
              />
            </div>
          </div>
        ) : directory.status === 'loading' ? null : (
          <div className="app-stagger mt-3.5 grid gap-3.5 md:grid-cols-2">
            <SecondaryContextPanel
              mode="learning"
              items={[]}
              teachingEnabled={teachingEnabled}
              creationAvailable={creationAvailable}
              teachingStatus={teachingAccess.status}
            />
            <SecondaryContextPanel
              mode="teaching"
              items={[]}
              teachingEnabled={teachingEnabled}
              creationAvailable={creationAvailable}
              teachingStatus={teachingAccess.status}
            />
          </div>
        )}
      </div>
    </WorkspaceShell>
  )
}

export default WorkspaceHome
