import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  ChevronDown,
  FileText,
  Home,
  LogOut,
  Layers3,
  Search,
  Settings,
} from 'lucide-react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import BrandMark from './BrandMark'
import GlobalSearchDialog from './GlobalSearchDialog'
import { getUnreadNotificationCount, subscribeToNotificationChanges } from '../lib/localNotifications'
import { formatAppDateLabel, useLocale } from '../lib/localization'
import { getUserProfile, subscribeToSettingsChanges } from '../lib/localSettings'
import { getAuthSession, logout } from '../lib/localAuth'

const navItems = [
  { labelKey: 'nav.home', icon: Home, to: '/app' },
  { labelKey: 'nav.classes', icon: Layers3, to: '/student/classes' },
  { labelKey: 'nav.materials', icon: FileText, to: '/materials' },
]

function DesktopRail({ student, t }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-[240px] shrink-0 border-r border-line bg-surface lg:flex lg:flex-col">
      <div className="flex h-[60px] items-center border-b border-line px-5">
        <Link to="/app" aria-label="Kakshya home" className="focus-ring rounded-[8px]">
          <BrandMark />
        </Link>
      </div>

      <nav aria-label="Student navigation" className="space-y-1 px-3 pt-3">
        {navItems.map(({ labelKey, icon: Icon, to }) => (
          <NavLink
            key={labelKey}
            to={to}
            end={to === '/student'}
            className={({ isActive }) =>
              [
                'ui-transition focus-ring flex h-10 w-full items-center gap-3 rounded-[9px] px-3 text-left text-[13.5px] font-medium transition-colors',
                isActive
                  ? 'bg-brand-soft text-brand font-semibold shadow-xs'
                  : 'text-[#475467] hover:bg-subtle hover:text-ink',
              ].join(' ')
            }
          >
            <Icon size={18} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
            <span className="truncate">{t(labelKey)}</span>
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto border-t border-line p-3">
        <Link
          to="/settings/profile"
          className="focus-ring flex items-center gap-2.5 rounded-[10px] bg-subtle p-2 transition-colors hover:bg-subtle/80 hover:ring-1 hover:ring-line"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">
            {student.initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold text-ink">{student.name}</p>
            <p className="truncate text-[11px] text-muted">Student</p>
          </div>
        </Link>
      </div>
    </aside>
  )
}

function StudentTopbar({ student, dateLabel, onSearch, unreadCount, t, accountOpen, onAccountToggle, onSignOut, accountMenuRef }) {
  return (
    <header className="sticky top-0 z-40 flex h-[60px] items-center border-b border-line bg-surface/95 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <div className="lg:hidden">
        <Link to="/student" className="focus-ring rounded-[8px]" aria-label="Kakshya student home">
          <BrandMark />
        </Link>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <span className="hidden pr-2 text-[10.5px] font-medium text-muted sm:inline">{dateLabel}</span>
        <button
          type="button"
          onClick={onSearch}
          aria-label={t('utility.search')}
          className="focus-ring grid h-9 w-9 place-items-center rounded-control text-[#34415B] hover:bg-subtle"
        >
          <Search size={18} strokeWidth={1.8} />
        </button>
        <Link
          to="/student/notifications"
          aria-label={t('utility.notifications') + (unreadCount ? ', ' + unreadCount + ' unread' : '')}
          className="focus-ring relative grid h-9 w-9 place-items-center rounded-control text-[#34415B] hover:bg-subtle"
        >
          <Bell size={18} strokeWidth={1.8} />
          {unreadCount ? <span className="absolute right-[4px] top-[3px] h-2 w-2 rounded-full bg-danger" /> : null}
        </Link>
        <div ref={accountMenuRef} className="relative ml-1">
          <button
            type="button"
            onClick={onAccountToggle}
            aria-expanded={accountOpen}
            className="focus-ring flex items-center gap-1.5 rounded-full p-0.5 transition-colors hover:bg-subtle"
            aria-label={'Open account menu for ' + student.name}
          >
            <span className="grid h-9 w-9 place-items-center rounded-full bg-live-chrome text-[12px] font-semibold text-white shadow-xs">
              {student.initials}
            </span>
            <ChevronDown size={14} className="hidden text-muted sm:block" aria-hidden="true" />
          </button>

          {accountOpen ? (
            <div className="absolute right-0 top-[46px] z-50 w-[220px] overflow-hidden rounded-[12px] border border-line bg-surface p-1.5 shadow-[0_16px_42px_rgba(16,24,40,0.16)]">
              <div className="border-b border-line px-3 py-2.5">
                <p className="truncate text-[13px] font-semibold text-ink">{student.name}</p>
                <p className="mt-0.5 text-[11.5px] text-muted">Kakshya student account</p>
              </div>
              <div className="pt-1">
                <Link
                  to="/settings/profile"
                  onClick={() => onAccountToggle()}
                  className="focus-ring flex h-9 items-center gap-2.5 rounded-[8px] px-2.5 text-[12.5px] font-medium text-[#42516A] transition-colors hover:bg-subtle"
                >
                  <Settings size={15} strokeWidth={1.8} aria-hidden="true" />
                  Account settings
                </Link>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="focus-ring flex h-9 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-left text-[12.5px] font-medium text-danger transition-colors hover:bg-danger-soft"
                >
                  <LogOut size={15} strokeWidth={1.8} aria-hidden="true" />
                  Sign out
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  )
}

function MobileBottomNav({ t }) {
  return (
    <nav
      aria-label="Student mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 grid h-[64px] grid-cols-4 border-t border-line bg-surface px-3 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {navItems.map(({ labelKey, icon: Icon, to }) => (
        <NavLink
          key={labelKey}
          to={to}
          end={to === '/student'}
          className={({ isActive }) =>
            [
              'focus-ring flex flex-col items-center justify-center gap-1 rounded-[8px] text-[10.5px] font-semibold',
              isActive ? 'text-brand' : 'text-muted',
            ].join(' ')
          }
        >
          <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>{t(labelKey)}</span>
        </NavLink>
      ))}
    </nav>
  )
}

function StudentShell({ student, dateLabel, children }) {
  const navigate = useNavigate()
  const { localeSettings, t } = useLocale('account')
  const [searchOpen, setSearchOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(() => getUnreadNotificationCount('student'))
  const [profile, setProfile] = useState(() => getUserProfile('account'))
  const accountMenuRef = useRef(null)
  const session = getAuthSession()
  const sessionName = session?.name || ''

  useEffect(() => {
    if (!accountOpen) return undefined
    const handlePointerDown = (event) => {
      if (!accountMenuRef.current?.contains(event.target)) {
        setAccountOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [accountOpen])

  useEffect(() => {
    function handleShortcut(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }

    window.addEventListener('keydown', handleShortcut)
    const unsubscribeNotifications = subscribeToNotificationChanges(() => {
      setUnreadCount(getUnreadNotificationCount('student'))
    })
    const unsubscribeSettings = subscribeToSettingsChanges((event) => {
      if (!event.detail?.role || event.detail.role === 'account') {
        setProfile(getUserProfile('account'))
        setUnreadCount(getUnreadNotificationCount('student'))
      }
    })

    return () => {
      window.removeEventListener('keydown', handleShortcut)
      unsubscribeNotifications()
      unsubscribeSettings()
    }
  }, [])

  return (
    <div className="flex min-h-screen bg-[#F8FAFD]">
      <DesktopRail
        student={{
          ...student,
          name: sessionName || profile.name || student.name,
          initials: (sessionName || profile.name || student.name)
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0])
            .join('')
            .toUpperCase(),
        }}
        t={t}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <StudentTopbar
          student={{
            ...student,
            name: sessionName || profile.name || student.name,
            initials: (sessionName || profile.name || student.name)
              .split(' ')
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0])
              .join('')
              .toUpperCase(),
          }}
          dateLabel={formatAppDateLabel(dateLabel, localeSettings)}
          onSearch={() => setSearchOpen(true)}
          unreadCount={unreadCount}
          t={t}
          accountOpen={accountOpen}
          accountMenuRef={accountMenuRef}
          onAccountToggle={() => setAccountOpen((value) => !value)}
          onSignOut={() => {
            logout()
            setAccountOpen(false)
            navigate('/auth/login', { replace: true })
          }}
        />
        <main className="min-w-0 flex-1 pb-[72px] lg:pb-0">{children}</main>
      </div>
      <MobileBottomNav t={t} />

      <GlobalSearchDialog
        open={searchOpen}
        role="student"
        onClose={() => setSearchOpen(false)}
      />
    </div>
  )
}

export default StudentShell
