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
import { useLocale } from '../lib/localization'
import { getUserProfile, subscribeToSettingsChanges } from '../lib/localSettings'

const navItems = [
  { labelKey: 'nav.home', icon: Home, to: '/' },
  { labelKey: 'nav.classes', icon: UsersRound, to: '/classes' },
  { labelKey: 'nav.library', icon: Library, to: '/library' },
  { labelKey: 'nav.settings', icon: Settings, to: '/settings/profile' },
]

function Sidebar({ t }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-[218px] shrink-0 border-r border-line bg-surface lg:flex lg:flex-col xl:top-3 xl:h-[calc(100vh-24px)] xl:rounded-l-[16px]">
      <div className="flex h-[64px] items-center px-6">
        <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-[8px]">
          <BrandMark />
        </Link>
      </div>

      <nav aria-label="Primary navigation" className="space-y-1 px-3 pt-3">
        {navItems.map(({ labelKey, icon: Icon, to }) =>
          to ? (
            <NavLink
              key={labelKey}
              to={to}
              end={to === '/' || to === '/settings/profile'}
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
              <span>{t(labelKey)}</span>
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

function Topbar({ teacher, dateLabel, onSearch, unreadCount, t, language, onLanguage }) {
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

        <Link
          to="/settings/profile"
          aria-label={'Open account settings for ' + teacher.name}
          className="focus-ring ml-1 flex items-center gap-2 rounded-full"
        >
          <span className="grid h-10 w-10 place-items-center rounded-full bg-live-chrome text-[11px] font-semibold text-white">
            {teacher.initials}
          </span>
          <ChevronDown size={15} className="hidden text-muted sm:block" aria-hidden="true" />
        </Link>
      </div>
    </header>
  )
}

function AppShell({ teacher, dateLabel, children }) {
  const { language, setLanguage, t } = useLocale('teacher')
  const [searchOpen, setSearchOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(() => getUnreadNotificationCount('teacher'))
  const [profile, setProfile] = useState(() => getUserProfile('teacher'))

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
      if (!event.detail?.role || event.detail.role === 'teacher') {
        setProfile(getUserProfile('teacher'))
      }
    })

    return () => {
      window.removeEventListener('keydown', handleShortcut)
      unsubscribeNotifications()
      unsubscribeSettings()
    }
  }, [])

  return (
    <div className="min-h-screen bg-[#EDF2F8] xl:p-3">
      <div className="mx-auto flex min-h-screen max-w-[1720px] bg-surface shadow-app xl:min-h-[calc(100vh-24px)] xl:rounded-[16px]">
        <Sidebar t={t} />
        <main className="min-w-0 flex-1 bg-[#F8FAFD]">
          <Topbar
            teacher={{
              ...teacher,
              name: profile.name || teacher.name,
              initials: (profile.name || teacher.name)
                .split(' ')
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0])
                .join('')
                .toUpperCase(),
            }}
            dateLabel={dateLabel}
            onSearch={() => setSearchOpen(true)}
            unreadCount={unreadCount}
            t={t}
            language={language}
            onLanguage={setLanguage}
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
