import '../styles/AdminConsole.css'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  UserRound,
  ChevronDown,
  ClipboardList,
  CalendarRange,
  ReceiptText,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  School,
  UsersRound,
} from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import BrandMark from './BrandMark'
import { logoutFromKakshya } from '../lib/authenticateApi'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'

const navItems = [
  { label: 'Overview', to: '/staff-console-9f3c2a71', end: true, icon: LayoutDashboard },
  { label: 'Teaching requests', to: '/staff-console-9f3c2a71/teaching', icon: GraduationCap },
  { label: 'Support cases', to: '/staff-console-9f3c2a71/support', icon: ClipboardList },
  { label: 'Accounts', to: '/staff-console-9f3c2a71/users', icon: UsersRound },
  { label: 'Institutions', to: '/staff-console-9f3c2a71/subscriptions', icon: School },
  { label: 'Independent Tutors', to: '/staff-console-9f3c2a71/classes', icon: UserRound },
  { label: 'Subscriptions', to: '/staff-console-9f3c2a71/plans', icon: CalendarRange },
  { label: "Billing and payments", to: "/staff-console-9f3c2a71/billing", icon: ReceiptText },
  { label: 'Audit log', to: '/staff-console-9f3c2a71/audit', icon: History },
]

function initials(name) {
  return String(name || 'Admin')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function AdminShell({ title, description, actions, children }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const currentSection = navItems.find(({ to, end }) => pathname === to || (!end && pathname.startsWith(to + '/')))
  const parent = currentSection && pathname !== currentSection.to && pathname !== currentSection.to + '/'
  const [session, setSession] = useState(() => getAuthSession())
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const menuRef = useRef(null)
  const menuButtonRef = useRef(null)

  useEffect(() => subscribeToAuthChanges((event) => setSession(event.detail?.session || getAuthSession())), [])

  useEffect(() => {
    if (!menuOpen) return undefined
    const close = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false)
    }
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    document.addEventListener('focusin', close)
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('focusin', close)
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    setSignOutError('')
    const result = await logoutFromKakshya().catch(() => ({ ok: false }))
    setSigningOut(false)
    if (!result.ok) {
      setSignOutError(result.error || 'Sign-out could not be confirmed.')
      setMenuOpen(true)
      return
    }
    setMenuOpen(false)
    navigate('/auth/login', { replace: true })
  }

  return (
    <div className="admin-console flex min-h-screen bg-[#F8FAFD]">
      <a href="#staff-main-content"
        className="focus-ring sr-only fixed left-4 top-4 z-[60] rounded-lg bg-white px-4 py-2 text-[13px] font-semibold text-brand shadow-panel focus:not-sr-only">
        Skip to main content
      </a>
      <aside className="sticky top-0 hidden h-screen overflow-y-auto w-[228px] shrink-0 border-r border-[#24324A] bg-[#111A2B] lg:flex lg:flex-col">
        <div className="flex h-[60px] items-center border-b border-white/10 px-5">
          <Link to="/staff-console-9f3c2a71" className="focus-ring rounded-[8px] py-1.5">
            <BrandMark inverse />
          </Link>
        </div>

          <div className="px-5 pb-2 pt-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#91A0B8]">
              Admin Console
            </p>
          </div>

          <nav className="space-y-1 px-3 pt-2" aria-label="Admin navigation">
            {navItems.map(({ label, to, end, icon: Icon }) => (
              <NavLink
                key={label}
                to={to}
                end={end}
                className={({ isActive }) =>
                  [
                    'focus-ring flex h-[44px] items-center gap-3 rounded-[10px] px-3 text-[14px] font-medium',
                    isActive
                      ? 'bg-white/10 text-white'
                      : 'text-[#AAB7CB] hover:bg-white/5 hover:text-white',
                  ].join(' ')
                }
              >
                <Icon size={17.5} strokeWidth={1.8} />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="mt-auto border-t border-white/10 p-3">
            <Link
              to="/app"
              className="focus-ring flex h-[42px] items-center gap-3 rounded-[10px] px-3 text-[14px] font-medium text-[#AAB7CB] hover:bg-white/5 hover:text-white"
            >
              <ArrowLeft size={16} strokeWidth={1.8} />
              Back to workspace
            </Link>
          </div>
        </aside>

        <main id="staff-main-content" tabIndex={-1} className="min-w-0 flex-1 bg-[#F8FAFD]">
          <header className="sticky top-0 z-40 flex h-[60px] items-center border-b border-line bg-surface/95 px-4 backdrop-blur-md sm:px-6 lg:px-8">
            <div className="lg:hidden">
              <Link to="/staff-console-9f3c2a71" className="focus-ring rounded-[8px]">
                <BrandMark />
              </Link>
            </div>
            <div className="hidden lg:block">
              <p className="text-sm text-muted">Admin Console <span className="mx-2 text-muted/60">/</span> <span className="font-semibold text-ink">{currentSection?.label}</span></p>
            </div>

            <div ref={menuRef} className="relative ml-auto">
              <button
                ref={menuButtonRef}
                type="button"
                aria-label="Platform account menu"
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? "admin-account-menu" : undefined}
                onClick={() => setMenuOpen((value) => !value)}
                className="focus-ring flex min-h-9 items-center gap-2 rounded-full px-1.5 py-1 hover:bg-subtle"
              >
                <span className="grid h-8 w-8 place-items-center rounded-full bg-[#17243A] text-[12px] font-semibold text-white">
                  {initials(session?.name)}
                </span>
                <div className="hidden text-left sm:block">
                  <p className="max-w-[150px] truncate text-[13px] font-semibold text-ink">{session?.name}</p>
                  <p className="text-[12px] text-muted">Platform operator</p>
                </div>
                <ChevronDown size={13} className="text-muted" />
              </button>

              {menuOpen ? (
                <div id="admin-account-menu" className="admin-popover absolute right-0 top-[46px] z-50 w-[230px] rounded-[12px] border border-line bg-white p-1.5 shadow-[0_18px_48px_rgba(16,24,40,0.16)]">
                  <Link
                    to="/app"
                    onClick={() => setMenuOpen(false)}
                    className="focus-ring flex min-h-9 items-center gap-2.5 rounded-[8px] px-3 text-[14px] font-medium text-[#42516A] hover:bg-subtle"
                  >
                    <ArrowLeft size={15} strokeWidth={1.8} />
                    Workspace
                  </Link>
                  <button
                    type="button"
                    onClick={signOut}
                    disabled={signingOut}
                    className="focus-ring flex min-h-9 w-full items-center gap-2.5 rounded-[8px] px-3 text-left text-[13px] font-medium text-danger hover:bg-danger-soft disabled:opacity-60"
                  >
                    <LogOut size={15} strokeWidth={1.8} />
                    {signingOut ? 'Signing out…' : 'Sign out'}
                  </button>
                  {signOutError ? (
                    <p role="alert" className="px-3 py-2 text-[13px] text-danger">
                      {signOutError}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </header>

          <nav className="border-b border-line bg-white px-4 py-2 lg:hidden" aria-label="Admin mobile navigation">
            <label className="flex items-center gap-3 text-[13px] font-semibold text-muted">
              Section
              <select className="ui-control min-w-0 flex-1 font-semibold text-ink"
                value={currentSection?.to || ''} onChange={(event) => navigate(event.target.value)}>
                {!currentSection && <option value="" disabled>Choose a section</option>}
                {navItems.map(({ label, to }) => <option key={to} value={to}>{label}</option>)}
              </select>
            </label>
          </nav>

          <div className="ui-container-workspace ui-page" data-admin-detail={parent || undefined}>
            <section className="admin-title">
              <div>
                {parent && <Link className="admin-parent" to={currentSection.to}>
                  <ArrowLeft size={15} aria-hidden="true" /> Back to {currentSection.label.toLowerCase()}
                </Link>}
                <h1 className="ui-page-title text-ink">{title}</h1>
                {description && <p className="mt-1 max-w-[760px] text-[13px] leading-5 text-muted">{description}</p>}
              </div>
              {actions}
            </section>
            {children}
          </div>
        </main>
    </div>
  )
}

export default AdminShell
