import { useEffect, useState } from 'react'
import {
  Bell,
  ChevronDown,
  Home,
  Library,
  Search,
  Settings,
  UsersRound,
} from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import BrandMark from './BrandMark'
import GlobalSearchDialog from './GlobalSearchDialog'
import { getUnreadNotificationCount, subscribeToNotificationChanges } from '../lib/localNotifications'

const navItems = [
  { label: 'Home', icon: Home, to: '/' },
  { label: 'Classes', icon: UsersRound, to: '/classes' },
  { label: 'Library', icon: Library, to: '/library' },
  { label: 'Settings', icon: Settings },
]

function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-[218px] shrink-0 border-r border-line bg-surface lg:flex lg:flex-col xl:top-3 xl:h-[calc(100vh-24px)] xl:rounded-l-[16px]">
      <div className="flex h-[64px] items-center px-6">
        <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-[8px]">
          <BrandMark />
        </Link>
      </div>

      <nav aria-label="Primary navigation" className="space-y-1 px-3 pt-3">
        {navItems.map(({ label, icon: Icon, to }) =>
          to ? (
            <NavLink
              key={label}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                [
                  'ui-transition focus-ring flex h-[46px] w-full items-center gap-3 rounded-[11px] px-3.5 text-left text-[14px] font-medium',
                  isActive
                    ? 'bg-brand-soft text-brand'
                    : 'text-[#44516B] hover:bg-subtle hover:text-ink',
                ].join(' ')
              }
            >
              <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ) : (
            <button
              key={label}
              type="button"
              className="ui-transition focus-ring flex h-[46px] w-full items-center gap-3 rounded-[11px] px-3.5 text-left text-[14px] font-medium text-[#44516B] hover:bg-subtle hover:text-ink"
            >
              <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ),
        )}
      </nav>

      <div className="mt-auto px-6 pb-6 text-[11px] leading-[17px] text-muted">
        <p className="font-medium text-[#506079]">Teach &nbsp;·&nbsp; Share &nbsp;·&nbsp; Grow</p>
        <p className="mt-2">Kakshya<br />for a brighter classroom.</p>
      </div>
    </aside>
  )
}

function Topbar({ teacher, dateLabel, onSearch, unreadCount }) {
  return (
    <header className="sticky top-0 z-40 flex h-[64px] items-center border-b border-line bg-surface px-5 sm:px-6 lg:px-8 xl:top-3 xl:px-9 xl:rounded-tr-[16px]">
      <div className="lg:hidden">
        <BrandMark />
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
        <span className="hidden pr-2 text-[12px] font-medium text-ink sm:inline">
          {dateLabel}
        </span>

        <span className="hidden h-5 w-px bg-line sm:block" />

        <button
          type="button"
          onClick={onSearch}
          aria-label="Search"
          className="ui-transition focus-ring grid h-10 w-10 place-items-center rounded-control text-[#34415B] hover:bg-subtle"
        >
          <Search size={19} strokeWidth={1.8} />
        </button>

        <Link
          to="/notifications"
          aria-label={'Notifications' + (unreadCount ? ', ' + unreadCount + ' unread' : '')}
          className="ui-transition focus-ring relative grid h-10 w-10 place-items-center rounded-control text-[#34415B] hover:bg-subtle"
        >
          <Bell size={19} strokeWidth={1.8} />
          {unreadCount ? (
            <span className="absolute right-[5px] top-[2px] grid h-[17px] min-w-[17px] place-items-center rounded-full bg-danger px-1 text-[9px] font-semibold leading-none text-white">
              {unreadCount}
            </span>
          ) : null}
        </Link>

        <span className="hidden h-5 w-px bg-line sm:block" />

        <div
          className="hidden items-center gap-1 text-[12px] sm:flex"
          role="group"
          aria-label="Language selection"
        >
          <button type="button" className="focus-ring rounded-[7px] px-2 py-1.5 font-semibold text-brand">
            EN
          </button>
          <span className="text-line-strong">|</span>
          <button
            type="button"
            className="font-devanagari focus-ring rounded-[7px] px-2 py-1.5 font-medium text-muted hover:bg-subtle"
          >
            नेपाली
          </button>
        </div>

        <span className="hidden h-5 w-px bg-line sm:block" />

        <button
          type="button"
          aria-label={'Open account menu for ' + teacher.name}
          className="focus-ring ml-1 flex items-center gap-2 rounded-full"
        >
          <span className="grid h-10 w-10 place-items-center rounded-full bg-live-chrome text-[11px] font-semibold text-white">
            {teacher.initials}
          </span>
          <ChevronDown size={15} className="hidden text-muted sm:block" aria-hidden="true" />
        </button>
      </div>
    </header>
  )
}

function AppShell({ teacher, dateLabel, children }) {
  const [searchOpen, setSearchOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(() => getUnreadNotificationCount('teacher'))

  useEffect(() => {
    function handleShortcut(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }

    window.addEventListener('keydown', handleShortcut)
    const unsubscribe = subscribeToNotificationChanges(() => {
      setUnreadCount(getUnreadNotificationCount('teacher'))
    })

    return () => {
      window.removeEventListener('keydown', handleShortcut)
      unsubscribe()
    }
  }, [])

  return (
    <div className="min-h-screen bg-[#EDF2F8] xl:p-3">
      <div className="mx-auto flex min-h-screen max-w-[1720px] bg-surface shadow-app xl:min-h-[calc(100vh-24px)] xl:rounded-[16px]">
        <Sidebar />
        <main className="min-w-0 flex-1 bg-[#F8FAFD]">
          <Topbar
            teacher={teacher}
            dateLabel={dateLabel}
            onSearch={() => setSearchOpen(true)}
            unreadCount={unreadCount}
          />
          {children}
        </main>
      </div>

      <GlobalSearchDialog
        open={searchOpen}
        role="teacher"
        onClose={() => setSearchOpen(false)}
      />
    </div>
  )
}

export default AppShell
