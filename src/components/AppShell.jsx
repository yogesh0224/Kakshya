import {
  Bell,
  ChevronDown,
  CircleHelp,
  Home,
  Library,
  Search,
  Settings,
  UsersRound,
} from 'lucide-react'
import BrandMark from './BrandMark'

const navItems = [
  { label: 'Home', icon: Home, active: true },
  { label: 'Classes', icon: UsersRound },
  { label: 'Library', icon: Library },
  { label: 'Settings', icon: Settings },
]

function Sidebar({ teacher }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-[208px] shrink-0 border-r border-line bg-surface lg:flex lg:flex-col">
      <div className="flex h-[72px] items-center px-5">
        <BrandMark />
      </div>

      <nav aria-label="Primary navigation" className="space-y-1 px-3 pt-3">
        {navItems.map(({ label, icon: Icon, active }) => (
          <button
            key={label}
            type="button"
            aria-current={active ? 'page' : undefined}
            className={[
              'ui-transition focus-ring flex h-11 w-full items-center gap-3 rounded-control px-3 text-left text-[14px] font-medium',
              active
                ? 'bg-brand-soft text-brand'
                : 'text-muted hover:bg-subtle hover:text-ink',
            ].join(' ')}
          >
            <Icon size={19} strokeWidth={1.85} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="mt-auto border-t border-line px-3 py-4">
        <button
          type="button"
          className="ui-transition focus-ring flex w-full items-center gap-3 rounded-control p-2.5 text-left hover:bg-subtle"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-live-chrome text-[12px] font-semibold text-white">
            {teacher.initials}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-ink">{teacher.name}</span>
            <span className="mt-0.5 block truncate text-[12px] text-muted">{teacher.role}</span>
          </span>
          <ChevronDown size={16} className="text-muted" aria-hidden="true" />
        </button>
      </div>
    </aside>
  )
}

function Topbar({ teacher }) {
  return (
    <header className="sticky top-0 z-40 flex h-[68px] items-center border-b border-line bg-surface/95 px-5 backdrop-blur sm:px-6 lg:px-8 2xl:px-12">
      <div className="lg:hidden">
        <BrandMark />
      </div>

      <label className="relative hidden w-full max-w-[420px] lg:block">
        <Search
          size={17}
          strokeWidth={1.8}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label="Search Kakshya"
          placeholder="Search classes and resources"
          className="focus-ring h-10 w-full rounded-control border border-line bg-subtle pl-10 pr-4 text-[13px] text-ink outline-none placeholder:text-muted hover:border-line-strong focus:bg-surface"
        />
      </label>

      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <button
          type="button"
          aria-label="Help"
          className="ui-transition focus-ring grid h-11 w-11 place-items-center rounded-control text-muted hover:bg-subtle hover:text-ink"
        >
          <CircleHelp size={19} strokeWidth={1.8} />
        </button>

        <button
          type="button"
          aria-label="Notifications, 3 unread"
          className="ui-transition focus-ring relative grid h-11 w-11 place-items-center rounded-control text-muted hover:bg-subtle hover:text-ink"
        >
          <Bell size={19} strokeWidth={1.8} />
          <span className="absolute right-2 top-2 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-danger px-1 text-[9px] font-semibold leading-none text-white">
            3
          </span>
        </button>

        <span className="mx-1 hidden h-5 w-px bg-line sm:block" />

        <div className="hidden items-center rounded-control border border-line bg-surface p-1 sm:flex" role="group" aria-label="Language selection">
          <button type="button" className="focus-ring rounded-[7px] bg-brand-soft px-2.5 py-1.5 text-[12px] font-semibold text-brand">
            EN
          </button>
          <button type="button" className="font-devanagari focus-ring rounded-[7px] px-2.5 py-1.5 text-[12px] font-medium text-muted hover:bg-subtle">
            नेपाली
          </button>
        </div>

        <button
          type="button"
          aria-label={'Open account menu for ' + teacher.name}
          className="focus-ring ml-1 grid h-10 w-10 place-items-center rounded-full bg-live-chrome text-[11px] font-semibold text-white"
        >
          {teacher.initials}
        </button>
      </div>
    </header>
  )
}

function AppShell({ teacher, children }) {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto flex min-h-screen max-w-[1720px]">
        <Sidebar teacher={teacher} />
        <main className="min-w-0 flex-1">
          <Topbar teacher={teacher} />
          {children}
        </main>
      </div>
    </div>
  )
}

export default AppShell
