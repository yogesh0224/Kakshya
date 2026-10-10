import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  BookOpen,
  ChevronDown,
  FileText,
  FolderOpen,
  GraduationCap,
  HelpCircle,
  Home,
  LogOut,
  Plus,
  Settings,
  ShieldCheck,
} from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import BrandMark from './BrandMark'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { logoutFromKakshya } from '../lib/authenticateApi'
import { getLearningClassIds, getTeachingClassIds } from '../lib/localMemberships'
import { canCreateClass, getTeachingAccess, hasTeachingAccess } from '../lib/localTeachingAccess'
import { getUnreadNotificationCount, subscribeToNotificationChanges } from '../lib/localNotifications'
import { subscribeToSettingsChanges } from '../lib/localSettings'

function initialsFromName(name) {
  return String(name || 'Kakshya')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function WorkspaceSidebar() {
  const session = getAuthSession()
  const teachingEnabled = hasTeachingAccess(session?.userId)
  const learningCount = getLearningClassIds(session?.userId).length

  const navItems = [
    { label: 'Home', icon: Home, to: '/app', end: true },
    { label: 'Classes', icon: BookOpen, to: '/classes' },
    ...(learningCount ? [{ label: 'Materials', icon: FileText, to: '/materials' }] : []),
    ...(teachingEnabled
      ? [{ label: 'My Library', icon: FolderOpen, to: '/library' }]
      : [{ label: 'Teach on Kakshya', icon: GraduationCap, to: '/teach' }]),
    ...(session?.isStaff ? [{ label: 'Admin Console', icon: ShieldCheck, to: '/admin' }] : []),
    { label: 'Settings', icon: Settings, to: '/settings/profile' },
  ]

  return (
    <aside className="sticky top-0 hidden h-screen w-[218px] shrink-0 border-r border-line bg-surface lg:flex lg:flex-col xl:top-3 xl:h-[calc(100vh-24px)] xl:rounded-l-[16px]">
      <div className="flex h-[64px] items-center px-6">
        <Link to="/app" aria-label="Kakshya home" className="focus-ring rounded-[8px]">
          <BrandMark />
        </Link>
      </div>

      <nav aria-label="Workspace navigation" className="space-y-1 px-3 pt-3">
        {navItems.map(({ label, icon: Icon, to, end }) => (
          <NavLink
            key={label}
            to={to}
            end={end}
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
        ))}
      </nav>

      <div className="mt-auto" />
    </aside>
  )
}

function WorkspaceTopbar({ mode = 'default', label = 'Workspace' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [session, setSession] = useState(() => getAuthSession())
  const [accountOpen, setAccountOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(() => getUnreadNotificationCount('account'))
  const accountRef = useRef(null)
  const initials = initialsFromName(session?.name)
  const teachingAccess = getTeachingAccess(session?.userId)
  const teachingEnabled = hasTeachingAccess(session?.userId)
  const teachingCount = teachingEnabled ? getTeachingClassIds(session?.userId).length : 0
  const learningCount = getLearningClassIds(session?.userId).length
  const creationAvailable = canCreateClass(session?.userId)
  const learningFirst = learningCount > 0 && teachingCount === 0


  useEffect(() => {
    const refreshSession = (event) => {
      setSession(event.detail?.session || getAuthSession())
      setUnreadCount(getUnreadNotificationCount('account'))
    }
    return subscribeToAuthChanges(refreshSession)
  }, [])

  useEffect(() => {
    const refreshUnread = () => setUnreadCount(getUnreadNotificationCount('account'))
    const unsubscribeNotifications = subscribeToNotificationChanges(refreshUnread)
    const unsubscribeSettings = subscribeToSettingsChanges(refreshUnread)

    return () => {
      unsubscribeNotifications()
      unsubscribeSettings()
    }
  }, [])

  useEffect(() => {
    if (!accountOpen) return undefined

    function handlePointer(event) {
      if (!accountRef.current?.contains(event.target)) setAccountOpen(false)
    }

    function handleKey(event) {
      if (event.key === 'Escape') setAccountOpen(false)
    }

    document.addEventListener('pointerdown', handlePointer)
    document.addEventListener('keydown', handleKey)

    return () => {
      document.removeEventListener('pointerdown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [accountOpen])

  async function signOut() {
    setAccountOpen(false)
    await logoutFromKakshya()
    navigate('/auth/login', { replace: true })
  }

  return (
    <header className="relative sticky top-0 z-40 flex h-[64px] items-center border-b border-line bg-surface px-4 sm:px-6 lg:px-8 xl:top-3 xl:px-9 xl:rounded-tr-[16px]">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-3 left-0 right-0 hidden h-3 bg-[#EDF2F8] xl:block"
      />
      <div className="lg:hidden">
        <Link to="/app" aria-label="Kakshya home" className="focus-ring rounded-[8px]">
          <BrandMark />
        </Link>
      </div>

      <div className="hidden lg:flex lg:items-center lg:gap-2">
        {mode === 'study' ? (
          <span className="grid h-7 w-7 place-items-center rounded-[8px] bg-brand-soft text-brand">
            <BookOpen size={14.5} strokeWidth={1.8} aria-hidden="true" />
          </span>
        ) : null}
        <p className={mode === 'study' ? 'ui-label font-semibold text-[#42516A]' : 'text-[12px] font-medium text-muted'}>
          {label}
        </p>
      </div>

      <div className="ml-auto flex items-center gap-2">
        {mode !== 'study' && location.pathname !== '/teach' ? (
          <Link
            to={creationAvailable && learningFirst ? '/classes/new' : creationAvailable ? '/join' : '/teach'}
            className="ui-transition focus-ring hidden h-10 items-center gap-2 rounded-control border border-line bg-surface px-3.5 text-[12px] font-semibold text-[#42516A] hover:border-brand/25 hover:bg-brand-soft sm:inline-flex"
          >
            {creationAvailable
              ? learningFirst
                ? <Plus size={15} strokeWidth={2} aria-hidden="true" />
                : <BookOpen size={15} strokeWidth={1.8} aria-hidden="true" />
              : <GraduationCap size={15} strokeWidth={1.8} aria-hidden="true" />}
            {creationAvailable
              ? learningFirst
                ? 'Create class'
                : 'Join class'
              : teachingAccess.status === 'requested'
                ? 'Teaching request'
                : teachingEnabled
                  ? 'Teaching access'
                  : 'Teach on Kakshya'}
          </Link>
        ) : null}

        {mode !== 'study' ? (
        <Link
          to={location.pathname === '/teach' ? '/join' : creationAvailable && !learningFirst ? '/classes/new' : '/join'}
          className="ui-transition focus-ring hidden h-10 items-center gap-2 rounded-control bg-brand px-3.5 text-[12px] font-semibold text-white shadow-[0_4px_12px_rgba(21,94,239,0.14)] hover:bg-brand-strong sm:inline-flex"
        >
          {location.pathname === '/teach' || !creationAvailable || learningFirst
            ? <BookOpen size={15} strokeWidth={1.8} aria-hidden="true" />
            : <Plus size={15} strokeWidth={2} aria-hidden="true" />}
          {location.pathname === '/teach' || !creationAvailable || learningFirst ? 'Join class' : 'Create class'}
        </Link>
        ) : null}

        <Link
          to="/notifications"
          aria-label={unreadCount ? 'Notifications, ' + unreadCount + ' unread' : 'Notifications'}
          className={
            'ui-icon-button focus-ring relative rounded-full border border-transparent ' +
            (location.pathname === '/notifications'
              ? 'bg-brand-soft text-brand'
              : 'text-[#526077] hover:bg-subtle hover:text-ink')
          }
        >
          <Bell size={18} strokeWidth={1.8} aria-hidden="true" />
          {unreadCount ? (
            <span className="absolute -right-0.5 -top-0.5 grid min-h-[17px] min-w-[17px] place-items-center rounded-full border-2 border-white bg-danger px-1 ui-micro font-bold leading-none text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          ) : null}
        </Link>

        <span className="hidden h-5 w-px bg-line sm:block" />

        <div ref={accountRef} className="relative ml-1">
          <button
            type="button"
            onClick={() => setAccountOpen((value) => !value)}
            aria-expanded={accountOpen}
            aria-label={'Open account menu for ' + (session?.name || 'account')}
            className="focus-ring flex min-h-10 items-center gap-2 rounded-full px-1.5 py-1 hover:bg-subtle"
          >
            <span className="grid h-9 w-9 place-items-center rounded-full bg-live-chrome text-[12px] font-semibold text-white">
              {initials}
            </span>
            <div className="hidden text-left md:block">
              <p className="max-w-[150px] truncate text-[12px] font-semibold leading-4 text-ink">{session?.name}</p>
              <p className="text-[12px] leading-[14px] text-muted">Kakshya account</p>
            </div>
            <ChevronDown size={14} className="hidden text-muted sm:block" aria-hidden="true" />
          </button>

          {accountOpen ? (
            <div className="app-panel-enter absolute right-0 top-[50px] z-50 w-[260px] overflow-hidden rounded-[12px] border border-line bg-surface p-1.5 shadow-[0_18px_48px_rgba(16,24,40,0.16)]">
              <div className="px-3 py-2.5">
                <p className="truncate text-[13px] font-semibold text-ink">{session?.name}</p>
                <p className="mt-0.5 truncate ui-meta text-muted">{session?.email || session?.username || 'Kakshya account'}</p>
              </div>

              <div className="border-t border-line pt-1.5">
                <Link
                  to="/settings/profile"
                  onClick={() => setAccountOpen(false)}
                  className="focus-ring flex min-h-10 items-center gap-2.5 rounded-[8px] px-3 ui-label text-[#42516A] hover:bg-subtle"
                >
                  <Settings size={15.5} strokeWidth={1.8} aria-hidden="true" />
                  Account settings
                </Link>
                <Link
                  to="/teach"
                  onClick={() => setAccountOpen(false)}
                  className="focus-ring flex min-h-10 items-center gap-2.5 rounded-[8px] px-3 ui-label text-[#42516A] hover:bg-subtle"
                >
                  <GraduationCap size={15.5} strokeWidth={1.8} aria-hidden="true" />
                  {teachingEnabled ? 'Teaching access' : teachingAccess.status === 'requested' ? 'Teaching request' : 'Teach on Kakshya'}
                </Link>
                <Link
                  to="/support"
                  onClick={() => setAccountOpen(false)}
                  className="focus-ring flex min-h-10 items-center gap-2.5 rounded-[8px] px-3 ui-label text-[#42516A] hover:bg-subtle"
                >
                  <HelpCircle size={15.5} strokeWidth={1.8} aria-hidden="true" />
                  Help & support
                </Link>
                {session?.isStaff ? (
                  <Link
                    to="/admin"
                    onClick={() => setAccountOpen(false)}
                    className="focus-ring flex min-h-10 items-center gap-2.5 rounded-[8px] px-3 ui-label text-[#42516A] hover:bg-subtle"
                  >
                    <ShieldCheck size={15.5} strokeWidth={1.8} aria-hidden="true" />
                    Admin Console
                  </Link>
                ) : null}
              </div>

              <div className="mt-1 border-t border-line pt-1.5">
                <button
                  type="button"
                  onClick={signOut}
                  className="focus-ring flex min-h-10 w-full items-center gap-2.5 rounded-[8px] px-3 text-left ui-label text-danger hover:bg-danger-soft"
                >
                  <LogOut size={15.5} strokeWidth={1.8} aria-hidden="true" />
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

function WorkspaceShell({ children, mode = 'default', label = 'Workspace' }) {
  return (
    <div className="min-h-screen bg-[#EDF2F8] xl:p-3">
      <div className="mx-auto flex min-h-screen max-w-[1720px] bg-surface shadow-app xl:min-h-[calc(100vh-24px)] xl:rounded-[16px]">
        <WorkspaceSidebar />
        <main className="min-w-0 flex-1 bg-[#F8FAFD]">
          <WorkspaceTopbar mode={mode} label={label} />
          {children}
        </main>
      </div>
    </div>
  )
}

export default WorkspaceShell
