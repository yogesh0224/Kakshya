import { ArrowLeft, Home, SearchX } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import AuthShell from '../components/AuthShell'
import WorkspaceShell from '../components/WorkspaceShell'
import { getAuthSession } from '../lib/localAuth'

function NotFoundContent({ authenticated, classLink = false, studentLink = false }) {
  return (
    <div className={authenticated ? 'rounded-panel border border-line bg-surface p-6 text-center shadow-panel sm:p-8' : 'text-center'}>
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-soft text-brand">
        <SearchX size={22} strokeWidth={1.8} aria-hidden="true" />
      </span>
      {authenticated ? (
        <>
          <h1 className="mt-3 ui-section-title text-ink">Page not found</h1>
          <p className="mx-auto mt-1.5 max-w-[420px] ui-body-sm text-muted">
            {classLink ? 'This class or saved lesson link is unavailable. It may be outdated, removed or belong to another account. Your class list can show what you can currently access.' : 'This link may be outdated, incomplete, or no longer available.'}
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
          to={authenticated && studentLink ? '/student/classes' : authenticated ? '/classes' : '/auth/login'}
          className="ui-control ui-control-md ui-button focus-ring bg-white text-brand hover:bg-subtle"
        >
          <ArrowLeft size={15} strokeWidth={1.8} aria-hidden="true" />
          {authenticated ? 'Open classes' : 'Sign in'}
        </Link>
      </div>
    </div>
  )
}

function NotFoundPage() {
  const session = getAuthSession()
  const location = useLocation()
  const classLink = /^\/(?:student\/)?classes\//.test(location.pathname) || /^\/join\//.test(location.pathname)

  if (!session?.userId) {
    return (
      <AuthShell
        title="Page not found"
        subtitle="This link may be outdated or no longer available."
        backTo="/"
        backLabel="Home"
      >
        <NotFoundContent authenticated={false} classLink={classLink} studentLink={location.pathname.startsWith('/student/')} />
      </AuthShell>
    )
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <NotFoundContent authenticated classLink={classLink} studentLink={location.pathname.startsWith('/student/')} />
      </main>
    </WorkspaceShell>
  )
}

export default NotFoundPage
