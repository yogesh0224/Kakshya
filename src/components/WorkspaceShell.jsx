import { useState } from 'react'
import {
  BookOpen,
  ChevronDown,
  FileText,
  FolderOpen,
  GraduationCap,
  Home,
  LogOut,
  Plus,
  Settings,
} from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import BrandMark from './BrandMark'
import { getAuthSession, logout } from '../lib/localAuth'
import { getLearningClassIds, getTeachingClassIds } from '../lib/localMemberships'
import { canCreateClass, getTeachingAccess, hasTeachingAccess } from '../lib/localTeachingAccess'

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

function WorkspaceTopbar() {
  const navigate = useNavigate()
  const location = useLocation()
  const session = getAuthSession()
  const [accountOpen, setAccountOpen] = useState(false)
  const initials = initialsFromName(session?.name)
  const teachingAccess = getTeachingAccess(session?.userId)
  const teachingEnabled = hasTeachingAccess(session?.userId)
  const teachingCount = teachingEnabled ? getTeachingClassIds(session?.userId).length : 0
  const learningCount = getLearningClassIds(session?.userId).length
  const creationAvailable = canCreateClass(session?.userId)
  const learningFirst = learningCount > 0 && teachingCount === 0

  function signOut() {
    logout()
    setAccountOpen(false)
    navigate('/auth/login', { replace: true })
  }

  return (
    <header className="sticky top-0 z-40 flex h-[64px] items-center border-b border-line bg-surface px-4 sm:px-6 lg:px-8 xl:top-3 xl:px-9 xl:rounded-tr-[16px]">
      <div className="lg:hidden">
        <Link to="/app" aria-label="Kakshya home" className="focus-ring rounded-[8px]">
          <BrandMark />
        </Link>
      </div>

      <div className="hidden lg:block">
        <p className="text-[11px] font-medium text-muted">Workspace</p>
      </div>

      <div className="ml-auto flex items-center gap-2">
        {location.pathname !== '/teach' ? (
          <Link
            to={creationAvailable && learningFirst ? '/classes/new' : creationAvailable ? '/join' : '/teach'}
            className="ui-transition focus-ring hidden h-9 items-center gap-2 rounded-control border border-line bg-surface px-3 text-[11px] font-semibold text-[#42516A] hover:border-brand/25 hover:bg-brand-soft sm:inline-flex"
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

        <Link
          to={location.pathname === '/teach' ? '/join' : creationAvailable && !learningFirst ? '/classes/new' : '/join'}
          className="ui-transition focus-ring hidden h-9 items-center gap-2 rounded-control bg-brand px-3 text-[11px] font-semibold text-white shadow-[0_4px_12px_rgba(21,94,239,0.14)] hover:bg-brand-strong sm:inline-flex"
        >
          {location.pathname === '/teach' || !creationAvailable || learningFirst
            ? <BookOpen size={15} strokeWidth={1.8} aria-hidden="true" />
            : <Plus size={15} strokeWidth={2} aria-hidden="true" />}
          {location.pathname === '/teach' || !creationAvailable || learningFirst ? 'Join class' : 'Create class'}
        </Link>

        <span className="hidden h-5 w-px bg-line sm:block" />

        <div className="relative ml-1">
          <button
            type="button"
            onClick={() => setAccountOpen((value) => !value)}
            aria-expanded={accountOpen}
            aria-label={'Open account menu for ' + (session?.name || 'account')}
            className="focus-ring flex items-center gap-2 rounded-full"
          >
            <span className="grid h-9 w-9 place-items-center rounded-full bg-live-chrome text-[10px] font-semibold text-white">
              {initials}
            </span>
            <div className="hidden text-left md:block">
              <p className="max-w-[150px] truncate text-[11px] font-semibold leading-4 text-ink">{session?.name}</p>
              <p className="text-[10.5px] leading-[14px] text-muted">Kakshya account</p>
            </div>
            <ChevronDown size={14} className="hidden text-muted sm:block" aria-hidden="true" />
          </button>

          {accountOpen ? (
            <div className="absolute right-0 top-[46px] z-50 w-[220px] overflow-hidden rounded-[10px] border border-line bg-surface p-1.5 shadow-[0_16px_42px_rgba(16,24,40,0.16)]">
              <div className="border-b border-line px-2.5 py-2">
                <p className="truncate text-[11px] font-semibold text-ink">{session?.name}</p>
                <p className="mt-0.5 truncate text-[10px] text-muted">{session?.email || session?.username || 'Kakshya account'}</p>
              </div>
              <Link
                to="/teach"
                onClick={() => setAccountOpen(false)}
                className="focus-ring mt-1 flex h-9 items-center gap-2 rounded-[7px] px-2.5 text-[10.5px] font-medium text-[#42516A] hover:bg-subtle"
              >
                <GraduationCap size={14} strokeWidth={1.8} aria-hidden="true" />
                Teaching access
              </Link>
              <Link
                to="/settings/profile"
                onClick={() => setAccountOpen(false)}
                className="focus-ring flex h-9 items-center gap-2 rounded-[7px] px-2.5 text-[10.5px] font-medium text-[#42516A] hover:bg-subtle"
              >
                <Settings size={14} strokeWidth={1.8} aria-hidden="true" />
                Account settings
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="focus-ring flex h-9 w-full items-center gap-2 rounded-[7px] px-2.5 text-left text-[10.5px] font-medium text-danger hover:bg-danger-soft"
              >
                <LogOut size={14} strokeWidth={1.8} aria-hidden="true" />
                Sign out
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  )
}

function WorkspaceShell({ children }) {
  return (
    <div className="min-h-screen bg-[#EDF2F8] xl:p-3">
      <div className="mx-auto flex min-h-screen max-w-[1720px] bg-surface shadow-app xl:min-h-[calc(100vh-24px)] xl:rounded-[16px]">
        <WorkspaceSidebar />
        <main className="min-w-0 flex-1 bg-[#F8FAFD]">
          <WorkspaceTopbar />
          {children}
        </main>
      </div>
    </div>
  )
}

export default WorkspaceShell
