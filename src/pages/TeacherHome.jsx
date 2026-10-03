import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  Code2,
  Copy,
  Database,
  FileImage,
  FileText,
  Laptop,
  MoreHorizontal,
  Presentation,
  SquareTerminal,
  UsersRound,
  Video,
} from 'lucide-react'
import AppShell from '../components/AppShell'
import { teacherHome } from '../data/teacherHome'

function SectionHeader({ id, title, subtitle, action }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 id={id} className="text-[17px] font-semibold leading-6 tracking-[-0.018em] text-ink">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-[12px] leading-4 text-muted">{subtitle}</p> : null}
      </div>
      {action ? (
        <button
          type="button"
          className="ui-transition focus-ring shrink-0 rounded-control px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft"
        >
          {action}
        </button>
      ) : null}
    </div>
  )
}

function PageIntro() {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-[12px] font-medium leading-4 text-muted">{teacherHome.dateLabel}</p>
        <h1 className="mt-1 text-[31px] font-semibold leading-[38px] tracking-[-0.035em] text-ink">Today</h1>
        <p className="mt-1 text-[13px] leading-5 text-muted">{teacherHome.contextLabel}</p>
      </div>

      <button
        type="button"
        className="ui-transition focus-ring hidden h-10 items-center gap-2 rounded-control border border-line bg-surface px-3.5 text-[13px] font-semibold text-ink hover:bg-subtle md:flex"
      >
        <CalendarDays size={17} strokeWidth={1.8} aria-hidden="true" />
        Open calendar
      </button>
    </div>
  )
}

function NextClassCard() {
  const next = teacherHome.nextClass

  return (
    <section
      aria-labelledby="next-class-title"
      className="rounded-panel border border-success/25 bg-surface p-5 shadow-panel sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 text-[12px] font-semibold text-success">
          <span className="h-2 w-2 rounded-full bg-success" />
          NEXT CLASS
        </div>
        <span className="rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success">
          {next.startsIn}
        </span>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_220px] xl:items-center">
        <div className="min-w-0">
          <div className="flex items-start gap-4">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-row bg-brand-soft text-brand">
              <Database size={24} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="next-class-title"
                className="text-[25px] font-semibold leading-8 tracking-[-0.03em] text-ink sm:text-[28px]"
              >
                {next.title}
              </h2>
              <p className="mt-1 text-[14px] leading-5 text-muted">{next.subject}</p>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-muted">
                <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                  <Clock3 size={15} strokeWidth={1.8} aria-hidden="true" />
                  <span className="tabular-nums">{next.time}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Video size={15} strokeWidth={1.8} aria-hidden="true" />
                  {next.mode}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <UsersRound size={15} strokeWidth={1.8} aria-hidden="true" />
                  {next.studentCount} students
                </span>
                <button
                  type="button"
                  className="ui-transition focus-ring inline-flex items-center gap-1.5 rounded-[7px] text-muted hover:text-brand"
                  aria-label={'Copy class code ' + next.classCode}
                >
                  Code {next.classCode}
                  <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="ui-transition focus-ring mt-5 flex w-full items-center gap-3 rounded-row border border-line bg-subtle px-4 py-3 text-left hover:border-brand/25 hover:bg-brand-soft/40"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-surface text-brand">
              <BookOpen size={18} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-medium uppercase tracking-[0.05em] text-muted">
                Continue from last class
              </span>
              <span className="mt-0.5 block text-[13px] font-semibold leading-5 text-ink">
                {next.lastTaught} · {next.lastPosition}
              </span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden="true" />
          </button>
        </div>

        <div className="flex gap-2 xl:flex-col">
          <button
            type="button"
            className="ui-transition focus-ring inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-control bg-success px-4 text-[13px] font-semibold text-white hover:bg-success-strong"
          >
            <Video size={17} strokeWidth={2} aria-hidden="true" />
            Start class
          </button>
          <button
            type="button"
            className="ui-transition focus-ring inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-control border border-line bg-surface px-4 text-[13px] font-semibold text-ink hover:bg-subtle"
          >
            Open class
          </button>
        </div>
      </div>
    </section>
  )
}

function ResourcePreview({ type }) {
  if (type === 'diagram') {
    return (
      <div className="relative h-[62px] w-[100px] overflow-hidden rounded-[8px] border border-line bg-subtle" aria-hidden="true">
        <span className="absolute left-2 top-3 h-5 w-7 rounded-[3px] border border-brand/45 bg-surface" />
        <span className="absolute right-2 top-3 h-5 w-7 rounded-[3px] border border-brand/45 bg-surface" />
        <span className="absolute bottom-3 left-1/2 h-5 w-8 -translate-x-1/2 rounded-[3px] border border-brand/45 bg-surface" />
        <span className="absolute left-[36px] top-[22px] h-px w-[28px] bg-brand/40" />
        <span className="absolute left-[48px] top-[29px] h-[13px] w-px bg-brand/40" />
      </div>
    )
  }

  if (type === 'slides') {
    return (
      <div className="h-[62px] w-[100px] rounded-[8px] border border-line bg-surface p-2" aria-hidden="true">
        <span className="block text-[7px] font-semibold text-brand">2.3 Normalization</span>
        <span className="mt-2 block h-1.5 w-[72px] rounded-full bg-brand-soft" />
        <span className="mt-1 block h-1.5 w-[58px] rounded-full bg-subtle" />
        <div className="mt-2 flex gap-1">
          <span className="h-3.5 flex-1 rounded-[3px] bg-success-soft" />
          <span className="h-3.5 flex-1 rounded-[3px] bg-brand-soft" />
          <span className="h-3.5 flex-1 rounded-[3px] bg-secondary-soft" />
        </div>
      </div>
    )
  }

  return (
    <div className="h-[62px] w-[100px] rounded-[8px] border border-line bg-surface p-2" aria-hidden="true">
      <span className="block text-[7px] font-semibold text-ink">Database Notes</span>
      <span className="mt-2 block h-1.5 w-[70px] rounded-full bg-line" />
      <span className="mt-1 block h-1.5 w-[78px] rounded-full bg-subtle" />
      <span className="mt-1 block h-1.5 w-[62px] rounded-full bg-subtle" />
      <span className="mt-2 block h-2 w-[42px] rounded-[3px] bg-brand-soft" />
    </div>
  )
}

function ResourceTypeIcon({ type }) {
  const Icon = type === 'diagram' ? FileImage : type === 'slides' ? Presentation : FileText
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

function PreparedResources() {
  return (
    <section
      aria-labelledby="prepared-resources-title"
      className="rounded-panel border border-line bg-surface p-5 shadow-panel"
    >
      <SectionHeader
        id="prepared-resources-title"
        title="Prepared resources"
        subtitle="Ready for DBMS Tuition"
        action="View all"
      />

      <div className="mt-4 space-y-2">
        {teacherHome.resources.map((resource) => (
          <button
            key={resource.id}
            type="button"
            className="ui-transition focus-ring grid w-full grid-cols-[100px_minmax(0,1fr)_36px] items-center gap-3 rounded-row border border-line bg-surface p-2.5 text-left hover:border-brand/25 hover:bg-subtle"
          >
            <ResourcePreview type={resource.preview} />
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <ResourceTypeIcon type={resource.preview} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold leading-[18px] text-ink">
                    {resource.title}
                  </span>
                  <span className="mt-1 block text-[11px] leading-4 text-muted">
                    {resource.type} · {resource.size}
                  </span>
                </span>
              </span>
              <span className="mt-2 block text-[11px] leading-4 text-muted">{resource.detail}</span>
            </span>
            <span className="grid h-9 w-9 place-items-center rounded-control text-muted">
              <MoreHorizontal size={17} strokeWidth={1.8} aria-hidden="true" />
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

function ScheduleStatus({ state }) {
  if (state === 'completed') {
    return (
      <span className="grid h-7 w-7 place-items-center rounded-full bg-success-soft text-success" aria-label="Completed">
        <Check size={15} strokeWidth={2} />
      </span>
    )
  }

  if (state === 'next') {
    return (
      <span className="grid h-7 w-7 place-items-center rounded-full bg-success-soft" aria-label="Next class">
        <span className="h-2.5 w-2.5 rounded-full bg-success" />
      </span>
    )
  }

  return (
    <span className="grid h-7 w-7 place-items-center rounded-full bg-subtle" aria-label="Later today">
      <span className="h-2 w-2 rounded-full bg-muted/50" />
    </span>
  )
}

function ScheduleCard() {
  return (
    <section
      aria-labelledby="schedule-title"
      className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel"
    >
      <div className="px-5 pt-5">
        <SectionHeader id="schedule-title" title="Today’s schedule" subtitle="Classes and teaching sessions" action="View day" />
      </div>

      <div className="mt-3 px-3 pb-3">
        <div className="relative">
          <span className="absolute bottom-8 left-[30px] top-8 w-px bg-line" aria-hidden="true" />
          {teacherHome.schedule.map((item) => {
            const isNext = item.state === 'next'
            return (
              <button
                key={item.id}
                type="button"
                className={[
                  'ui-transition focus-ring relative grid w-full grid-cols-[44px_132px_minmax(0,1fr)_auto] items-center gap-3 rounded-row px-2.5 py-3 text-left',
                  isNext ? 'bg-success-soft/70' : 'hover:bg-subtle',
                ].join(' ')}
              >
                <span className="relative z-10 flex justify-center">
                  <ScheduleStatus state={item.state} />
                </span>
                <span>
                  <span className="block text-[12px] font-semibold leading-4 text-ink tabular-nums">{item.time}</span>
                  <span className={['mt-1 block text-[11px] leading-4', isNext ? 'font-semibold text-success' : 'text-muted'].join(' ')}>
                    {item.state === 'completed' ? 'Completed' : isNext ? 'Next class' : 'Later today'}
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold leading-5 text-ink">{item.title}</span>
                  <span className="mt-0.5 block truncate text-[11px] leading-4 text-muted">
                    {item.subject} · {item.mode}
                  </span>
                </span>
                <span
                  className={[
                    'hidden h-9 items-center rounded-control px-3 text-[12px] font-semibold sm:inline-flex',
                    isNext ? 'bg-success text-white' : 'border border-line bg-surface text-ink',
                  ].join(' ')}
                >
                  {isNext ? 'Start' : 'Open'}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function AttentionCard() {
  return (
    <section
      aria-labelledby="attention-title"
      className="rounded-panel border border-line bg-surface p-5 shadow-panel"
    >
      <SectionHeader id="attention-title" title="Needs attention" subtitle="Only items requiring action" />

      <div className="mt-4 divide-y divide-line">
        {teacherHome.attention.map((item) => {
          const isRequest = item.kind === 'requests'
          const Icon = isRequest ? UsersRound : CircleAlert
          return (
            <button
              key={item.id}
              type="button"
              className="ui-transition focus-ring flex w-full items-center gap-3 py-3.5 text-left first:pt-0 last:pb-0"
            >
              <span
                className={[
                  'grid h-10 w-10 shrink-0 place-items-center rounded-control',
                  isRequest ? 'bg-danger-soft text-danger' : 'bg-attention-soft text-attention',
                ].join(' ')}
              >
                <Icon size={18} strokeWidth={1.85} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold leading-5 text-ink">{item.title}</span>
                <span className="mt-0.5 block text-[11px] leading-4 text-muted">{item.meta}</span>
              </span>
              <ChevronRight size={17} className="shrink-0 text-muted" aria-hidden="true" />
            </button>
          )
        })}
      </div>
    </section>
  )
}

function ClassIcon({ type }) {
  const iconMap = {
    database: Database,
    laptop: Laptop,
    code: Code2,
    terminal: SquareTerminal,
  }
  const Icon = iconMap[type] || Database

  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

function ClassesStrip() {
  return (
    <section
      aria-labelledby="your-classes-title"
      className="rounded-panel border border-line bg-surface p-5 shadow-panel"
    >
      <SectionHeader id="your-classes-title" title="Your classes" subtitle="Quick access to active teaching spaces" action="Manage classes" />

      <div className="mt-4 grid gap-2 md:grid-cols-2 2xl:grid-cols-4">
        {teacherHome.classes.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className={[
              'ui-transition focus-ring flex min-h-[74px] items-center gap-3 rounded-row border p-3 text-left',
              index === 0 ? 'border-brand/30 bg-brand-soft/45' : 'border-line bg-surface hover:bg-subtle',
            ].join(' ')}
          >
            <ClassIcon type={item.icon} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold leading-5 text-ink">{item.title}</span>
              <span className="mt-0.5 block truncate text-[11px] leading-4 text-muted">{item.meta}</span>
              <span className={['mt-1 block text-[11px] font-medium leading-4', index === 0 ? 'text-brand' : 'text-muted'].join(' ')}>
                {item.status}
              </span>
            </span>
            <ChevronRight size={17} className="shrink-0 text-muted" aria-hidden="true" />
          </button>
        ))}
      </div>
    </section>
  )
}

function TeacherHome() {
  return (
    <AppShell teacher={teacherHome.teacher}>
      <div className="mx-auto max-w-[1480px] px-5 pb-10 pt-7 sm:px-6 lg:px-8 lg:pt-8 2xl:px-12">
        <PageIntro />

        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(360px,.78fr)]">
          <div className="xl:col-start-1 xl:row-start-1">
            <NextClassCard />
          </div>
          <div className="xl:col-start-2 xl:row-start-1">
            <PreparedResources />
          </div>
          <div className="xl:col-start-1 xl:row-start-2">
            <ScheduleCard />
          </div>
          <div className="xl:col-start-2 xl:row-start-2">
            <AttentionCard />
          </div>
        </div>

        <div className="mt-6">
          <ClassesStrip />
        </div>
      </div>
    </AppShell>
  )
}

export default TeacherHome
