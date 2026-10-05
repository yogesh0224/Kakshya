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
  Library,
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

function ClassIcon({ item, learning = false, size = 'normal' }) {
  const iconMap = {
    database: Database,
    laptop: Laptop,
    code: Code2,
    terminal: SquareTerminal,
    nodes: Network,
  }
  const Icon = learning ? BookOpen : iconMap[item.icon] || GraduationCap
  const dimensions = size === 'small' ? 'h-10 w-10' : 'h-12 w-12'
  const iconSize = size === 'small' ? 18 : 21

  const tone = learning
    ? 'bg-success-soft text-success-strong'
    : item.archived
      ? 'bg-[#F2F4F7] text-muted'
      : item.state === 'live'
        ? 'bg-success-soft text-success'
        : item.state === 'setup'
          ? 'bg-attention-soft text-attention'
          : 'bg-brand-soft text-brand'

  return (
    <span className={'grid shrink-0 place-items-center rounded-[11px] ' + dimensions + ' ' + tone}>
      <Icon size={iconSize} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

function StatusPill({ item }) {
  if (item.archived) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F4F7] px-2.5 py-1 text-[9px] font-semibold text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-[#98A2B3]" />
        Archived
      </span>
    )
  }

  if (item.state === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-[9px] font-semibold text-success-strong">
        <span className="h-1.5 w-1.5 rounded-full bg-success" />
        Live now
      </span>
    )
  }

  if (item.state === 'setup') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-attention-soft px-2.5 py-1 text-[9px] font-semibold text-attention-strong">
        <span className="h-1.5 w-1.5 rounded-full bg-attention" />
        Setup needed
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[9px] font-semibold text-brand">
      <span className="h-1.5 w-1.5 rounded-full bg-brand" />
      {item.state === 'noSchedule' ? 'Ready' : 'Upcoming'}
    </span>
  )
}

function teachingDetail(item) {
  if (item.state === 'live') return item.liveTopic || 'Class in progress'
  if (item.state === 'upcoming') return item.nextLabel || item.nextTopic || 'Upcoming class'
  if (item.state === 'setup') return item.setupMessage || 'Finish class setup'
  if (item.archived) return item.archivedLabel || 'Archived class'
  return item.nextLabel || 'No regular schedule'
}

function FocusPanel({ item }) {
  if (!item) {
    return (
      <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
        <p className="text-[11px] font-medium text-muted">Next step</p>
        <h2 className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-ink">Create your first class</h2>
        <p className="mt-1 text-[11px] leading-5 text-muted">Your teaching space starts when you create a class.</p>
        <Link
          to="/classes/new"
          className="focus-ring mt-4 inline-flex h-9 items-center gap-2 rounded-control bg-brand px-3.5 text-[11px] font-semibold text-white hover:bg-brand-strong"
        >
          <Plus size={15} strokeWidth={2} />
          Create class
        </Link>
      </section>
    )
  }

  const live = item.state === 'live'
  const href = live ? '/classes/' + item.id + '/live' : '/classes/' + item.id

  return (
    <section className={'overflow-hidden rounded-panel border bg-surface shadow-panel ' + (live ? 'border-success/30' : 'border-brand/20')}>
      <div className={'flex h-[42px] items-center justify-between border-b px-4 ' + (live ? 'border-success/20 bg-success-soft/60' : 'border-brand/15 bg-brand-soft/45')}>
        <div className="flex items-center gap-2">
          {live
            ? <Radio size={16} strokeWidth={1.9} className="text-success" aria-hidden="true" />
            : <CalendarDays size={16} strokeWidth={1.9} className="text-brand" aria-hidden="true" />}
          <p className="text-[11px] font-semibold text-ink">{live ? 'Live teaching' : 'Next teaching space'}</p>
        </div>
        <StatusPill item={item} />
      </div>

      <div className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_170px] md:items-center">
        <div className="flex min-w-0 items-center gap-3.5">
          <ClassIcon item={item} />
          <div className="min-w-0">
            <h2 className="truncate text-[19px] font-semibold tracking-[-0.025em] text-ink">{item.title}</h2>
            <p className="mt-0.5 truncate text-[10.5px] text-muted">{item.context} · {item.subject}</p>
            <p className="mt-2 text-[10.5px] font-medium text-[#42516A]">{teachingDetail(item)}</p>
          </div>
        </div>

        <Link
          to={href}
          className={'focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control px-4 text-[11.5px] font-semibold text-white ' + (live ? 'bg-success hover:bg-success-strong' : 'bg-brand hover:bg-brand-strong')}
        >
          {live ? <Video size={16} strokeWidth={2} /> : <ArrowRight size={15} strokeWidth={2} />}
          {live ? 'Open live class' : 'Open class'}
        </Link>
      </div>
    </section>
  )
}

function WorkspaceSummary({ teaching, learning }) {
  const activeTeaching = teaching.filter((item) => !item.archived).length
  const live = teaching.filter((item) => item.state === 'live').length

  const items = [
    { label: 'Teaching', value: teaching.length, detail: activeTeaching + ' active' },
    { label: 'Learning', value: learning.length, detail: learning.length ? 'joined classes' : 'none joined' },
    { label: 'Live now', value: live, detail: live ? 'class in progress' : 'nothing live' },
  ]

  return (
    <section className="rounded-panel border border-line bg-surface p-3.5 shadow-panel">
      <div className="mb-2.5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted">Across your workspace</p>
      </div>
      <div className="grid grid-cols-3 divide-x divide-line">
        {items.map((item) => (
          <div key={item.label} className="px-3 first:pl-1 last:pr-1">
            <p className="text-[22px] font-semibold tracking-[-0.04em] text-ink">{item.value}</p>
            <p className="mt-0.5 text-[9.5px] font-semibold text-[#42516A]">{item.label}</p>
            <p className="mt-0.5 hidden text-[8.5px] text-muted sm:block">{item.detail}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function TeachingRow({ item }) {
  return (
    <Link
      to={'/classes/' + item.id}
      className="ui-transition focus-ring group grid min-h-[78px] gap-3 border-b border-line px-3 py-3 last:border-b-0 hover:bg-subtle/70 sm:grid-cols-[minmax(0,1.35fr)_minmax(190px,.85fr)_118px_22px] sm:items-center"
    >
      <div className="flex min-w-0 items-center gap-3">
        <ClassIcon item={item} size="small" />
        <div className="min-w-0">
          <h3 className="truncate text-[13.5px] font-semibold tracking-[-0.015em] text-ink group-hover:text-brand">{item.title}</h3>
          <p className="mt-0.5 truncate text-[9.8px] text-muted">{item.context} · {item.subject}</p>
        </div>
      </div>

      <div className="min-w-0 pl-[52px] sm:pl-0">
        <p className="truncate text-[10px] font-medium text-[#42516A]">{teachingDetail(item)}</p>
        <p className="mt-1 inline-flex items-center gap-1.5 text-[9px] text-muted">
          <UsersRound size={12.5} strokeWidth={1.8} aria-hidden="true" />
          {item.students || 0} students
        </p>
      </div>

      <div className="pl-[52px] sm:pl-0">
        <StatusPill item={item} />
      </div>

      <ChevronRight size={16} strokeWidth={1.8} className="hidden text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand sm:block" />
    </Link>
  )
}

function TeachingPanel({ items }) {
  return (
    <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <Layers3 size={17} strokeWidth={1.8} className="text-[#1C3158]" aria-hidden="true" />
          <div>
            <h2 className="text-[14px] font-semibold text-ink">Teaching</h2>
            <p className="text-[9px] text-muted">Classes where you lead the room</p>
          </div>
        </div>
        <Link to="/classes" className="focus-ring rounded-[6px] px-1.5 py-1 text-[10px] font-semibold text-brand hover:bg-brand-soft">
          View all
        </Link>
      </div>

      {items.length ? (
        <div>
          {items.map((item) => <TeachingRow key={item.id} item={item} />)}
        </div>
      ) : (
        <div className="px-4 py-7 text-center">
          <p className="text-[11.5px] font-semibold text-ink">No teaching classes yet</p>
          <p className="mt-1 text-[9.5px] text-muted">Create a class and it will appear here.</p>
        </div>
      )}
    </section>
  )
}

function LearningPanel({ items }) {
  return (
    <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <BookOpen size={17} strokeWidth={1.8} className="text-success" aria-hidden="true" />
          <div>
            <h2 className="text-[14px] font-semibold text-ink">Learning</h2>
            <p className="text-[9px] text-muted">Classes where you participate</p>
          </div>
        </div>
        {items.length ? (
          <Link to="/student/classes" className="focus-ring rounded-[6px] px-1.5 py-1 text-[10px] font-semibold text-brand hover:bg-brand-soft">
            View all
          </Link>
        ) : null}
      </div>

      {items.length ? (
        <div className="divide-y divide-line">
          {items.slice(0, 4).map((item) => (
            <Link
              key={item.id}
              to={'/student/classes/' + item.id}
              className="ui-transition focus-ring group flex min-h-[68px] items-center gap-3 px-4 py-3 hover:bg-subtle"
            >
              <ClassIcon item={item} learning size="small" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-semibold text-ink group-hover:text-brand">{item.title}</p>
                <p className="mt-0.5 truncate text-[9px] text-muted">{item.subject || item.context || 'Class'}</p>
              </div>
              <ChevronRight size={15} strokeWidth={1.8} className="text-muted group-hover:text-brand" />
            </Link>
          ))}
        </div>
      ) : (
        <div className="px-4 py-5">
          <div className="flex items-start gap-3 rounded-row bg-success-soft/45 p-3.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-success-soft text-success">
              <BookOpen size={16} strokeWidth={1.8} />
            </span>
            <div>
              <p className="text-[10.5px] font-semibold text-ink">No learning classes yet</p>
              <p className="mt-1 text-[9.2px] leading-[14px] text-muted">Join with a class code or invitation link.</p>
            </div>
          </div>
          <Link
            to="/join"
            className="focus-ring mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-control border border-success/30 bg-white text-[10.5px] font-semibold text-success-strong hover:bg-success-soft"
          >
            <BookOpen size={14.5} strokeWidth={1.8} />
            Join a class
          </Link>
        </div>
      )}
    </section>
  )
}

function QuickActions() {
  const actions = [
    { label: 'Create a class', detail: 'Start a new teaching space', to: '/classes/new', icon: Plus, tone: 'bg-brand-soft text-brand' },
    { label: 'Join a class', detail: 'Use a class code or invite', to: '/join', icon: BookOpen, tone: 'bg-success-soft text-success' },
    { label: 'Open Library', detail: 'Reuse your teaching materials', to: '/library', icon: Library, tone: 'bg-secondary-soft text-secondary' },
  ]

  return (
    <section className="rounded-panel border border-line bg-surface p-3.5 shadow-panel">
      <h2 className="text-[12.5px] font-semibold text-ink">Quick actions</h2>
      <div className="mt-2 space-y-1">
        {actions.map(({ label, detail, to, icon: Icon, tone }) => (
          <Link
            key={label}
            to={to}
            className="ui-transition focus-ring group flex min-h-[54px] items-center gap-3 rounded-row px-2.5 py-2 hover:bg-subtle"
          >
            <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-[9px] ' + tone}>
              <Icon size={16} strokeWidth={1.8} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[10.5px] font-semibold text-ink">{label}</span>
              <span className="mt-0.5 block text-[8.8px] text-muted">{detail}</span>
            </span>
            <ChevronRight size={14} strokeWidth={1.8} className="text-muted group-hover:text-brand" />
          </Link>
        ))}
      </div>
    </section>
  )
}

function WorkspaceHome() {
  const session = getAuthSession()
  const teaching = getTeachingClassIds(session?.userId).map(resolveClass).filter(Boolean)
  const learning = getLearningClassIds(session?.userId).map(resolveClass).filter(Boolean)
  const activeTeaching = teaching.filter((item) => !item.archived)
  const focusClass =
    activeTeaching.find((item) => item.state === 'live') ||
    activeTeaching.find((item) => item.state === 'upcoming') ||
    activeTeaching[0] ||
    null

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-[1500px] px-4 pb-7 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11.5px] font-medium leading-4 text-muted">Your workspace</p>
            <h1 className="mt-0.5 text-[25px] font-semibold leading-[31px] tracking-[-0.035em] text-ink">
              Welcome back, {session?.name?.split(' ')[0] || 'there'}
            </h1>
            <p className="mt-0.5 text-[12.5px] leading-5 text-muted">
              Teaching and learning, together in one Kakshya account.
            </p>
          </div>

          <p className="hidden max-w-[300px] text-right text-[10px] leading-[16px] text-muted lg:block">
            Your role changes with the class. Your account does not.
          </p>
        </div>

        <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1.45fr)_minmax(330px,.55fr)]">
          <FocusPanel item={focusClass} />
          <WorkspaceSummary teaching={teaching} learning={learning} />
        </div>

        <div className="mt-3.5 grid gap-3.5 xl:grid-cols-[minmax(0,1.55fr)_minmax(330px,.65fr)] xl:items-start">
          <TeachingPanel items={teaching} />

          <div className="space-y-3.5">
            <LearningPanel items={learning} />
            <QuickActions />
          </div>
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default WorkspaceHome
