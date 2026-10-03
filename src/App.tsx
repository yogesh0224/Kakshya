import {
  Bell,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clock3,
  FileImage,
  FileText,
  Home,
  MoreHorizontal,
  Play,
  Search,
  Settings,
  Users,
  Video,
} from 'lucide-react'

type ScheduleItem = {
  time: string
  title: string
  meta: string
  room: string
  students: number
  status?: 'next' | 'normal'
}

const schedule: ScheduleItem[] = [
  {
    time: '10:00',
    title: 'Database Management Systems',
    meta: 'BCA · Semester III',
    room: 'Room A-204',
    students: 42,
    status: 'next',
  },
  {
    time: '12:15',
    title: 'Web Technology',
    meta: 'BCA · Semester III',
    room: 'Lab C-102',
    students: 36,
  },
  {
    time: '14:30',
    title: 'C Programming',
    meta: 'BCA · Semester I',
    room: 'Room B-203',
    students: 48,
  },
  {
    time: '16:30',
    title: 'DBMS Tuition',
    meta: 'Private group',
    room: 'Online',
    students: 11,
  },
]

const resources = [
  { name: 'Normalization.pdf', meta: '18 pages · opened yesterday', type: 'pdf' },
  { name: 'ER Diagram.png', meta: 'Image · used last class', type: 'image' },
  { name: 'SQL Practice', meta: '12 questions · ready', type: 'practice' },
]

const classes = [
  { title: 'DBMS · BCA III', count: 42, color: 'bg-primary-500' },
  { title: 'Web Technology', count: 36, color: 'bg-green-500' },
  { title: 'C Programming', count: 48, color: 'bg-red-500' },
  { title: 'DBMS Tuition', count: 11, color: 'bg-amber-500' },
]

const nav = [
  { label: 'Today', icon: Home, active: true },
  { label: 'Classes', icon: Users },
  { label: 'Library', icon: BookOpen },
  { label: 'Notifications', icon: Bell, badge: true },
]

function App() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto flex min-h-screen max-w-[1680px]">
        <Sidebar />

        <main className="min-w-0 flex-1">
          <Topbar />

          <div className="px-5 pb-12 pt-7 sm:px-7 lg:px-10 xl:px-12">
            <header className="mb-7 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <div className="mb-2 flex items-center gap-2 text-sm font-medium text-muted">
                  <CalendarDays size={16} aria-hidden="true" />
                  Saturday, 3 October
                </div>
                <h1 className="text-[30px] font-semibold tracking-[-0.035em] sm:text-[34px]">
                  Your teaching day
                </h1>
                <p className="mt-1 max-w-2xl text-[15px] leading-6 text-muted">
                  Four sessions on your schedule. Your next class begins in 18 minutes.
                </p>
              </div>

              <button className="ui-transition hidden h-10 items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink shadow-sm hover:border-primary-100 hover:bg-primary-50 lg:flex">
                <CalendarDays size={17} />
                Open calendar
              </button>
            </header>

            <section className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(330px,.72fr)]">
              <div className="min-w-0 space-y-6">
                <NextClass />
                <TodaySchedule />
                <YourClasses />
              </div>

              <aside className="space-y-6">
                <PreparedResources />
                <RecentActivity />
              </aside>
            </section>
          </div>
        </main>
      </div>
    </div>
  )
}

function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-[224px] shrink-0 border-r border-line bg-white lg:flex lg:flex-col">
      <div className="flex h-[78px] items-center gap-3 px-6">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary-600 text-lg font-bold text-white shadow-sm">
          K
        </div>
        <div>
          <div className="text-lg font-bold tracking-[-0.03em]">Kakshya</div>
          <div className="text-[11px] font-medium text-muted">Teacher workspace</div>
        </div>
      </div>

      <nav className="mt-4 space-y-1 px-3">
        {nav.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.label}
              className={[
                'ui-transition relative flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold',
                item.active
                  ? 'bg-primary-50 text-primary-700'
                  : 'text-[#4D5765] hover:bg-[#F6F8FB] hover:text-ink',
              ].join(' ')}
            >
              <Icon size={19} strokeWidth={1.9} />
              <span>{item.label}</span>
              {item.badge && (
                <span className="absolute right-3 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />
              )}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto border-t border-line p-3">
        <button className="ui-transition flex w-full items-center gap-3 rounded-xl p-2.5 text-left hover:bg-[#F6F8FB]">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#0F2E7D] text-sm font-bold text-white">
            SA
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">Suresh Adhikari</div>
            <div className="truncate text-xs text-muted">Teacher</div>
          </div>
          <Settings size={17} className="text-muted" />
        </button>
      </div>
    </aside>
  )
}

function Topbar() {
  return (
    <div className="sticky top-0 z-30 flex h-[70px] items-center justify-between border-b border-line bg-white/95 px-5 backdrop-blur-sm sm:px-7 lg:px-10 xl:px-12">
      <div className="flex items-center gap-3 lg:hidden">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary-600 font-bold text-white">K</div>
        <span className="font-bold">Kakshya</span>
      </div>

      <label className="relative hidden w-full max-w-[520px] md:block">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" size={17} />
        <input
          aria-label="Search classes and resources"
          placeholder="Search classes, students or resources"
          className="h-10 w-full rounded-xl border border-line bg-[#FAFBFD] pl-10 pr-16 text-sm outline-none transition focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-50"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-line bg-white px-1.5 py-0.5 text-[10px] font-semibold text-muted">
          Ctrl K
        </span>
      </label>

      <div className="ml-auto flex items-center gap-2">
        <button aria-label="Search" className="grid h-10 w-10 place-items-center rounded-xl text-muted hover:bg-[#F6F8FB] md:hidden">
          <Search size={19} />
        </button>
        <button aria-label="Notifications" className="relative grid h-10 w-10 place-items-center rounded-xl text-muted hover:bg-[#F6F8FB]">
          <Bell size={19} />
          <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />
        </button>
        <button className="ml-1 grid h-9 w-9 place-items-center rounded-full bg-[#0F2E7D] text-xs font-bold text-white">
          SA
        </button>
      </div>
    </div>
  )
}

function NextClass() {
  return (
    <section className="overflow-hidden rounded-2xl border border-[#D8E6F8] bg-white shadow-panel">
      <div className="h-1 bg-primary-600" />
      <div className="p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-bold text-green-700">NEXT CLASS</span>
            <span className="text-sm font-medium text-muted">Starts in 18 min</span>
          </div>
          <button className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-[#F6F8FB]" aria-label="More actions">
            <MoreHorizontal size={19} />
          </button>
        </div>

        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <div>
            <p className="mb-2 text-sm font-medium text-primary-700">10:00 – 10:45 · Room A-204</p>
            <h2 className="text-2xl font-semibold tracking-[-0.03em] sm:text-[28px]">Database Management Systems</h2>
            <p className="mt-2 text-sm text-muted">BCA · Semester III · 42 students</p>

            <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl bg-[#F8FAFD] px-4 py-3.5">
              <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary-50 text-primary-700">
                <BookOpen size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Continue from last class</p>
                <p className="truncate text-sm font-semibold">Normalization · Third Normal Form · page 14</p>
              </div>
              <ChevronRight className="text-muted" size={18} />
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row md:flex-col">
            <button className="ui-transition inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-green-600 px-5 text-sm font-bold text-white shadow-[0_8px_22px_rgba(22,163,74,.18)] hover:bg-green-700">
              <Play size={17} fill="currentColor" />
              Start class
            </button>
            <button className="ui-transition h-11 rounded-xl border border-line bg-white px-5 text-sm font-semibold text-ink hover:bg-[#F8FAFD]">
              View class
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

function TodaySchedule() {
  return (
    <section className="rounded-2xl border border-line bg-white shadow-panel">
      <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-lg font-bold tracking-[-0.02em]">Today’s schedule</h2>
          <p className="mt-0.5 text-xs text-muted">Saturday, 3 October</p>
        </div>
        <button className="text-sm font-semibold text-primary-700 hover:text-primary-600">View full day</button>
      </div>

      <div className="divide-y divide-line">
        {schedule.map((item) => (
          <div
            key={item.time + item.title}
            className={[
              'group grid gap-3 px-5 py-4 sm:grid-cols-[78px_minmax(0,1fr)_auto] sm:items-center sm:px-6',
              item.status === 'next' ? 'bg-primary-50/45' : 'bg-white',
            ].join(' ')}
          >
            <div>
              <p className="text-base font-bold tabular-nums">{item.time}</p>
              <p className="text-[11px] font-medium text-muted">{item.status === 'next' ? 'Next' : 'Today'}</p>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={[
                    'h-2.5 w-2.5 shrink-0 rounded-full',
                    item.status === 'next' ? 'bg-primary-500' : 'bg-[#CBD2DC]',
                  ].join(' ')}
                />
                <p className="truncate text-sm font-semibold sm:text-[15px]">{item.title}</p>
              </div>
              <div className="ml-[18px] mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                <span>{item.meta}</span>
                <span>{item.room}</span>
                <span className="inline-flex items-center gap-1">
                  <Users size={13} />
                  {item.students}
                </span>
              </div>
            </div>

            <button
              className={[
                'ui-transition h-9 rounded-lg px-4 text-sm font-semibold',
                item.status === 'next'
                  ? 'bg-primary-600 text-white hover:bg-primary-700'
                  : 'border border-line bg-white text-ink hover:border-primary-100 hover:bg-primary-50',
              ].join(' ')}
            >
              {item.status === 'next' ? 'Start' : 'Open'}
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}

function PreparedResources() {
  return (
    <section className="rounded-2xl border border-line bg-white shadow-panel">
      <div className="flex items-start justify-between px-5 pb-3 pt-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-primary-700">Ready for 10:00</p>
          <h2 className="mt-1 text-lg font-bold tracking-[-0.02em]">Prepared resources</h2>
        </div>
        <button className="text-xs font-semibold text-primary-700">Library</button>
      </div>

      <div className="space-y-2 px-3 pb-3">
        {resources.map((resource) => (
          <button
            key={resource.name}
            className="ui-transition flex w-full items-center gap-3 rounded-xl border border-transparent px-3 py-3 text-left hover:border-line hover:bg-[#FAFBFD]"
          >
            <ResourceIcon type={resource.type} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{resource.name}</p>
              <p className="mt-0.5 truncate text-xs text-muted">{resource.meta}</p>
            </div>
            <MoreHorizontal className="text-muted" size={17} />
          </button>
        ))}
      </div>

      <div className="border-t border-line p-3">
        <button className="ui-transition flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-line bg-white text-sm font-semibold hover:bg-[#F8FAFD]">
          <BookOpen size={16} />
          Open class workspace
        </button>
      </div>
    </section>
  )
}

function ResourceIcon({ type }: { type: string }) {
  if (type === 'pdf') {
    return (
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-red-50 text-red-600">
        <FileText size={19} />
      </span>
    )
  }
  if (type === 'image') {
    return (
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-700">
        <FileImage size={19} />
      </span>
    )
  }
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-green-50 text-green-700">
      <BookOpen size={19} />
    </span>
  )
}

function RecentActivity() {
  const activity = [
    { icon: FileText, color: 'text-red-600 bg-red-50', title: '12 submissions received', meta: 'SQL Practice · 14 min ago' },
    { icon: Users, color: 'text-green-700 bg-green-50', title: '3 students joined', meta: 'DBMS Tuition · 1 hr ago' },
    { icon: Video, color: 'text-primary-700 bg-primary-50', title: 'Class recording processed', meta: 'Web Technology · yesterday' },
  ]

  return (
    <section className="rounded-2xl border border-line bg-white shadow-panel">
      <div className="flex items-center justify-between px-5 pb-2 pt-5">
        <h2 className="text-lg font-bold tracking-[-0.02em]">Recent activity</h2>
        <button className="text-xs font-semibold text-primary-700">View all</button>
      </div>
      <div className="divide-y divide-line px-3 pb-2">
        {activity.map((item) => {
          const Icon = item.icon
          return (
            <button key={item.title} className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-[#FAFBFD]">
              <span className={['grid h-9 w-9 shrink-0 place-items-center rounded-lg', item.color].join(' ')}>
                <Icon size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{item.title}</span>
                <span className="mt-0.5 block truncate text-xs text-muted">{item.meta}</span>
              </span>
              <ChevronRight size={16} className="text-muted" />
            </button>
          )
        })}
      </div>
    </section>
  )
}

function YourClasses() {
  return (
    <section className="rounded-2xl border border-line bg-white shadow-panel">
      <div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-6">
        <h2 className="text-lg font-bold tracking-[-0.02em]">Your classes</h2>
        <button className="text-sm font-semibold text-primary-700">Manage classes</button>
      </div>

      <div className="grid gap-0 divide-y divide-line sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4">
        {classes.map((item) => (
          <button key={item.title} className="group flex min-w-0 items-center gap-3 px-5 py-4 text-left hover:bg-[#FAFBFD]">
            <span className={['h-2.5 w-2.5 shrink-0 rounded-full', item.color].join(' ')} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{item.title}</span>
              <span className="mt-0.5 block text-xs text-muted">{item.count} students</span>
            </span>
            <ChevronRight size={16} className="text-muted transition-transform group-hover:translate-x-0.5" />
          </button>
        ))}
      </div>
    </section>
  )
}

export default App
