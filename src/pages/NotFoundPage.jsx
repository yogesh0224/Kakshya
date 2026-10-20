import { ArrowLeft, Home, SearchX } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import AuthShell from '../components/AuthShell'
import WorkspaceShell from '../components/WorkspaceShell'
import { getAuthSession } from '../lib/localAuth'

export function describeMissingRoute(pathname, authenticated) {
  if (!authenticated) return {
    title: 'Page not found',
    description: 'This link is incomplete or no longer exists. Sign in to see your own classes.',
    backTo: '/auth/login', backLabel: 'Sign in',
  }
  const isStudentClass = pathname.startsWith('/student/classes/')
  const isTeacherClass = pathname.startsWith('/classes/')
  if (isStudentClass) return {
    title: 'Class link not found',
    description: 'This class link may be outdated or invalid. If you are not enrolled, ask the teacher for a current invitation. A missing page does not grant class access.',
    backTo: '/student/classes', backLabel: 'Your joined classes',
  }
  if (isTeacherClass) return {
    title: 'Teaching class link not found',
    description: 'This teaching class address may be outdated or incomplete. Open your teaching class list to find the current lesson.',
    backTo: '/classes?view=teaching', backLabel: 'Teaching classes',
  }
  return {
    title: 'Page not found',
    description: 'This link may be outdated, incomplete, or no longer available.',
    backTo: '/classes', backLabel: 'Open classes',
  }
}

function NotFoundContent({ authenticated, pathname = '' }) {
  const recovery = describeMissingRoute(pathname, authenticated)
  return (
    <div className={authenticated ? 'rounded-panel border border-line bg-surface p-6 text-center shadow-panel sm:p-8' : 'text-center'}>
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-soft text-brand">
        <SearchX size={22} strokeWidth={1.8} aria-hidden="true" />
      </span>
      {authenticated ? (
        <>
          <h1 className="mt-3 ui-section-title text-ink">{recovery.title}</h1>
          <p role="alert" className="mx-auto mt-1.5 max-w-[420px] ui-body-sm text-muted">
            {recovery.description}
          </p>
        </>
      ) : null}

      <div className={authenticated ? 'mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center' : 'mt-4 flex flex-col gap-2'}>
        <Link
          to={authenticated ? '/app' : '/'}
          className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
        >
          <Home size={15} strokeWidth={1.8} aria-hidden="true" />
          {authenticated ? 'Go to workspace' : 'Go home'}
        </Link>
        <Link
          to={recovery.backTo}
          className="ui-control ui-control-md ui-button focus-ring bg-white text-brand hover:bg-subtle"
        >
          <ArrowLeft size={15} strokeWidth={1.8} aria-hidden="true" />
          {recovery.backLabel}
        </Link>
      </div>
    </div>
  )
}

function NotFoundPage() {
  const session = getAuthSession()
  const location = useLocation()

  if (!session?.userId) {
    return (
      <AuthShell
        title="Page not found"
        subtitle="This link may be outdated or no longer available."
        backTo="/"
        backLabel="Home"
      >
        <NotFoundContent authenticated={false} pathname={location.pathname} />
      </AuthShell>
    )
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <NotFoundContent authenticated pathname={location.pathname} />
      </main>
    </WorkspaceShell>
  )
}

export default NotFoundPage
