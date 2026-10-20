import { ArrowLeft, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from './WorkspaceShell'

export default function StudentClassAccessMessage({ state, error = '', onRetry = () => {}, canRetry = true }) {
  const messages = {
    loading: ['Checking your class', 'Loading your latest joined classes…'],
    missing: ['Class not found', 'This class link is missing, incorrect, or no longer exists.'],
    denied: ['You cannot access this class', 'You may not be enrolled, or your membership may have changed.'],
    archived: ['This class is archived', 'Your teacher has archived this class. Return to your classes to continue learning.'],
    paused: ['This class is currently paused', 'Class access is temporarily unavailable. Check your other classes or try again later.'],
    unavailable: ['Could not load this class', error || 'Kakshya could not contact the classroom service. Try again when your connection is ready.'],
  }
  const [title, description] = messages[state] || messages.unavailable
  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <section
          role={state === 'loading' ? 'status' : 'alert'}
          aria-busy={state === 'loading'}
          className="rounded-panel border border-line bg-surface p-6 text-center shadow-panel sm:p-8"
        >
          <h1 className="ui-section-title text-ink">{title}</h1>
          <p className="mx-auto mt-2 max-w-[460px] ui-body-sm text-muted">{description}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {canRetry && ['unavailable', 'missing', 'denied', 'paused'].includes(state) ? (
              <button type="button" onClick={onRetry}
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
                <RefreshCw size={15} aria-hidden="true" /> Retry class access
              </button>
            ) : null}
            <Link to="/student/classes"
              className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand hover:bg-subtle">
              <ArrowLeft size={15} aria-hidden="true" /> Back to your classes
            </Link>
            <Link to="/app"
              className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand hover:bg-subtle">
              Workspace
            </Link>
          </div>
        </section>
      </main>
    </WorkspaceShell>
  )
}
