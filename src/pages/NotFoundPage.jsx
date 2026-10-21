import { ArrowLeft, FileText, Home, SearchX } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import AuthShell from '../components/AuthShell'
import WorkspaceShell from '../components/WorkspaceShell'
import { getAuthSession } from '../lib/localAuth'
import { describeMissingRoute } from '../lib/missingRouteRecovery'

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

      <div className={authenticated ? 'mt-5 flex flex-wrap justify-center gap-2' : 'mt-4 flex flex-col gap-2'}>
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
        {authenticated ? (
          <Link to="/materials" className="ui-control ui-control-md ui-button focus-ring bg-white text-brand hover:bg-subtle">
            <FileText size={15} strokeWidth={1.8} aria-hidden="true" />
            Shared materials
          </Link>
        ) : null}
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
