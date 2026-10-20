/**
 * @deprecated ARCHIVED DEMO-ERA UI
 * This standalone teacher home view is unrouted and superseded by WorkspaceHome.jsx and UnifiedClassesPage.jsx.
 */
import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  Code2,
  Copy,
  Database,
  EllipsisVertical,
  FileText,
  Laptop,
  Clock3,
  Settings2,
  SquareTerminal,
  TriangleAlert,
  UsersRound,
  Video,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { teacherHome } from '../data/teacherHome'

const scheduleClassRoutes = {
  'bca-dbms': 'bca-college-a',
  'web-tech': 'web-tech-revision',
  'dbms-tuition': 'dbms-tuition',
  'c-programming': 'c-programming-tuition',
}

function PanelHeader({ icon: Icon, title, action }) {
  return (
    <div className="flex h-8 items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon ? <Icon size={18} strokeWidth={1.8} className="shrink-0 text-[#1C3158]" aria-hidden="true" /> : null}
        <h2 className="truncate text-[15px] font-semibold leading-5 tracking-[-0.015em] text-ink">
          {title}
        </h2>
      </div>
      {action ? (
        <button
          type="button"
          className="ui-transition focus-ring shrink-0 rounded-[7px] px-1.5 py-1 text-[11.5px] font-semibold text-brand hover:bg-brand-soft"
        >
          {action}
        </button>
      ) : null}
    </div>
  )
}

function PageIntro() {
  const { intro } = teacherHome

  return (
    <div className="mb-3">
      <p className="text-[11.5px] font-medium leading-4 text-muted">{intro.eyebrow}</p>
      <h1 className="mt-0.5 text-[25px] font-semibold leading-[31px] tracking-[-0.035em] text-ink">
        {intro.title}
      </h1>
      <p className="mt-0.5 text-[12.5px] leading-5 text-muted">{intro.subtitle}</p>
    </div>
  )
}

function NextClassPanel() {
  const next = teacherHome.nextClass

  return (
    <section
      aria-labelledby="next-class-title"
      className="overflow-hidden rounded-panel border border-success/30 bg-surface shadow-panel"
    >
      <div className="flex h-[44px] items-center justify-between border-b border-success/20 bg-success-soft/60 px-[18px]">
        <div className="flex items-center gap-2.5">
          <CalendarDays size={18} strokeWidth={1.9} className="text-success" aria-hidden="true" />
          <h2 id="next-class-title" className="text-[15px] font-semibold text-ink">
            Next Class
          </h2>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-[11px] font-semibold text-success-strong">
          <span className="h-2 w-2 rounded-full bg-success" />
          Today
        </span>
      </div>

      <div className="px-[18px] py-3.5">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px] md:items-center">
          <div className="flex min-w-0 items-center gap-4">
            <div className="grid h-[64px] w-[64px] shrink-0 place-items-center rounded-[13px] bg-brand-soft text-brand">
              <Database size={29} strokeWidth={1.7} aria-hidden="true" />
            </div>

            <div className="min-w-0">
              <h3 className="truncate text-[22px] font-semibold leading-7 tracking-[-0.025em] text-ink">
                {next.title}
              </h3>
              <p className="mt-1 text-[12.5px] font-medium leading-5 text-ink">
                Today &nbsp;·&nbsp; <span className="tabular-nums">{next.time}</span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <UsersRound size={15} strokeWidth={1.8} aria-hidden="true" />
                  {next.studentCount} students
                </span>
                <span className="text-line-strong">|</span>
                <button
                  type="button"
                  className="ui-transition focus-ring inline-flex items-center gap-1.5 rounded-[6px] hover:text-brand"
                  aria-label={'Copy class code ' + next.classCode}
                >
                  Class code: <span className="font-semibold text-[#3A4964]">{next.classCode}</span>
                  <Copy size={13.5} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <Link
            to="/classes/dbms-tuition/start"
            className="ui-transition focus-ring inline-flex h-[44px] w-full items-center justify-center gap-2 rounded-control bg-success px-4 text-[14px] font-semibold text-white shadow-start hover:bg-success-strong"
          >
            <Video size={18} strokeWidth={2} aria-hidden="true" />
            Start Class
          </Link>
        </div>

        <button
          type="button"
          className="ui-transition focus-ring mt-2.5 flex h-[40px] w-full items-center gap-2.5 rounded-control bg-[#F5F7FB] px-3.5 text-left hover:bg-brand-soft/40"
        >
          <BookOpen size={16} strokeWidth={1.8} className="shrink-0 text-[#5B6780]" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-[11.5px] text-muted">
            Last taught:&nbsp;
            <span className="font-semibold text-[#34415B]">
              {next.lastTaught} — {next.lastPosition}
            </span>
          </span>
          <ChevronRight size={16} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}

function AttentionPanel() {
  return (
    <section
      aria-labelledby="attention-title"
      className="rounded-panel border border-line bg-surface p-3.5 shadow-panel"
    >
      <div className="mb-2.5 flex items-center gap-2.5">
        <TriangleAlert size={20} strokeWidth={1.9} className="text-attention" aria-hidden="true" />
        <h2 id="attention-title" className="text-[15px] font-semibold text-ink">
          Needs Attention
        </h2>
      </div>

      <div className="space-y-2">
        {teacherHome.attention.map((item) => {
          const isRequests = item.kind === 'requests'
          const Icon = isRequests ? UsersRound : Settings2

          return (
            <button
              key={item.id}
              type="button"
              className="ui-transition focus-ring flex min-h-[62px] w-full items-center gap-3 rounded-row border border-line bg-surface px-3 text-left hover:bg-subtle"
            >
              <span
                className={[
                  'grid h-10 w-10 shrink-0 place-items-center rounded-full',
                  isRequests ? 'bg-danger-soft text-danger' : 'bg-attention-soft text-attention',
                ].join(' ')}
              >
                <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-semibold leading-[18px] text-ink">
                  {item.title}
                </span>
                <span className="mt-0.5 block text-[10.5px] leading-[15px] text-muted">{item.meta}</span>
              </span>
              <ChevronRight size={16} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden="true" />
            </button>
          )
        })}
      </div>
    </section>
  )
}

function ResourceArtwork({ type }) {
  if (type === 'pdf') {
    return (
      <span className="relative grid h-[48px] w-[54px] shrink-0 place-items-end overflow-hidden rounded-[8px] bg-[#FDE9E7] pb-2" aria-hidden="true">
        <span className="absolute left-[12px] top-[8px] h-[38px] w-[32px] rounded-[5px] bg-danger" />
        <span className="absolute right-[10px] top-[8px] h-[12px] w-[12px] bg-[#FFC9C5] [clip-path:polygon(0_0,100%_100%,0_100%)]" />
        <span className="relative z-10 text-[11px] font-semibold text-white">PDF</span>
      </span>
    )
  }

  if (type === 'slides') {
    return (
      <span className="relative grid h-[48px] w-[54px] shrink-0 place-items-center overflow-hidden rounded-[8px] bg-[#FFF0E6]" aria-hidden="true">
        <span className="grid h-[38px] w-[32px] place-items-center rounded-[5px] bg-[#F05B2B] text-[18px] font-semibold text-white">
          P
        </span>
      </span>
    )
  }

  return (
    <span className="relative h-[48px] w-[72px] shrink-0 overflow-hidden rounded-[8px] border border-line bg-[#F7FAFF]" aria-hidden="true">
      <span className="absolute left-[8px] top-[11px] h-[16px] w-[23px] rounded-[2px] border border-brand/40 bg-white" />
      <span className="absolute right-[8px] top-[11px] h-[16px] w-[23px] rounded-[2px] border border-brand/40 bg-white" />
      <span className="absolute bottom-[7px] left-1/2 h-[17px] w-[26px] -translate-x-1/2 rounded-[2px] border border-brand/40 bg-white" />
      <span className="absolute left-[31px] top-[19px] h-px w-[16px] bg-brand/40" />
      <span className="absolute left-1/2 top-[26px] h-[8px] w-px -translate-x-1/2 bg-brand/40" />
    </span>
  )
}

function QuickResourcesPanel() {
  return (
    <section
      aria-labelledby="quick-resources-title"
      className="rounded-panel border border-line bg-surface px-4 py-2.5 shadow-panel"
    >
      <PanelHeader icon={FileText} title="Quick Resources" action="View all" />

      <div className="mt-2 grid gap-2.5 md:grid-cols-3">
        {teacherHome.resources.map((resource) => (
          <button
            key={resource.id}
            type="button"
            className="ui-transition focus-ring flex min-h-[64px] items-center gap-3 rounded-row border border-line bg-surface px-3 text-left hover:border-brand/25 hover:bg-subtle"
          >
            <ResourceArtwork type={resource.artwork} />
            <span className="min-w-0 flex-1">
              <span className="block text-[12.5px] font-semibold leading-[17px] text-ink">{resource.title}</span>
              <span className="mt-1 block text-[10.5px] leading-4 text-muted">
                {resource.size} &nbsp;·&nbsp; {resource.type}
              </span>
            </span>
            <EllipsisVertical size={17} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  )
}

function ClassTypeIcon({ type }) {
  const iconMap = {
    database: Database,
    laptop: Laptop,
    code: Code2,
    terminal: SquareTerminal,
  }
  const Icon = iconMap[type] || Database

  const toneMap = {
    database: 'bg-brand-soft text-brand',
    laptop: 'bg-[#EAF3FF] text-brand',
    code: 'bg-[#FFF0E6] text-[#E0561B]',
    terminal: 'bg-[#FFF0E6] text-[#E0561B]',
  }

  return (
    <span className={['grid h-9 w-9 shrink-0 place-items-center rounded-control', toneMap[type]].join(' ')}>
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

function TodaysClassesPanel() {
  return (
    <section
      aria-labelledby="today-classes-title"
      className="rounded-panel border border-line bg-surface px-4 py-2.5 shadow-panel"
    >
      <PanelHeader icon={CalendarDays} title="Today’s Classes" action="View all classes" />

      <div className="mt-2 divide-y divide-line">
        {teacherHome.todayClasses.map((item) => {
          const isNext = item.state === 'next'

          return (
            <div
              key={item.id}
              className={[
                'grid min-h-[48px] grid-cols-[40px_minmax(0,1.3fr)_132px_118px_28px] items-center gap-2.5 px-1.5',
                isNext ? 'rounded-row bg-success-soft/60' : '',
              ].join(' ')}
            >
              <ClassTypeIcon type={item.icon} />

              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-semibold leading-[18px] text-ink">{item.title}</p>
                <p className="mt-0.5 truncate text-[10px] leading-[14px] text-muted">
                  {item.students} students &nbsp;·&nbsp; Class code: {item.code}
                </p>
              </div>

              <div className="hidden min-w-0 md:block">
                <p className="text-[11px] font-semibold leading-4 text-ink">{item.day}</p>
                <p className="mt-0.5 truncate text-[10px] leading-[14px] text-muted tabular-nums">{item.time}</p>
              </div>

              <Link
                to={isNext ? '/classes/' + scheduleClassRoutes[item.id] + '/start' : '/classes/' + scheduleClassRoutes[item.id]}
                className={[
                  'ui-transition focus-ring hidden h-8 items-center justify-center gap-1.5 rounded-control px-3 text-[10.5px] font-semibold sm:inline-flex',
                  isNext
                    ? 'bg-success text-white shadow-start hover:bg-success-strong'
                    : 'border border-brand/20 bg-brand-soft/50 text-brand hover:bg-brand-soft',
                ].join(' ')}
              >
                {isNext ? <Video size={14} strokeWidth={2} aria-hidden="true" /> : null}
                {isNext ? 'Start Class' : 'View Details'}
              </Link>

              <button
                type="button"
                aria-label={'More options for ' + item.title}
                className="focus-ring grid h-8 w-8 place-items-center rounded-control text-muted hover:bg-subtle"
              >
                <EllipsisVertical size={16} strokeWidth={1.8} />
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function RecentClassesPanel() {
  return (
    <section
      aria-labelledby="recent-classes-title"
      className="rounded-panel border border-line bg-surface px-4 py-2.5 shadow-panel"
    >
      <PanelHeader icon={Clock3} title="Recent Classes" action="View all" />

      <div className="mt-2 divide-y divide-line">
        {teacherHome.recentClasses.map((item) => (
          <button
            key={item.id}
            type="button"
            className="ui-transition focus-ring flex min-h-[48px] w-full items-center gap-3 px-1 py-1.5 text-left hover:bg-subtle"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-success-soft text-success">
              <Check size={16} strokeWidth={2.1} aria-hidden="true" />
            </span>

            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11.5px] font-semibold leading-4 text-ink">{item.title}</span>
              <span className="mt-0.5 block truncate text-[10px] leading-[14px] text-muted">{item.className}</span>
            </span>

            <span className="shrink-0 text-[10px] text-muted">{item.date}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function TeacherHome() {
  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      <div className="mx-auto max-w-[1500px] px-4 pb-4 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <PageIntro />

        <div className="grid gap-3 xl:grid-cols-[minmax(0,1.85fr)_minmax(330px,.92fr)]">
          <NextClassPanel />
          <AttentionPanel />
        </div>

        <div className="mt-3">
          <QuickResourcesPanel />
        </div>

        <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.75fr)_minmax(310px,.92fr)]">
          <TodaysClassesPanel />
          <RecentClassesPanel />
        </div>
      </div>
    </AppShell>
  )
}

export default TeacherHome
