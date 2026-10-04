import { useEffect, useState } from 'react'
import {
  Bell,
  ChevronDown,
  ClipboardList,
  Download,
  Home,
  Layers3,
  Search,
} from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import BrandMark from './BrandMark'
import GlobalSearchDialog from './GlobalSearchDialog'
import { getUnreadNotificationCount, subscribeToNotificationChanges } from '../lib/localNotifications'
import { formatAppDateLabel, useLocale } from '../lib/localization'
import { getUserProfile, subscribeToSettingsChanges } from '../lib/localSettings'

const navItems = [
  { labelKey: 'nav.home', icon: Home, to: '/student' },
  { labelKey: 'nav.classes', icon: Layers3, to: '/student/classes' },
  { labelKey: 'nav.tasks', icon: ClipboardList, to: '/student/assignments' },
  { labelKey: 'nav.downloads', icon: Download, to: '/student/downloads' },
]

function DesktopRail({ student, t }) {
  return (
    <aside className="hidden w-[210px] shrink-0 border-r border-line bg-surface lg:flex lg:flex-col">
      <div className="flex h-[64px] items-center px-6">
        <Link to="/student" aria-label="Kakshya student home" className="focus-ring rounded-[8px]">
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
                'ui-transition focus-ring flex h-[44px] items-center gap-3 rounded-[10px] px-3.5 text-[13px] font-medium',
                isActive ? 'bg-brand-soft text-brand' : 'text-[#44516B] hover:bg-subtle hover:text-ink',
              ].join(' ')
            }
          >
            <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
            {t(labelKey)}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto border-t border-line p-4">
        <div className="flex items-center gap-3 rounded-[10px] px-2 py-2">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-brand">
            {student.initials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[10.5px] font-semibold text-ink">{student.name}</p>
            <p className="mt-0.5 text-[9px] text-muted">{t('role.student')}</p>
          </div>
        </div>
      </div>
    </aside>
  )
}

function StudentTopbar({ student, dateLabel, onSearch, unreadCount, t }) {
  return (
    <header className="sticky top-0 z-40 flex h-[60px] items-center border-b border-line bg-surface px-4 sm:px-5 lg:h-[64px] lg:px-6">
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
        <Link
          to="/student/settings/profile"
          className="focus-ring ml-1 flex items-center gap-1 rounded-full"
          aria-label={'Open account settings for ' + student.name}
        >
          <span className="grid h-9 w-9 place-items-center rounded-full bg-live-chrome text-[10px] font-semibold text-white">
            {student.initials}
          </span>
          <ChevronDown size={14} className="hidden text-muted sm:block" aria-hidden="true" />
        </Link>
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
              'focus-ring flex flex-col items-center justify-center gap-1 rounded-[8px] text-[9px] font-semibold',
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
  const { localeSettings, t } = useLocale('student')
  const [searchOpen, setSearchOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(() => getUnreadNotificationCount('student'))
  const [profile, setProfile] = useState(() => getUserProfile('student'))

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
      if (!event.detail?.role || event.detail.role === 'student') {
        setProfile(getUserProfile('student'))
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
    <div className="min-h-screen bg-[#EDF2F8] lg:p-3">
      <div className="mx-auto flex min-h-screen max-w-[1500px] overflow-hidden bg-surface shadow-app lg:min-h-[calc(100vh-24px)] lg:rounded-[16px]">
        <DesktopRail
          student={{
            ...student,
            name: profile.name || student.name,
            initials: (profile.name || student.name)
              .split(' ')
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0])
              .join('')
              .toUpperCase(),
          }}
          t={t}
        />
        <main className="min-w-0 flex-1 bg-[#F8FAFD] pb-[72px] lg:pb-0">
          <StudentTopbar
            student={{
              ...student,
              name: profile.name || student.name,
              initials: (profile.name || student.name)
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
          />
          {children}
        </main>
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
