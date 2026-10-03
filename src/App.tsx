import {
  Bell,
  BookOpen,
  CalendarDays,
  ChevronRight,
  FileImage,
  FileText,
  Home,
  MoreHorizontal,
  Play,
  Search,
  Settings,
  Users,
  ClipboardList,
  GraduationCap,
} from 'lucide-react'

const navItems = [
  { label: 'Home', icon: Home, active: true },
  { label: 'Classes', icon: Users },
  { label: 'Library', icon: BookOpen },
  { label: 'Students', icon: GraduationCap },
  { label: 'Assignments', icon: ClipboardList },
  { label: 'Calendar', icon: CalendarDays },
]

const schedule = [
  { time: '10:00 – 10:45', title: 'Database Management Systems', meta: 'BCA · Semester III · Room A-204 · 42 students', state: 'now' },
  { time: '12:15 – 13:00', title: 'Web Technology', meta: 'BCA · Semester III · Lab C-102 · 36 students', state: 'later' },
  { time: '14:30 – 15:15', title: 'C Programming', meta: 'BCA · Semester I · Room B-203 · 48 students', state: 'later' },
  { time: '16:30 – 17:15', title: 'DBMS Tuition', meta: 'Private group · Online · 11 students', state: 'later' },
]

const classes = [
  { name: 'DBMS', students: 42, color: 'bg-blue-500' },
  { name: 'Web Technology', students: 36, color: 'bg-emerald-500' },
  { name: 'C Programming', students: 48, color: 'bg-rose-500' },
  { name: 'DBMS Tuition', students: 11, color: 'bg-amber-500' },
]

function App() {
  return (
    <div className="min-h-screen bg-[#F7F9FC] text-slate-950">
      <div className="mx-auto flex min-h-screen max-w-[1600px]">
        <Sidebar />

        <main className="min-w-0 flex-1">
          <Topbar />

          <div className="px-5 pb-7 pt-3.5 sm:px-7 lg:px-8 xl:px-9">
            <PageHeader />

            <div className="mt-3 grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(400px,.94fr)]">
              <div className="min-w-0 space-y-4">
                <NextClassCard />
                <ScheduleCard />
              </div>

              <aside className="min-w-0 space-y-4">
                <PreparedResourcesCard />
                <AttentionCard />
              </aside>
            </div>

            <div className="mt-4">
              <ClassesStrip />
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}

function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-[144px] shrink-0 border-r border-[#E9ECF1] bg-white lg:flex lg:flex-col">
      <div className="flex h-[62px] items-center gap-2.5 px-3.5">
        <div className="grid h-9 w-9 place-items-center rounded-[9px] bg-blue-600 text-base font-bold text-white">K</div>
        <span className="text-[16px] font-semibold tracking-[-0.025em] text-[#0A1B3F]">Kakshya</span>
      </div>

      <nav className="mt-2 space-y-0.5 px-2">
        {navItems.map(({ label, icon: Icon, active }) => (
          <button
            key={label}
            className={[
              'ui-transition flex h-9.5 w-full items-center gap-2.5 rounded-[9px] px-3 text-[12.5px] font-medium',
              active ? 'bg-[#EEF5FF] text-blue-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
            ].join(' ')}
          >
            <Icon size={17} strokeWidth={1.85} />
            {label}
          </button>
        ))}
      </nav>

      <div className="mt-3 border-t border-[#F0F1F4] px-2 pt-3">
        <button className="relative flex h-9.5 w-full items-center gap-2.5 rounded-[9px] px-3 text-[12.5px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900">
          <Bell size={17} />
          Notifications
          <span className="absolute right-2.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
        </button>
      </div>

      <div className="mt-auto border-t border-[#F0F1F4] p-2">
        <button className="flex w-full items-center gap-2 rounded-[9px] p-2 text-left hover:bg-slate-50">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#12337C] text-[11px] font-semibold text-white">SA</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[11px] font-semibold">Suresh Adhikari</div>
            <div className="truncate text-[10px] text-slate-500">Teacher</div>
          </div>
        </button>
        <button aria-label="Settings" className="mt-0.5 grid h-8 w-full place-items-center rounded-[9px] text-slate-500 hover:bg-slate-50">
          <Settings size={16} />
        </button>
      </div>
    </aside>
  )
}

function Topbar() {
  return (
    <header className="sticky top-0 z-40 flex h-[60px] items-center border-b border-[#E9ECF1] bg-white/95 px-5 backdrop-blur sm:px-7 lg:px-8 xl:px-9">
      <div className="flex items-center gap-2 lg:hidden">
        <div className="grid h-9 w-9 place-items-center rounded-[9px] bg-blue-600 font-semibold text-white">K</div>
        <span className="font-semibold">Kakshya</span>
      </div>

      <label className="relative hidden w-full max-w-[560px] md:block">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          className="h-9 w-full rounded-[9px] border border-[#E5E9F0] bg-[#FBFCFE] pl-10 pr-16 text-[13px] outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-50"
          placeholder="Search classes, students, resources..."
          aria-label="Search classes, students and resources"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md bg-slate-100 px-2 py-0.5 text-[9.5px] font-semibold text-slate-500">
          Ctrl K
        </span>
      </label>

      <div className="ml-auto flex items-center gap-1.5">
        <button aria-label="Help" className="grid h-9 w-9 place-items-center rounded-[9px] text-[15px] font-medium text-slate-600 hover:bg-slate-50">?</button>
        <button aria-label="Notifications" className="relative grid h-9 w-9 place-items-center rounded-[9px] text-slate-600 hover:bg-slate-50">
          <Bell size={18} />
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
        </button>
        <div className="ml-1 grid h-9 w-9 place-items-center rounded-full bg-[#12337C] text-[11px] font-semibold text-white">SA</div>
      </div>
    </header>
  )
}

function PageHeader() {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <p className="text-[12px] font-medium text-slate-500">Saturday, 3 October</p>
        <h1 className="mt-0.5 text-[27px] font-semibold tracking-[-0.035em] text-[#081631]">Today</h1>
      </div>
      <button className="hidden h-9 items-center gap-2 rounded-[9px] border border-[#DDE3EC] bg-white px-3.5 text-[12.5px] font-semibold text-slate-800 hover:bg-slate-50 sm:flex">
        <CalendarDays size={15} />
        Open calendar
      </button>
    </div>
  )
}

function NextClassCard() {
  return (
    <section className="rounded-[13px] border border-[#D3E9DE] bg-[#FCFFFD] p-4 sm:p-[18px]">
      <div className="flex items-center gap-2.5">
        <span className="inline-flex items-center gap-2 rounded-full bg-[#EAF9F0] px-2.5 py-1.5 text-[10.5px] font-semibold text-emerald-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          NEXT CLASS
        </span>
        <span className="text-[12.5px] font-medium text-slate-500">Starts in 18 minutes</span>
      </div>

      <div className="mt-3">
        <p className="text-[13px] font-semibold text-blue-600">
          10:00 – 10:45
          <span className="mx-2 text-slate-300">|</span>
          <span className="font-normal text-slate-500">Room A-204</span>
        </p>
        <h2 className="mt-1.5 text-[25px] font-semibold tracking-[-0.03em] text-[#07142E] sm:text-[28px]">
          Database Management Systems
        </h2>
        <p className="mt-1.5 flex items-center gap-2 text-[12.5px] text-slate-500">
          <Users size={15} className="text-slate-400" />
          BCA · Semester III · 42 students
        </p>
      </div>

      <div className="mt-3.5 grid gap-3 md:grid-cols-[minmax(0,1fr)_196px] md:items-center">
        <button className="group flex min-h-[58px] items-center gap-3 rounded-[10px] border border-[#E3E9F1] bg-white px-3.5 text-left transition hover:border-blue-200">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] bg-blue-50 text-blue-600">
            <BookOpen size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[9.5px] font-semibold uppercase tracking-[0.07em] text-slate-500">Continue from last class</span>
            <span className="mt-0.5 block truncate text-[12.75px] font-semibold text-slate-900">Normalization · Third Normal Form · page 14</span>
          </span>
          <ChevronRight size={17} className="text-slate-400 transition group-hover:translate-x-0.5" />
        </button>

        <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-1">
          <button className="ui-transition flex h-9.5 items-center justify-center gap-2 rounded-[9px] bg-emerald-500 px-4 text-[12.5px] font-semibold text-white hover:bg-emerald-600">
            <Play size={15} fill="currentColor" />
            Start class
          </button>
          <button className="h-9 rounded-[9px] border border-[#DDE3EC] bg-white px-4 text-[12px] font-medium text-slate-800 hover:bg-slate-50">
            View class details
          </button>
        </div>
      </div>
    </section>
  )
}

function PreparedResourcesCard() {
  const resources = [
    { name: 'Normalization.pdf', meta: '18 pages · Opened yesterday', type: 'pdf' },
    { name: 'ER Diagram.png', meta: 'Image · Used in last class', type: 'image' },
    { name: 'SQL Practice', meta: '12 questions · Ready', type: 'quiz' },
  ]

  return (
    <section className="rounded-[13px] border border-[#E5E9F0] bg-white p-3.5">
      <div className="mb-2.5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">Prepared for next class</h2>
          <p className="mt-0.5 truncate text-[11px] text-slate-500">3 resources ready · Database Management Systems</p>
        </div>
        <button className="shrink-0 text-[11px] font-semibold text-blue-600">View all</button>
      </div>

      <div className="space-y-1.5">
        {resources.map((resource) => (
          <button
            key={resource.name}
            className="grid w-full grid-cols-[36px_minmax(145px,1fr)_126px_16px] items-center gap-3 rounded-[10px] border border-[#E8EBF0] bg-white px-3 py-2 text-left transition hover:border-blue-200 hover:bg-blue-50/15"
          >
            <ResourceTypeIcon type={resource.type} />
            <span className="min-w-0">
              <span className="block truncate text-[12px] font-semibold">{resource.name}</span>
              <span className="mt-0.5 block truncate text-[10px] text-slate-500">{resource.meta}</span>
            </span>
            <MiniPreview type={resource.type} />
            <MoreHorizontal size={15} className="text-slate-400" />
          </button>
        ))}
      </div>
    </section>
  )
}

function ResourceTypeIcon({ type }: { type: string }) {
  const config =
    type === 'pdf'
      ? 'bg-rose-50 text-rose-500'
      : type === 'image'
        ? 'bg-blue-50 text-blue-500'
        : 'bg-emerald-50 text-emerald-500'

  const Icon = type === 'image' ? FileImage : type === 'pdf' ? FileText : ClipboardList

  return (
    <span className={['grid h-8.5 w-8.5 place-items-center rounded-[8px]', config].join(' ')}>
      <Icon size={16} />
    </span>
  )
}

function MiniPreview({ type }: { type: string }) {
  if (type === 'image') {
    return (
      <span className="relative block h-[48px] overflow-hidden rounded-[7px] border border-[#E6EAF0] bg-[#F8FAFD]">
        <span className="absolute left-3 top-1/2 h-px w-14 -translate-y-1/2 bg-blue-300" />
        <span className="absolute left-4 top-[16px] h-4 w-4 rotate-45 border border-blue-400 bg-white" />
        <span className="absolute left-[72px] top-[15px] h-5 w-9 rounded border border-blue-400 bg-white" />
        <span className="absolute bottom-1 left-4 text-[6px] font-semibold text-blue-600">ER</span>
      </span>
    )
  }

  if (type === 'quiz') {
    return (
      <span className="block h-[48px] rounded-[7px] border border-[#E6EAF0] bg-white p-2">
        <span className="block h-1.5 w-20 rounded bg-slate-200" />
        <span className="mt-1.5 block h-1 w-14 rounded bg-slate-100" />
        <span className="mt-1.5 block h-1 w-16 rounded bg-slate-100" />
      </span>
    )
  }

  return (
    <span className="block h-[48px] rounded-[7px] border border-[#E6EAF0] bg-white p-2">
      <span className="block text-[6.5px] font-semibold text-slate-700">Normalization</span>
      <span className="mt-1.5 block h-1 w-16 rounded bg-slate-200" />
      <span className="mt-1.5 block h-1 w-14 rounded bg-slate-100" />
      <span className="mt-1.5 block h-1 w-20 rounded bg-slate-100" />
    </span>
  )
}

function ScheduleCard() {
  return (
    <section className="overflow-hidden rounded-[13px] border border-[#E5E9F0] bg-white">
      <div className="flex items-center justify-between px-4.5 py-3">
        <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">Today’s schedule</h2>
        <button className="text-[11px] font-semibold text-blue-600">View full day</button>
      </div>

      <div className="px-2.5 pb-2.5">
        <div className="relative">
          <div className="absolute bottom-4 left-[25px] top-5 w-px bg-[#DCE2EA]" />
          {schedule.map((item, index) => {
            const isNow = item.state === 'now'
            const dotColors = ['bg-blue-500', 'bg-amber-500', 'bg-slate-400', 'bg-slate-400']

            return (
              <div
                key={item.title}
                className={[
                  'relative grid min-h-[60px] grid-cols-[34px_112px_minmax(0,1fr)_80px] items-center gap-2 rounded-[9px] px-2 py-2',
                  isNow ? 'bg-[#F6FAFF]' : '',
                ].join(' ')}
              >
                <span className={['relative z-10 mx-auto h-3 w-3 rounded-full ring-4 ring-white', dotColors[index]].join(' ')} />
                <div>
                  <div className="text-[11.25px] font-semibold text-slate-800">{item.time}</div>
                  <div className={['mt-0.5 text-[9.25px] font-medium', isNow ? 'text-blue-600' : 'text-slate-400'].join(' ')}>
                    {isNow ? 'Now · In 18 min' : 'Later today'}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[12.25px] font-semibold">{item.title}</div>
                  <div className="mt-0.5 truncate text-[10.25px] text-slate-500">{item.meta}</div>
                </div>
                <button
                  className={[
                    'h-8 rounded-[8px] text-[11px] font-semibold transition',
                    isNow ? 'bg-emerald-500 text-white hover:bg-emerald-600' : 'border border-[#DDE3EC] bg-white text-slate-800 hover:bg-slate-50',
                  ].join(' ')}
                >
                  {isNow ? 'Start' : 'Open'}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function AttentionCard() {
  const items = [
    { icon: FileText, color: 'bg-rose-50 text-rose-500', title: '12 submissions to review', meta: 'SQL Practice · 14 min ago' },
    { icon: Users, color: 'bg-amber-50 text-amber-500', title: '3 new students joined', meta: 'DBMS Tuition · 1 hr ago' },
    { icon: CalendarDays, color: 'bg-blue-50 text-blue-500', title: 'Class recording processed', meta: 'Web Technology · yesterday' },
  ]

  return (
    <section className="rounded-[13px] border border-[#E5E9F0] bg-white p-3.5">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">Needs attention</h2>
        <button className="text-[11px] font-semibold text-blue-600">View all</button>
      </div>

      <div className="divide-y divide-[#EEF0F4]">
        {items.map(({ icon: Icon, color, title, meta }) => (
          <button key={title} className="flex w-full items-center gap-3 py-2.25 text-left">
            <span className={['grid h-8.5 w-8.5 shrink-0 place-items-center rounded-[8px]', color].join(' ')}>
              <Icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-semibold">{title}</span>
              <span className="mt-0.5 block truncate text-[10px] text-slate-500">{meta}</span>
            </span>
            <ChevronRight size={15} className="text-slate-400" />
          </button>
        ))}
      </div>
    </section>
  )
}

function ClassesStrip() {
  return (
    <section className="rounded-[13px] border border-[#E5E9F0] bg-white px-3 py-2">
      <div className="mb-1.5 flex items-center justify-between px-1">
        <h2 className="text-[14.5px] font-semibold">Your classes</h2>
        <button className="text-[11px] font-semibold text-blue-600">Manage classes</button>
      </div>

      <div className="grid gap-1.5 md:grid-cols-2 xl:grid-cols-4">
        {classes.map((item, index) => (
          <button
            key={item.name}
            className={[
              'group flex min-h-[50px] items-center gap-3 rounded-[9px] border px-3 py-2 text-left transition',
              index === 0 ? 'border-blue-400 bg-blue-50/20' : 'border-[#E5E8EE] bg-white hover:border-blue-200 hover:bg-blue-50/10',
            ].join(' ')}
          >
            <span className={['h-2.5 w-2.5 rounded-full', item.color].join(' ')} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-semibold">{item.name}</span>
              <span className="mt-0.5 block text-[10px] text-slate-500">{item.students} students</span>
            </span>
            <ChevronRight size={14} className="text-slate-400 transition group-hover:translate-x-0.5" />
          </button>
        ))}
      </div>
    </section>
  )
}

export default App
