import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  BookOpen,
  Building2,
  ChevronDown,
  FileText,
  FolderOpen,
  GraduationCap,
  HelpCircle,
  Home,
  LogOut,
  Menu,
  PanelLeft,
  Plus,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import BrandMark from './BrandMark'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { logoutFromKakshya } from '../lib/authenticateApi'
import { getLearningClassIds, getTeachingClassIds } from '../lib/localMemberships'
import { useClassroomDirectory } from '../lib/useClassroomDirectory'
import { canCreateClass, getTeachingAccess, hasTeachingAccess } from '../lib/localTeachingAccess'
import { getUnreadNotificationCount, hydrateAccountNotifications, subscribeToNotificationChanges } from '../lib/localNotifications'
import { subscribeToSettingsChanges } from '../lib/localSettings'
import { WORKSPACE_TERMS } from '../lib/workspaceVocabulary'
import { listInstitutions, listMyInstitutionAccessRequests } from '../lib/institutionApi'
import { EMPTY_INSTITUTION_NAV, INSTITUTION_REQUESTS_CHANGED, institutionNavForAccount, institutionNavFromDirectory } from '../lib/institutionNavigation'

function initialsFromName(name) {
  return String(name || 'Kakshya')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function WorkspaceSidebar({ mobileOpen = false, onCloseMobile = () => {},
  drawerRef, closeButtonRef, home = false, collapsed = false, managedCount = 0 }) {
  const location = useLocation()
  const [session, setSession] = useState(() => getAuthSession())
  const teachingEnabled = hasTeachingAccess(session?.userId)
  const learningCount = getLearningClassIds(session?.userId).length
  const [institutionNavigation, setInstitutionNavigation] = useState(EMPTY_INSTITUTION_NAV)
  const currentInstitutionNavigation = institutionNavForAccount(session?.userId, institutionNavigation)

  useEffect(() => subscribeToAuthChanges(() => setSession(getAuthSession())), [])

  useEffect(() => {
    let active = true
    let refreshSequence = 0
    setInstitutionNavigation(EMPTY_INSTITUTION_NAV)
    if (session?.authSource !== 'django' || !session?.userId) return () => { active = false }
    const refresh = () => {
      const sequence = ++refreshSequence
      void Promise.all([listInstitutions(), listMyInstitutionAccessRequests()]).then(([directory, applications]) => {
        if (!active || sequence !== refreshSequence || getAuthSession()?.userId !== session.userId) return
        setInstitutionNavigation({
          ...institutionNavFromDirectory(directory.ok ? directory.data : null, applications.ok ? applications.data : null),
          accountId: session.userId,
        })
      })
    }
    refresh()
    window.addEventListener(INSTITUTION_REQUESTS_CHANGED, refresh)
    return () => {
      active = false
      window.removeEventListener(INSTITUTION_REQUESTS_CHANGED, refresh)
    }
  }, [session?.userId, session?.authSource])

  const settings = { label: 'Settings', icon: Settings, to: '/settings/profile' }
  const hasManagement = currentInstitutionNavigation.staff || managedCount > 0
  const navItems = [
    { label: WORKSPACE_TERMS.home, icon: Home, to: '/app', end: true },
    { label: WORKSPACE_TERMS.classes, icon: BookOpen, to: '/classes' },
    ...(learningCount ? [{ label: WORKSPACE_TERMS.sharedMaterials, icon: FileText, to: '/materials' }] : []),
    ...(teachingEnabled
      ? [{ label: WORKSPACE_TERMS.myLibrary, icon: FolderOpen, to: '/library' }]
      : []),
    ...(session?.isStaff ? [{ label: 'Admin Console', icon: ShieldCheck, to: '/staff-console-9f3c2a71' }] : []),
    ...(hasManagement
      ? [{ label: currentInstitutionNavigation.multipleManaged || managedCount > 1
          ? (home ? 'My Institutions' : 'My institutions')
          : (home ? 'My Institution' : 'My institution'),
           icon: Building2, to: '/institutions' }]
      : []),
    ...(!home ? [settings] : []),
    ...(currentInstitutionNavigation.invitations && !hasManagement
      ? [{ label: 'Institution invitation', icon: Building2, to: '/institutions' }]
      : []),
    ...(currentInstitutionNavigation.activeRequest && !hasManagement &&
      !currentInstitutionNavigation.invitations
      ? [{ label: 'Institution request', icon: Building2, to: '/institutions' }]
      : []),
    ...currentInstitutionNavigation.teachers.map((org) => ({
      label: org.name || 'My institution',
      icon: Building2,
      to: '/institution-workspace/' + encodeURIComponent(org.id),
      institutionWorkspace: true,
    })),
    ...(home ? [settings] : []),
  ]

  return (
    <>
      <aside id={home ? 'home-sidebar' : undefined}
        className={'sticky top-0 hidden h-screen shrink-0 border-r border-line bg-surface lg:flex-col ' +
          (home ? 'w-56 ' : 'w-[240px] ') + (collapsed ? '' : 'lg:flex')}>
        <div className="flex h-[60px] items-center border-b border-line px-5">
          <Link to="/app" aria-label="Kakshya home" className="focus-ring rounded-[8px]">
            <BrandMark />
          </Link>
        </div>

        <nav aria-label="Workspace navigation" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4 pt-3">
          {navItems.map(({ label, icon: Icon, to, end, institutionWorkspace }, index) => (
            <div key={to}>
              {institutionWorkspace && !navItems[index - 1]?.institutionWorkspace &&
                <p className="mb-2 mt-4 border-t border-line px-3 pt-4 text-[10px] font-bold uppercase tracking-[0.12em] text-muted">{home ? 'Institution' : 'Teaching at'}</p>}

            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                [
                  'ui-transition focus-ring flex h-10 w-full items-center gap-3 rounded-[9px] px-3 text-left text-[13.5px] font-medium transition-colors',
                  isActive || (to === '/classes' && location.pathname.startsWith('/student/classes')) ||
                    (to === '/settings/profile' && location.pathname.startsWith('/settings/'))
                    ? 'bg-brand-soft text-brand font-semibold shadow-xs'
                    : 'text-[#475467] hover:bg-subtle hover:text-ink',
                ].join(' ')
              }
            >
              <Icon size={18} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
              <span className="truncate" title={label}>{label}</span>
            </NavLink>
            </div>
          ))}
        </nav>

      </aside>

      {mobileOpen ? (
        <div id="workspace-mobile-navigation" ref={drawerRef} className="fixed inset-0 z-50 lg:hidden"
          role="dialog" aria-modal="true" aria-label="Navigation menu"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              onCloseMobile()
              return
            }
            if (event.key !== 'Tab') return
            const controls = [...drawerRef.current.querySelectorAll(
              'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
            )].filter((node) => node.getClientRects().length)
            if (!controls.length) return
            const first = controls[0]
            const last = controls[controls.length - 1]
            if (event.shiftKey && (document.activeElement === first || !drawerRef.current.contains(document.activeElement))) {
              event.preventDefault()
              last.focus()
            } else if (!event.shiftKey && (document.activeElement === last || !drawerRef.current.contains(document.activeElement))) {
              event.preventDefault()
              first.focus()
            }
          }}>
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative flex h-full w-[280px] max-w-[85vw] flex-col border-r border-line bg-surface shadow-2xl animate-in slide-in-from-left duration-200">
            <div className="flex h-[60px] items-center justify-between border-b border-line px-4">
              <Link to="/app" onClick={onCloseMobile} aria-label="Kakshya home" className="focus-ring rounded-[8px]">
                <BrandMark />
              </Link>
              <button
                type="button"
                ref={closeButtonRef}
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="focus-ring grid h-10 w-10 place-items-center rounded-[8px] text-[#475467] hover:bg-subtle hover:text-ink"
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>

            <nav aria-label="Mobile workspace navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
              {navItems.map(({ label, icon: Icon, to, end, institutionWorkspace }, index) => (
            <div key={to}>
              {institutionWorkspace && !navItems[index - 1]?.institutionWorkspace &&
                <p className="mb-2 mt-4 border-t border-line px-3 pt-4 text-[10px] font-bold uppercase tracking-[0.12em] text-muted">{home ? 'Institution' : 'Teaching at'}</p>}

                <NavLink
                  to={to}
                  end={end}
                  onClick={onCloseMobile}
                  className={({ isActive }) =>
                    [
                      'ui-transition focus-ring flex h-11 w-full items-center gap-3 rounded-[9px] px-3.5 text-left text-[14px] font-medium transition-colors',
                      isActive || (to === '/classes' && location.pathname.startsWith('/student/classes')) ||
                        (to === '/settings/profile' && location.pathname.startsWith('/settings/'))
                        ? 'bg-brand-soft text-brand font-semibold shadow-xs'
                        : 'text-[#475467] hover:bg-subtle hover:text-ink',
                    ].join(' ')
                  }
                >
                  <Icon size={19} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
                  <span className="truncate" title={label}>{label}</span>
                </NavLink>
                </div>
              ))}
            </nav>

          </aside>
        </div>
      ) : null}
    </>
  )
}

function WorkspaceTopbar({ hideClassShortcuts, mode = 'default', label = 'Workspace', mobileNavOpen = false,
  onToggleMobileNav = () => {}, mobileMenuButtonRef, onBeforeNavigate, collapsed, onToggleSidebar }) {
  useClassroomDirectory()
  const navigate = useNavigate()
  const location = useLocation()
  const [session, setSession] = useState(() => getAuthSession())
  const [accountOpen, setAccountOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const [unreadCount, setUnreadCount] = useState(() => getUnreadNotificationCount('account'))
  const accountRef = useRef(null)
  const accountButtonRef = useRef(null)
  const initials = initialsFromName(session?.name)
  const teachingAccess = getTeachingAccess(session?.userId)
  const teachingEnabled = hasTeachingAccess(session?.userId)
  const teachingCount = teachingEnabled ? getTeachingClassIds(session?.userId).length : 0
  const learningCount = getLearningClassIds(session?.userId).length
  const creationAvailable = canCreateClass(session?.userId)
  const learningFirst = learningCount > 0 && teachingCount === 0
  const showClassShortcuts = mode !== 'study' && !hideClassShortcuts && location.pathname === '/app'
  const section = {
    classes: 'Classes', student: 'Learning', materials: 'Materials', library: 'My Library',
    notifications: 'Notifications', settings: 'Settings', join: 'Join class',
  }[location.pathname.split('/')[1]]
  const currentLabel = label === 'Workspace' ? section : label


  useEffect(() => {
    const refreshSession = () => {
      // Browser events are forgeable. Only use identity accepted from Django.
      setSession(getAuthSession())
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
    if (session?.authSource !== 'django' || !session.userId) return undefined
    const refresh = () => { if (!document.hidden) void hydrateAccountNotifications() }
    if (!document.hidden) void hydrateAccountNotifications({ passive: true })
    // No false "live" promise: ordinary event feed refreshes while visible.
    const timer = window.setInterval(refresh, 45000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [session])

  useEffect(() => {
    if (!accountOpen) return undefined

    function handlePointer(event) {
      if (!accountRef.current?.contains(event.target)) setAccountOpen(false)
    }

    function handleKey(event) {
      if (event.key === 'Escape') {
        setAccountOpen(false)
        accountButtonRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointer)
    document.addEventListener('keydown', handleKey)

    return () => {
      document.removeEventListener('pointerdown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [accountOpen])

  async function signOut() {
    if (signingOut || await onBeforeNavigate?.() === false) return
    setSigningOut(true)
    setSignOutError('')
    const result = await logoutFromKakshya()
    setSigningOut(false)
    if (!result.ok) {
      setSignOutError(result.error || 'Sign-out could not be confirmed.')
      setAccountOpen(true)
      return
    }
    setAccountOpen(false)
    navigate('/auth/login', { replace: true })
  }

  return (
    <header className="sticky top-0 z-40 flex h-[60px] items-center border-b border-line bg-surface/95 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <div className="flex items-center gap-2.5 lg:hidden">
        <button
          type="button"
          ref={mobileMenuButtonRef}
          onClick={onToggleMobileNav}
          aria-controls="workspace-mobile-navigation"
          aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileNavOpen}
          className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] border border-line bg-surface text-[#475467] hover:bg-subtle hover:text-ink"
        >
          {mobileNavOpen ? <X size={18} strokeWidth={2} /> : <Menu size={18} strokeWidth={2} />}
        </button>
        <Link to="/app" aria-label="Kakshya home" className="focus-ring rounded-[8px]">
          <BrandMark />
        </Link>
      </div>

      {mode === 'home' ? (
        <button type="button" aria-controls="home-sidebar" aria-expanded={!collapsed}
          aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
          title={collapsed ? 'Show sidebar' : 'Hide sidebar'} onClick={onToggleSidebar}
          className="focus-ring hidden h-10 w-10 place-items-center rounded-lg text-muted hover:bg-subtle hover:text-ink lg:grid">
          <PanelLeft size={18} aria-hidden="true" />
        </button>
      ) : (
        <nav aria-label="Breadcrumb" className="hidden items-center gap-2 text-[13px] font-semibold lg:flex">
          <Link to="/app" className="focus-ring rounded text-muted hover:text-brand">Workspace</Link>
          {currentLabel && <>
            <span aria-hidden="true" className="text-line-strong">/</span>
            <span className="text-ink">{currentLabel}</span>
          </>}
        </nav>
      )}

      <div className="ml-auto flex items-center gap-2">
        {showClassShortcuts && (mode !== 'home' || creationAvailable) &&
          (teachingEnabled || teachingAccess.status === 'requested') ? (
          <Link
            to={creationAvailable && learningFirst ? '/classes/new' : creationAvailable ? '/join' : '/teach'}
            className="ui-transition focus-ring hidden h-9 items-center gap-2 rounded-[8px] border border-line bg-surface px-3.5 text-[12px] font-semibold text-[#42516A] hover:border-brand/25 hover:bg-brand-soft sm:inline-flex"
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

        {showClassShortcuts ? (
        <Link
          to={creationAvailable && !learningFirst ? '/classes/new' : '/join'}
          className="ui-transition focus-ring hidden h-9 items-center gap-2 rounded-[8px] bg-brand px-3.5 text-[12px] font-semibold text-white shadow-xs hover:bg-brand-strong sm:inline-flex"
        >
          {!creationAvailable || learningFirst
            ? <BookOpen size={15} strokeWidth={1.8} aria-hidden="true" />
            : <Plus size={15} strokeWidth={2} aria-hidden="true" />}
          {!creationAvailable || learningFirst ? 'Join class' : 'Create class'}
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
            <span className="absolute -right-0.5 -top-0.5 grid min-h-[16px] min-w-[16px] place-items-center rounded-full border-2 border-white bg-danger px-1 text-[10px] font-bold leading-none text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          ) : null}
        </Link>

        <span className="hidden h-5 w-px bg-line sm:block" />

        <div ref={accountRef} className="relative ml-1">
          <button
            type="button"
            ref={accountButtonRef}
            onClick={() => setAccountOpen((value) => !value)}
            aria-controls="workspace-account-menu"
            aria-expanded={accountOpen}
            aria-label={'Open account menu for ' + (session?.name || 'account')}
            className="focus-ring flex min-h-9 items-center gap-2 rounded-full px-1.5 py-1 hover:bg-subtle"
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-live-chrome text-[11px] font-semibold text-white">
              {initials}
            </span>
            <div className="hidden text-left md:block">
              <p className="max-w-[140px] truncate text-[12px] font-semibold leading-4 text-ink">{session?.name}</p>
              {mode !== 'home' && <p className="text-[11px] leading-[13px] text-muted">Kakshya account</p>}
            </div>
            <ChevronDown size={13} className="hidden text-muted sm:block" aria-hidden="true" />
          </button>

          {accountOpen ? (
            <div id="workspace-account-menu" className="app-panel-enter absolute right-0 top-[48px] z-50 max-h-[calc(100dvh-72px)] w-[260px] overflow-y-auto rounded-[12px] border border-line bg-surface p-1.5 shadow-[0_18px_48px_rgba(16,24,40,0.16)]">
              <div className="px-3 py-2.5">
                <p className="truncate text-[13px] font-semibold text-ink">{session?.name}</p>
                <p className="mt-0.5 truncate ui-meta text-muted">{session?.email || session?.username || 'Kakshya account'}</p>
              </div>

              <div className="border-t border-line pt-1.5">
                <Link
                  to="/settings/profile"
                  onClick={() => setAccountOpen(false)}
                  className="focus-ring flex min-h-9 items-center gap-2.5 rounded-[8px] px-3 ui-label text-[#42516A] hover:bg-subtle"
                >
                  <Settings size={15} strokeWidth={1.8} aria-hidden="true" />
                  Account settings
                </Link>
                <Link
                  to="/teach"
                  onClick={() => setAccountOpen(false)}
                  className="focus-ring flex min-h-9 items-center gap-2.5 rounded-[8px] px-3 ui-label text-[#42516A] hover:bg-subtle"
                >
                  <GraduationCap size={15} strokeWidth={1.8} aria-hidden="true" />
                  {teachingEnabled ? 'Teaching access' : teachingAccess.status === 'requested' ? 'Teaching request' : 'Teach on Kakshya'}
                </Link>
                <Link to="/for-institutions"
                  onClick={() => setAccountOpen(false)}
                  className="focus-ring flex min-h-9 items-center gap-2.5 rounded-[8px] px-3 ui-label text-[#42516A] hover:bg-subtle">
                  <Building2 size={15} strokeWidth={1.8} aria-hidden="true" />
                  For Institutions
                </Link>
                <Link
                  to="/support"
                  onClick={() => setAccountOpen(false)}
                  className="focus-ring flex min-h-9 items-center gap-2.5 rounded-[8px] px-3 ui-label text-[#42516A] hover:bg-subtle"
                >
                  <HelpCircle size={15} strokeWidth={1.8} aria-hidden="true" />
                  Help & support
                </Link>
                {session?.isStaff ? (
                  <Link
                    to="/staff-console-9f3c2a71"
                    onClick={() => setAccountOpen(false)}
                    className="focus-ring flex min-h-9 items-center gap-2.5 rounded-[8px] px-3 ui-label text-[#42516A] hover:bg-subtle"
                  >
                    <ShieldCheck size={15} strokeWidth={1.8} aria-hidden="true" />
                    Admin Console
                  </Link>
                ) : null}
              </div>

              <div className="mt-1 border-t border-line pt-1.5">
                <button
                  type="button"
                  onClick={signOut}
                  disabled={signingOut}
                  className="focus-ring flex min-h-9 w-full items-center gap-2.5 rounded-[8px] px-3 text-left ui-label text-danger hover:bg-danger-soft disabled:opacity-60"
                >
                  <LogOut size={15} strokeWidth={1.8} aria-hidden="true" />
                  {signingOut ? 'Signing out…' : 'Sign out'}
                </button>
                {signOutError ? (
                  <p role="alert" className="px-3 py-2 text-[12px] text-danger">
                    {signOutError}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  )
}

function WorkspaceShell({ children, hideClassShortcuts = false, mode = 'default', label = 'Workspace', hideSidebar = false, hideTopbar = false, onBeforeNavigate, mainLabel, mainTabIndex = -1, managedCount = null }) {
  const approvedLink = useRef(null)
  const contentId = onBeforeNavigate ? 'institution-main-content' : 'workspace-main-content'
  const [sidebarHidden, setSidebarHidden] = useState(false)
  const home = mode === 'home' || managedCount !== null
  const [mobileOpen, setMobileOpen] = useState(false)
  const mobileMenuButtonRef = useRef(null)
  const drawerRef = useRef(null)
  const closeButtonRef = useRef(null)
  const location = useLocation()

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!mobileOpen) return undefined
    const previous = document.activeElement
    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()
    return () => {
      document.body.style.overflow = originalOverflow
      if (previous?.isConnected) previous.focus()
      else mobileMenuButtonRef.current?.focus()
    }
  }, [mobileOpen])

  return (
    <div className={home ? 'home-shell flex min-h-screen bg-[#F7F8FA]' : 'flex min-h-screen bg-[#F8FAFD]'} onClickCapture={(event) => {
      if (!onBeforeNavigate || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = event.target.closest?.('a[href]')
      if (!anchor || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return
      const target = new URL(anchor.href, window.location.href)
      if (target.origin !== window.location.origin || (target.pathname === window.location.pathname && target.search === window.location.search)) return
      if (approvedLink.current === anchor) return
      event.preventDefault()
      event.stopPropagation()
      Promise.resolve(onBeforeNavigate()).then(allowed => {
        if (allowed === false || !anchor.isConnected || anchor.href !== target.href) return
        approvedLink.current = anchor
        try { anchor.click() } finally { approvedLink.current = null }
      })
    }}>
      <a href={'#' + contentId} onClick={(event) => { event.preventDefault(); document.getElementById(contentId)?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-white focus:p-3">Skip to content</a>
      {!hideSidebar ? <WorkspaceSidebar home={home} managedCount={managedCount} collapsed={home && sidebarHidden} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)}
        drawerRef={drawerRef} closeButtonRef={closeButtonRef} /> : null}
      <div className="flex min-w-0 flex-1 flex-col">
        {!hideTopbar ? (
          <WorkspaceTopbar
            collapsed={sidebarHidden}
            onToggleSidebar={() => setSidebarHidden((hidden) => !hidden)}
            hideClassShortcuts={hideClassShortcuts}
            mode={home ? 'home' : mode}
            label={label}
            mobileNavOpen={mobileOpen}
            onToggleMobileNav={() => setMobileOpen((open) => !open)}
            mobileMenuButtonRef={mobileMenuButtonRef}
            onBeforeNavigate={onBeforeNavigate}
          />
        ) : null}
        <main id={contentId} aria-label={mainLabel} tabIndex={mainTabIndex} className="workspace-content min-w-0 flex-1">{children}</main>
      </div>
    </div>
  )
}

export default WorkspaceShell
