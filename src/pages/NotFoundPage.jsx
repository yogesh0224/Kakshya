import { ArrowLeft, FileText, Home, SearchX } from 'lucide-react'
import { Link } from 'react-router-dom'
import AuthShell from '../components/AuthShell'
import WorkspaceShell from '../components/WorkspaceShell'
import { getAuthSession } from '../lib/localAuth'

function NotFoundContent({ authenticated }) {
  return (
    <div className={authenticated ? 'rounded-panel border border-line bg-surface p-6 text-center shadow-panel sm:p-8' : 'text-center'}>
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-soft text-brand">
        <SearchX size={22} strokeWidth={1.8} aria-hidden="true" />
      </span>
      {authenticated ? (
        <>
          <h1 className="mt-3 ui-section-title text-ink">Page not found</h1>
          <p className="mx-auto mt-1.5 max-w-[460px] ui-body-sm text-muted">
            This link may be outdated, incomplete, or from an unconfirmed classroom. You can return to your verified workspace, open your classes, or browse shared materials.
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
          to={authenticated ? '/classes' : '/auth/login'}
          className="ui-control ui-control-md ui-button focus-ring bg-white text-brand hover:bg-subtle"
        >
          <ArrowLeft size={15} strokeWidth={1.8} aria-hidden="true" />
          {authenticated ? 'Open classes' : 'Sign in'}
        </Link>
        {authenticated ? (
          <Link
            to="/materials"
            className="ui-control ui-control-md ui-button focus-ring bg-white text-brand hover:bg-subtle"
          >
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

  if (!session?.userId) {
    return (
      <AuthShell
        title="Page not found"
        subtitle="This link may be outdated or no longer available."
        backTo="/"
        backLabel="Home"
      >
        <NotFoundContent authenticated={false} />
      </AuthShell>
    )
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <NotFoundContent authenticated />
      </main>
    </WorkspaceShell>
  )
}

export default NotFoundPage
