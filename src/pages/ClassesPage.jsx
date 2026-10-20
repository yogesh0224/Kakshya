/**
 * @deprecated ARCHIVED DEMO-ERA UI
 * This pre-unification classes page is unrouted and superseded by UnifiedClassesPage.jsx (/classes).
 */
import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  Archive,
  CalendarDays,
  ChevronDown,
  CircleDot,
  Code2,
  Copy,
  Database,
  EllipsisVertical,
  GraduationCap,
  Laptop,
  Network,
  Plus,
  Search,
  SlidersHorizontal,
  SquareTerminal,
  TriangleAlert,
  UsersRound,
  Video,
  Wifi,
} from 'lucide-react'
import AppShell from '../components/AppShell'
import { classesPage } from '../data/classesPage'
import { teacherHome } from '../data/teacherHome'
import { getCreatedClasses } from '../lib/localClasses'
import { getAuthSession } from '../lib/localAuth'
import { getTeachingClassIds } from '../lib/localMemberships'

const filterOptions = [
  { id: 'all', label: 'All Classes' },
  { id: 'active', label: 'Active' },
  { id: 'archived', label: 'Archived' },
]

function PageHeader() {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-[11.5px] font-medium leading-4 text-muted">Teaching spaces</p>
        <h1 className="mt-0.5 text-[29px] font-semibold leading-[36px] tracking-[-0.035em] text-ink">
          {classesPage.title}
        </h1>
        <p className="mt-0.5 text-[12.5px] leading-5 text-muted">{classesPage.subtitle}</p>
      </div>

      <Link
        to="/classes/new"
        className="ui-transition focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-brand px-4 text-[12.5px] font-semibold text-white shadow-[0_5px_14px_rgba(21,94,239,0.16)] hover:bg-brand-strong sm:min-w-[146px]"
      >
        <Plus size={18} strokeWidth={2.1} aria-hidden="true" />
        Create Class
      </Link>
    </div>
  )
}

function FilterBar({ query, setQuery, status, setStatus, subject, setSubject, counts }) {
  return (
    <section
      aria-label="Class filters"
      className="mt-5 rounded-panel border border-line bg-surface p-3 shadow-panel"
    >
      <div className="grid gap-3 xl:grid-cols-[minmax(280px,1fr)_auto_auto] xl:items-center">
        <label className="relative min-w-0">
          <Search
            size={18}
            strokeWidth={1.8}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search classes by name, subject or join code…"
            className="focus-ring h-11 w-full rounded-control border border-line bg-surface pl-10 pr-4 text-[12.5px] text-ink outline-none placeholder:text-muted hover:border-line-strong"
            aria-label="Search classes"
          />
        </label>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Class status filter">
          {filterOptions.map((option) => {
            const selected = status === option.id
            const count = option.id === 'all' ? counts.all : option.id === 'active' ? counts.active : counts.archived

            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setStatus(option.id)}
                aria-pressed={selected}
                className={[
                  'ui-transition focus-ring h-10 rounded-full border px-4 text-[12px] font-semibold',
                  selected
                    ? 'border-brand bg-brand-soft text-brand'
                    : 'border-line bg-surface text-[#44516B] hover:bg-subtle',
                ].join(' ')}
              >
                {option.label} ({count})
              </button>
            )
          })}
        </div>

        <label className="relative">
          <SlidersHorizontal
            size={17}
            strokeWidth={1.8}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#40506A]"
            aria-hidden="true"
          />
          <select
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            className="focus-ring h-10 w-[220px] max-w-full appearance-none rounded-control border border-line bg-surface pl-9 pr-9 text-[12px] font-semibold text-[#34415B] outline-none hover:bg-subtle"
            aria-label="Filter by subject"
          >
            {classesPage.subjects.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <ChevronDown
            size={16}
            strokeWidth={1.8}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
        </label>
      </div>
    </section>
  )
}

function ClassIcon({ type, archived }) {
  const icons = {
    database: Database,
    laptop: Laptop,
    code: Code2,
    terminal: SquareTerminal,
    nodes: Network,
  }
  const Icon = icons[type] || GraduationCap

  const tone = archived
    ? 'bg-[#F2F4F7] text-muted'
    : type === 'database'
      ? 'bg-brand-soft text-brand'
      : type === 'code' || type === 'terminal'
        ? 'bg-[#FFF0E6] text-[#E0561B]'
        : type === 'nodes'
          ? 'bg-secondary-soft text-secondary'
          : 'bg-[#EAF3FF] text-brand'

  return (
    <span className={['grid h-[58px] w-[58px] shrink-0 place-items-center rounded-[13px]', tone].join(' ')}>
      <Icon size={26} strokeWidth={1.75} aria-hidden="true" />
    </span>
  )
}

function ClassIdentity({ item }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <ClassIcon type={item.icon} archived={item.archived} />
      <div className="min-w-0">
        <h2 className="truncate leading-6">
          <Link
            to={'/classes/' + item.id}
            className={[
              'focus-ring rounded-[6px] text-[17px] font-semibold tracking-[-0.02em] hover:text-brand',
              item.archived ? 'text-[#58657A]' : 'text-ink',
            ].join(' ')}
          >
            {item.title}
          </Link>
        </h2>

        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] leading-4 text-muted">
          <span className="inline-flex items-center gap-1.5">
            <GraduationCap size={14} strokeWidth={1.8} aria-hidden="true" />
            {item.context}
          </span>
          <span>·</span>
          <span>{item.subject}</span>
        </p>

        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] leading-4 text-muted">
          <span className="inline-flex items-center gap-1.5">
            <UsersRound size={14} strokeWidth={1.8} aria-hidden="true" />
            {item.students} students
          </span>
          <span>·</span>
          <button
            type="button"
            className="focus-ring inline-flex items-center gap-1.5 rounded-[6px] hover:text-brand"
            aria-label={'Copy join code ' + item.joinCode}
          >
            Join code: <span className="font-semibold text-[#49566E]">{item.joinCode}</span>
            <Copy size={13} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </p>
      </div>
    </div>
  )
}

function LiveState({ item }) {
  return (
    <div className="min-w-0">
      <div className="inline-flex items-center gap-1.5 rounded-full bg-danger px-2.5 py-1 text-[10.5px] font-semibold text-white">
        <Wifi size={13} strokeWidth={2} aria-hidden="true" />
        LIVE NOW
      </div>
      <p className="mt-1.5 truncate text-[12px] font-semibold leading-4 text-ink">{item.liveTopic}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] leading-4 text-muted">
        <span className="inline-flex items-center gap-1.5">
          <CircleDot size={12} strokeWidth={2} className="text-success" aria-hidden="true" />
          {item.liveStarted}
        </span>
        <span>·</span>
        <span>{item.online} students online</span>
      </p>
    </div>
  )
}

function UpcomingState({ item }) {
  return (
    <div className="min-w-0">
      <div className="flex items-start gap-2.5">
        <CalendarDays size={18} strokeWidth={1.8} className="mt-0.5 shrink-0 text-[#203761]" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold leading-4 text-ink">Next Session</p>
          <p className="mt-1 truncate text-[11.5px] leading-4 text-[#4B5A73]">{item.nextLabel}</p>
          <p className="mt-1 truncate text-[10.5px] leading-4 text-muted">{item.nextTopic}</p>
        </div>
      </div>
    </div>
  )
}

function SetupState({ item }) {
  return (
    <div className="min-w-0">
      <div className="flex items-start gap-2.5">
        <TriangleAlert size={20} strokeWidth={1.9} className="mt-0.5 shrink-0 text-attention" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold leading-4 text-danger">Provider setup incomplete</p>
          <p className="mt-1 max-w-[280px] text-[10.5px] leading-[15px] text-muted">{item.setupMessage}</p>
        </div>
      </div>
    </div>
  )
}

function NoScheduleState() {
  return (
    <div className="min-w-0">
      <div className="flex items-start gap-2.5">
        <CalendarDays size={18} strokeWidth={1.8} className="mt-0.5 shrink-0 text-[#203761]" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold leading-4 text-ink">No schedule yet</p>
          <p className="mt-1 text-[10.5px] leading-[15px] text-muted">Open the class whenever you are ready to teach.</p>
        </div>
      </div>
    </div>
  )
}

function ArchivedState({ item }) {
  return (
    <div className="min-w-0">
      <div className="flex items-start gap-2.5">
        <Archive size={18} strokeWidth={1.8} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold leading-4 text-[#526077]">Archived</p>
          <p className="mt-1 truncate text-[11px] leading-4 text-muted">{item.archivedLabel}</p>
          <p className="mt-1 truncate text-[10.5px] leading-4 text-muted">{item.archivedTopic}</p>
        </div>
      </div>
    </div>
  )
}

function ClassState({ item }) {
  if (item.state === 'live') return <LiveState item={item} />
  if (item.state === 'upcoming') return <UpcomingState item={item} />
  if (item.state === 'setup') return <SetupState item={item} />
  if (item.state === 'noSchedule') return <NoScheduleState />
  return <ArchivedState item={item} />
}

function RowAction({ item }) {
  if (item.state === 'live') {
    return (
      <Link
        to={'/classes/' + item.id + '/start'}
        className="ui-transition focus-ring inline-flex h-10 min-w-[128px] items-center justify-center gap-2 rounded-control bg-success px-4 text-[12px] font-semibold text-white shadow-start hover:bg-success-strong"
      >
        <Video size={16} strokeWidth={2} aria-hidden="true" />
        Open Class
      </Link>
    )
  }

  if (item.state === 'upcoming') {
    return (
      <Link
        to={'/classes/' + item.id + '/start'}
        className="ui-transition focus-ring inline-flex h-10 min-w-[128px] items-center justify-center gap-2 rounded-control border border-brand/20 bg-brand-soft/60 px-4 text-[12px] font-semibold text-brand hover:bg-brand-soft"
      >
        <Video size={16} strokeWidth={2} aria-hidden="true" />
        Start Class
      </Link>
    )
  }

  return (
    <Link
      to={'/classes/' + item.id}
      className="ui-transition focus-ring inline-flex h-10 min-w-[128px] items-center justify-center rounded-control border border-line bg-surface px-4 text-[12px] font-semibold text-brand hover:bg-subtle"
    >
      View Details
    </Link>
  )
}

function ClassRow({ item }) {
  const live = item.state === 'live'
  const archived = item.archived

  return (
    <article
      className={[
        'grid gap-4 rounded-panel border px-4 py-3 shadow-panel transition-colors xl:grid-cols-[minmax(360px,1.35fr)_minmax(250px,.82fr)_auto] xl:items-center',
        live
          ? 'border-success/25 bg-success-soft/40'
          : archived
            ? 'border-line bg-[#FCFCFD]'
            : 'border-line bg-surface',
      ].join(' ')}
    >
      <ClassIdentity item={item} />

      <div className="border-t border-line pt-3 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
        <ClassState item={item} />
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line pt-3 xl:justify-end xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0">
        <RowAction item={item} />
        <button
          type="button"
          aria-label={'More options for ' + item.title}
          className="ui-transition focus-ring grid h-10 w-10 place-items-center rounded-control text-muted hover:bg-subtle"
        >
          <EllipsisVertical size={18} strokeWidth={1.8} />
        </button>
      </div>
    </article>
  )
}

function EmptyClasses() {
  return (
    <div className="rounded-panel border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
      <p className="text-[14px] font-semibold text-ink">No teaching classes match these filters.</p>
      <p className="mt-1 text-[12px] text-muted">Try another status, subject or search term.</p>
    </div>
  )
}

function ClassesPage() {
  const location = useLocation()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [subject, setSubject] = useState('All Subjects')

  const allClasses = useMemo(() => {
    const session = getAuthSession()
    const teachingIds = new Set(getTeachingClassIds(session?.userId))
    return [...getCreatedClasses(), ...classesPage.classes].filter((item) => teachingIds.has(item.id))
  }, [])

  const counts = useMemo(() => {
    const all = allClasses.length
    const archived = allClasses.filter((item) => item.archived).length
    return { all, active: all - archived, archived }
  }, [allClasses])

  const filteredClasses = useMemo(() => {
    const normalized = query.trim().toLowerCase()

    return allClasses.filter((item) => {
      const matchesStatus =
        status === 'all' ||
        (status === 'active' && !item.archived) ||
        (status === 'archived' && item.archived)

      const matchesSubject = subject === 'All Subjects' || item.subject === subject

      const matchesQuery =
        !normalized ||
        [item.title, item.subject, item.context, item.joinCode]
          .join(' ')
          .toLowerCase()
          .includes(normalized)

      return matchesStatus && matchesSubject && matchesQuery
    })
  }, [allClasses, query, status, subject])

  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      <div className="mx-auto max-w-[1500px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <PageHeader />

        {location.state?.createdClass ? (
          <div
            role="status"
            className="mt-4 flex items-center justify-between gap-3 rounded-row border border-success/20 bg-success-soft px-3.5 py-2.5"
          >
            <p className="text-[11.5px] font-medium text-success-strong">
              {location.state.createdClass} was created. Open it whenever you are ready.
            </p>
          </div>
        ) : null}

        <FilterBar
          query={query}
          setQuery={setQuery}
          status={status}
          setStatus={setStatus}
          subject={subject}
          setSubject={setSubject}
          counts={counts}
        />

        <div className="mt-4 space-y-3">
          {filteredClasses.length > 0 ? (
            filteredClasses.map((item) => <ClassRow key={item.id} item={item} />)
          ) : (
            <EmptyClasses />
          )}
        </div>
      </div>
    </AppShell>
  )
}

export default ClassesPage
