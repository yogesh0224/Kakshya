import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  ChevronDown,
  Home,
  Library,
  LogOut,
  Menu,
  Search,
  Settings,
  UsersRound,
  X,
} from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import BrandMark from './BrandMark'
import GlobalSearchDialog from './GlobalSearchDialog'
import { getUnreadNotificationCount, subscribeToNotificationChanges } from '../lib/localNotifications'
import { formatAppDateLabel, useLocale } from '../lib/localization'
import { getUserProfile, subscribeToSettingsChanges } from '../lib/localSettings'
import { getAuthSession, logout } from '../lib/localAuth'

const navItems = [
  { labelKey: 'nav.home', icon: Home, to: '/app' },
  { labelKey: 'nav.classes', icon: UsersRound, to: '/classes' },
  { labelKey: 'nav.library', icon: Library, to: '/library' },
  { labelKey: 'nav.settings', icon: Settings, to: '/settings' },
]

function Sidebar({ t, mobileOpen = false, onCloseMobile = () => {} }) {
  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-[240px] shrink-0 border-r border-line bg-surface lg:flex lg:flex-col">
        <div className="flex h-[60px] items-center border-b border-line px-5">
          <Link to="/app" aria-label="Kakshya teaching home" className="focus-ring rounded-[8px]">
            <BrandMark />
          </Link>
        </div>

        <nav aria-label="Primary navigation" className="space-y-1 px-3 pt-3">
          {navItems.map(({ labelKey, icon: Icon, to }) => (
            <NavLink
              key={labelKey}
              to={to}
              end={to === '/app'}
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

        <div className="mt-auto border-t border-line p-4 text-[11px] leading-[17px] text-muted">
          <p className="font-semibold text-[#475467]">Teach &nbsp;·&nbsp; Share &nbsp;·&nbsp; Grow</p>
          <p className="mt-1 text-[11px] text-muted">Kakshya platform</p>
        </div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative flex h-full w-[280px] max-w-[85vw] flex-col border-r border-line bg-surface shadow-2xl animate-in slide-in-from-left duration-200">
            <div className="flex h-[60px] items-center justify-between border-b border-line px-4">
              <Link to="/app" onClick={onCloseMobile} aria-label="Kakshya teaching home" className="focus-ring rounded-[8px]">
                <BrandMark />
              </Link>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="focus-ring grid h-8 w-8 place-items-center rounded-[8px] text-[#475467] hover:bg-subtle hover:text-ink"
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>

            <nav aria-label="Mobile navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
              {navItems.map(({ labelKey, icon: Icon, to }) => (
                <NavLink
                  key={labelKey}
                  to={to}
                  end={to === '/app'}
                  onClick={onCloseMobile}
                  className={({ isActive }) =>
                    [
                      'ui-transition focus-ring flex h-11 w-full items-center gap-3 rounded-[9px] px-3.5 text-left text-[14px] font-medium transition-colors',
                      isActive
                        ? 'bg-brand-soft text-brand font-semibold shadow-xs'
                        : 'text-[#475467] hover:bg-subtle hover:text-ink',
                    ].join(' ')
                  }
                >
                  <Icon size={19} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
                  <span className="truncate">{t(labelKey)}</span>
                </NavLink>
              ))}
            </nav>

            <div className="border-t border-line p-4 text-[11px] leading-[17px] text-muted">
              <p className="font-semibold text-[#475467]">Teach &nbsp;·&nbsp; Share &nbsp;·&nbsp; Grow</p>
              <p className="mt-1 text-[11px] text-muted">Kakshya platform</p>
            </div>
          </aside>
        </div>
      ) : null}
    </>
  )
}

function Topbar({ teacher, dateLabel, onSearch, unreadCount, t, language, onLanguage, accountOpen, onAccountToggle, onSignOut, mobileOpen, onToggleMobile, accountMenuRef }) {
  return (
    <header className="sticky top-0 z-40 flex h-[60px] items-center border-b border-line bg-surface/95 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <div className="flex items-center gap-2.5 lg:hidden">
        <button
          type="button"
          onClick={onToggleMobile}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
          className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] border border-line bg-surface text-[#475467] hover:bg-subtle hover:text-ink"
        >
          {mobileOpen ? <X size={18} strokeWidth={2} /> : <Menu size={18} strokeWidth={2} />}
        </button>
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
          aria-label={t('utility.search')}
          className="ui-transition focus-ring grid h-10 w-10 place-items-center rounded-control text-[#34415B] hover:bg-subtle"
        >
          <Search size={19} strokeWidth={1.8} />
        </button>

        <Link
          to="/notifications"
          aria-label={t('utility.notifications') + (unreadCount ? ', ' + unreadCount + ' unread' : '')}
          className="ui-transition focus-ring relative grid h-10 w-10 place-items-center rounded-control text-[#34415B] hover:bg-subtle"
        >
          <Bell size={19} strokeWidth={1.8} />
          {unreadCount ? (
            <span className="absolute right-[5px] top-[2px] grid h-[17px] min-w-[17px] place-items-center rounded-full bg-danger px-1 text-[10.5px] font-semibold leading-none text-white">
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
          <button
            type="button"
            onClick={() => onLanguage('en')}
            aria-pressed={language === 'en'}
            className={'focus-ring rounded-[7px] px-2 py-1.5 font-semibold ' + (language === 'en' ? 'text-brand' : 'text-muted hover:bg-subtle')}
          >
            EN
          </button>
          <span className="text-line-strong">|</span>
          <button
            type="button"
            onClick={() => onLanguage('ne')}
            aria-pressed={language === 'ne'}
            className={'font-devanagari focus-ring rounded-[7px] px-2 py-1.5 font-medium ' + (language === 'ne' ? 'text-brand' : 'text-muted hover:bg-subtle')}
          >
            नेपाली
          </button>
        </div>

        <span className="hidden h-5 w-px bg-line sm:block" />

        <div ref={accountMenuRef} className="relative ml-1">
          <button
            type="button"
            onClick={onAccountToggle}
            aria-expanded={accountOpen}
            aria-label={'Open account menu for ' + teacher.name}
            className="focus-ring flex items-center gap-2 rounded-full p-0.5 transition-colors hover:bg-subtle"
          >
            <span className="grid h-10 w-10 place-items-center rounded-full bg-live-chrome text-[13px] font-semibold text-white shadow-xs">
              {teacher.initials}
            </span>
            <ChevronDown size={15} className="hidden text-muted sm:block" aria-hidden="true" />
          </button>

          {accountOpen ? (
            <div className="absolute right-0 top-[48px] z-50 w-[220px] overflow-hidden rounded-[12px] border border-line bg-surface p-1.5 shadow-[0_16px_42px_rgba(16,24,40,0.16)]">
              <div className="border-b border-line px-3 py-2.5">
                <p className="truncate text-[13px] font-semibold text-ink">{teacher.name}</p>
                <p className="mt-0.5 text-[11.5px] text-muted">Kakshya account</p>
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

function AppShell({ teacher, dateLabel, children }) {
  const navigate = useNavigate()
  const location = useLocation()
  const session = getAuthSession()
  const { language, localeSettings, setLanguage, t } = useLocale('account')
  const [searchOpen, setSearchOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(() => getUnreadNotificationCount('teacher'))
  const [profile, setProfile] = useState(() => getUserProfile('account'))
  const accountMenuRef = useRef(null)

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
    setMobileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    function handleShortcut(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }

    window.addEventListener('keydown', handleShortcut)
    const unsubscribeNotifications = subscribeToNotificationChanges(() => {
      setUnreadCount(getUnreadNotificationCount('teacher'))
    })
    const unsubscribeSettings = subscribeToSettingsChanges((event) => {
      if (!event.detail?.role || event.detail.role === 'account') {
        setProfile(getUserProfile('account'))
        setUnreadCount(getUnreadNotificationCount('teacher'))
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
      <Sidebar t={t} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          teacher={{
            ...teacher,
            name: session?.name || profile.name || teacher.name,
            initials: (session?.name || profile.name || teacher.name)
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
          language={language}
          onLanguage={setLanguage}
          accountOpen={accountOpen}
          accountMenuRef={accountMenuRef}
          onAccountToggle={() => setAccountOpen((value) => !value)}
          onSignOut={() => {
            logout()
            setAccountOpen(false)
            navigate('/auth/login', { replace: true })
          }}
          mobileOpen={mobileOpen}
          onToggleMobile={() => setMobileOpen((open) => !open)}
        />
        <main className="min-w-0 flex-1">{children}</main>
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
