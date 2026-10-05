import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Code2,
  Database,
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
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { classesPage } from '../data/classesPage'
import { getCreatedClasses } from '../lib/localClasses'
import { getAuthSession } from '../lib/localAuth'
import { getLearningClassIds, getTeachingClassIds } from '../lib/localMemberships'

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
  if (item.archived) return 'Archived'
  if (item.state === 'live') return 'Live now'
  if (item.state === 'setup') return 'Setup needed'
  if (item.state === 'noSchedule') return 'Ready'
  return 'Upcoming'
}

function StatusPill({ item, mode = 'teaching' }) {
  const label = statusLabel(item)

  const tone = item.archived
    ? 'bg-[#F2F4F7] text-muted'
    : item.state === 'live'
      ? 'bg-success-soft text-success-strong'
      : item.state === 'setup'
        ? 'bg-attention-soft text-attention-strong'
        : mode === 'learning'
          ? 'bg-success-soft text-success-strong'
          : 'bg-brand-soft text-brand'

  const dot = item.archived
    ? 'bg-[#98A2B3]'
    : item.state === 'live'
      ? 'bg-success'
      : item.state === 'setup'
        ? 'bg-attention'
        : mode === 'learning'
          ? 'bg-success'
          : 'bg-brand'

  return (
    <span className={'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ' + tone}>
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

  if (item.state === 'upcoming') {
    return item.nextLabel || item.nextTopic || 'Upcoming class'
  }

  if (item.state === 'setup') return item.setupMessage || 'Finish class setup'
  if (item.archived) return item.archivedLabel || 'Archived class'
  return item.nextLabel || item.nextTopic || 'Ready when you are'
}

function chooseFocus(teaching, learning) {
  const candidates = [
    ...teaching.filter((item) => !item.archived).map((item) => ({ item, mode: 'teaching' })),
    ...learning.filter((item) => !item.archived).map((item) => ({ item, mode: 'learning' })),
  ]

  const priority = { live: 0, upcoming: 1, setup: 2, noSchedule: 3 }
  return candidates.sort((a, b) => (priority[a.item.state] ?? 4) - (priority[b.item.state] ?? 4))[0] || null
}

function FocusPanel({ focus }) {
  if (!focus) {
    return (
      <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
        <div className="flex min-h-[116px] items-center justify-between gap-5">
          <div>
            <p className="text-[11px] font-medium text-muted">Start here</p>
            <h2 className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-ink">Your Kakshya workspace is ready</h2>
            <p className="mt-1 text-[11px] leading-5 text-muted">Create a class to teach, or join one to learn.</p>
          </div>
          <div className="hidden gap-2 sm:flex">
            <Link to="/join" className="focus-ring inline-flex h-9 items-center gap-2 rounded-control border border-line bg-white px-3 text-[11px] font-semibold text-[#42516A] hover:bg-subtle">
              <BookOpen size={14.5} strokeWidth={1.8} />
              Join class
            </Link>
            <Link to="/classes/new" className="focus-ring inline-flex h-9 items-center gap-2 rounded-control bg-brand px-3 text-[11px] font-semibold text-white hover:bg-brand-strong">
              <Plus size={14.5} strokeWidth={2} />
              Create class
            </Link>
          </div>
        </div>
      </section>
    )
  }

  const { item, mode } = focus
  const learning = mode === 'learning'
  const live = item.state === 'live'
  const href = learning
    ? live
      ? '/student/classes/' + item.id + '/live/join'
      : '/student/classes/' + item.id
    : live
      ? '/classes/' + item.id + '/live'
      : '/classes/' + item.id

  return (
    <section className={'overflow-hidden rounded-panel border bg-surface shadow-panel ' + (live ? 'border-success/30' : learning ? 'border-success/20' : 'border-brand/20')}>
      <div className={'flex h-[42px] items-center justify-between border-b px-4 ' + (live ? 'border-success/20 bg-success-soft/60' : learning ? 'border-success/15 bg-success-soft/35' : 'border-brand/15 bg-brand-soft/45')}>
        <div className="flex items-center gap-2">
          {live
            ? <Radio size={16} strokeWidth={1.9} className="text-success" aria-hidden="true" />
            : <CalendarDays size={16} strokeWidth={1.9} className={learning ? 'text-success' : 'text-brand'} aria-hidden="true" />}
          <p className="text-[11px] font-semibold text-ink">
            {live ? (learning ? 'Live class' : 'Live teaching') : learning ? 'Next in learning' : 'Next in teaching'}
          </p>
        </div>
        <span className="text-[9.5px] font-semibold text-muted">{learning ? 'Learning' : 'Teaching'}</span>
      </div>

      <div className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_180px] md:items-center">
        <div className="flex min-w-0 items-center gap-3.5">
          <ClassIcon item={item} mode={mode} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[19px] font-semibold tracking-[-0.025em] text-ink">{item.title}</h2>
              <StatusPill item={item} mode={mode} />
            </div>
            <p className="mt-1 truncate text-[11px] text-muted">{item.context} · {item.subject}</p>
            <p className="mt-2 text-[11px] font-medium text-[#42516A]">{activityDetail(item, mode)}</p>
          </div>
        </div>

        <Link
          to={href}
          className={'focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control px-4 text-[11.5px] font-semibold text-white ' + (learning || live ? 'bg-success hover:bg-success-strong' : 'bg-brand hover:bg-brand-strong')}
        >
          {live ? <Video size={16} strokeWidth={2} /> : <ArrowRight size={15} strokeWidth={2} />}
          {live ? (learning ? 'Join live class' : 'Open live class') : 'Open class'}
        </Link>
      </div>
    </section>
  )
}

function WorkspaceSummary({ teaching, learning }) {
  const activeTeaching = teaching.filter((item) => !item.archived).length
  const live = [...teaching, ...learning].filter((item) => item.state === 'live').length

  const metrics = [
    { label: 'Teaching', value: teaching.length, detail: activeTeaching + ' active' },
    { label: 'Learning', value: learning.length, detail: learning.length ? 'joined classes' : 'none yet' },
    { label: 'Live now', value: live, detail: live ? 'active class' : 'nothing live' },
  ]

  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
      <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted">Workspace</p>
      <div className="mt-3 grid grid-cols-3 divide-x divide-line">
        {metrics.map((metric) => (
          <div key={metric.label} className="px-3 first:pl-0 last:pr-0">
            <p className="text-[21px] font-semibold tracking-[-0.04em] text-ink">{metric.value}</p>
            <p className="mt-0.5 text-[10px] font-semibold text-[#42516A]">{metric.label}</p>
            <p className="mt-0.5 hidden text-[9px] text-muted sm:block">{metric.detail}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function ContextRow({ item, mode }) {
  const learning = mode === 'learning'
  const href = learning ? '/student/classes/' + item.id : '/classes/' + item.id

  return (
    <Link
      to={href}
      className="ui-transition focus-ring group grid min-h-[78px] gap-3 border-b border-line px-4 py-3 last:border-b-0 hover:bg-subtle/70 sm:grid-cols-[minmax(0,1.4fr)_minmax(190px,.8fr)_118px_22px] sm:items-center"
    >
      <div className="flex min-w-0 items-center gap-3">
        <ClassIcon item={item} mode={mode} compact />
        <div className="min-w-0">
          <h3 className="truncate text-[13.5px] font-semibold tracking-[-0.015em] text-ink group-hover:text-brand">{item.title}</h3>
          <p className="mt-0.5 truncate text-[10.5px] text-muted">{item.context} · {item.subject}</p>
        </div>
      </div>

      <div className="min-w-0 pl-[52px] sm:pl-0">
        <p className="truncate text-[10.5px] font-medium text-[#42516A]">{activityDetail(item, mode)}</p>
        {learning ? (
          <p className="mt-1 text-[9.5px] text-muted">Open class resources and live sessions</p>
        ) : (
          <p className="mt-1 inline-flex items-center gap-1.5 text-[9.5px] text-muted">
            <UsersRound size={12.5} strokeWidth={1.8} aria-hidden="true" />
            {item.students || 0} students
          </p>
        )}
      </div>

      <div className="pl-[52px] sm:pl-0">
        <StatusPill item={item} mode={mode} />
      </div>

      <ChevronRight size={16} strokeWidth={1.8} className="hidden text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand sm:block" />
    </Link>
  )
}

function PrimaryContextPanel({ mode, items }) {
  const learning = mode === 'learning'
  const title = learning ? 'Your learning' : 'Teaching'
  const subtitle = learning ? 'Classes you are part of' : 'Classes where you lead the room'
  const viewAll = learning ? '/student/classes' : '/classes'
  const Icon = learning ? BookOpen : Layers3

  return (
    <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex min-h-[54px] items-center justify-between gap-3 border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <Icon size={17} strokeWidth={1.8} className={learning ? 'text-success' : 'text-[#1C3158]'} aria-hidden="true" />
          <div>
            <h2 className="text-[14px] font-semibold text-ink">{title}</h2>
            <p className="text-[10px] text-muted">{subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[9.5px] font-medium text-muted">{items.length} {items.length === 1 ? 'class' : 'classes'}</span>
          <Link to={viewAll} className="focus-ring rounded-[6px] px-1.5 py-1 text-[10px] font-semibold text-brand hover:bg-brand-soft">
            View all
          </Link>
        </div>
      </div>

      {items.length ? (
        <div>
          {items.map((item) => <ContextRow key={item.id} item={item} mode={mode} />)}
        </div>
      ) : null}
    </section>
  )
}

function SecondaryContextPanel({ mode, items }) {
  const learning = mode === 'learning'
  const title = learning ? 'Learning' : 'Teaching'
  const subtitle = learning ? 'Classes you join' : 'Classes you lead'
  const Icon = learning ? BookOpen : Layers3
  const actionTo = learning ? '/join' : '/classes/new'
  const actionLabel = learning ? 'Join a class' : 'Create a class'

  return (
    <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex min-h-[52px] items-center gap-2.5 border-b border-line px-4">
        <Icon size={17} strokeWidth={1.8} className={learning ? 'text-success' : 'text-[#1C3158]'} aria-hidden="true" />
        <div>
          <h2 className="text-[13.5px] font-semibold text-ink">{title}</h2>
          <p className="text-[9.5px] text-muted">{subtitle}</p>
        </div>
      </div>

      {items.length ? (
        <div className="divide-y divide-line">
          {items.slice(0, 4).map((item) => (
            <Link
              key={item.id}
              to={(learning ? '/student/classes/' : '/classes/') + item.id}
              className="ui-transition focus-ring group flex min-h-[66px] items-center gap-3 px-4 py-3 hover:bg-subtle"
            >
              <ClassIcon item={item} mode={mode} compact />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-semibold text-ink group-hover:text-brand">{item.title}</p>
                <p className="mt-0.5 truncate text-[9.5px] text-muted">{item.subject || item.context || 'Class'}</p>
              </div>
              <ChevronRight size={15} strokeWidth={1.8} className="text-muted group-hover:text-brand" />
            </Link>
          ))}
        </div>
      ) : (
        <div className="p-4">
          <div className={'rounded-row p-3.5 ' + (learning ? 'bg-success-soft/45' : 'bg-brand-soft/45')}>
            <p className="text-[11px] font-semibold text-ink">
              {learning ? 'Want to learn in another class?' : 'Want to start teaching?'}
            </p>
            <p className="mt-1 text-[10px] leading-4 text-muted">
              {learning ? 'Join with a class code or invitation link.' : 'Create a class and you become its owner.'}
            </p>
          </div>
          <Link
            to={actionTo}
            className={'focus-ring mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-control border bg-white text-[10.5px] font-semibold ' + (learning ? 'border-success/30 text-success-strong hover:bg-success-soft' : 'border-brand/25 text-brand hover:bg-brand-soft')}
          >
            {learning ? <BookOpen size={14.5} strokeWidth={1.8} /> : <Plus size={14.5} strokeWidth={2} />}
            {actionLabel}
          </Link>
        </div>
      )}
    </section>
  )
}

function WorkspaceHome() {
  const session = getAuthSession()
  const teaching = getTeachingClassIds(session?.userId).map(resolveClass).filter(Boolean)
  const learning = getLearningClassIds(session?.userId).map(resolveClass).filter(Boolean)
  const focus = chooseFocus(teaching, learning)

  const primaryMode = teaching.length > 0 ? 'teaching' : 'learning'
  const primaryItems = primaryMode === 'teaching' ? teaching : learning
  const secondaryMode = primaryMode === 'teaching' ? 'learning' : 'teaching'
  const secondaryItems = secondaryMode === 'teaching' ? teaching : learning

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-[1500px] px-4 pb-7 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11.5px] font-medium leading-4 text-muted">Your workspace</p>
            <h1 className="mt-0.5 text-[25px] font-semibold leading-[31px] tracking-[-0.035em] text-ink">
              Welcome back, {session?.name?.split(' ')[0] || 'there'}
            </h1>
            <p className="mt-0.5 text-[12.5px] leading-5 text-muted">
              {teaching.length && learning.length
                ? 'Teaching and learning, together in one place.'
                : learning.length
                  ? 'Your classes, resources and live sessions are here.'
                  : teaching.length
                    ? 'Your teaching spaces and live classes are ready.'
                    : 'Create a class or join one to get started.'}
            </p>
          </div>
        </div>

        <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1.45fr)_minmax(330px,.55fr)]">
          <FocusPanel focus={focus} />
          <WorkspaceSummary teaching={teaching} learning={learning} />
        </div>

        {primaryItems.length ? (
          <div className="mt-3.5 grid gap-3.5 xl:grid-cols-[minmax(0,1.55fr)_minmax(330px,.65fr)] xl:items-start">
            <PrimaryContextPanel mode={primaryMode} items={primaryItems} />
            <SecondaryContextPanel mode={secondaryMode} items={secondaryItems} />
          </div>
        ) : (
          <div className="mt-3.5 grid gap-3.5 md:grid-cols-2">
            <SecondaryContextPanel mode="teaching" items={[]} />
            <SecondaryContextPanel mode="learning" items={[]} />
          </div>
        )}
      </div>
    </WorkspaceShell>
  )
}

export default WorkspaceHome
