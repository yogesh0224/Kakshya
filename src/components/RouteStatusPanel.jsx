import { ArrowLeft, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import CenteredPageLoader from './CenteredPageLoader'

// Shared route-level recovery panel: loading, empty, filtered-empty, offline,
// forbidden and unavailable are distinct. Never label a failed check "empty".
const titles = {
  loading: 'Checking access…',
  empty: 'Nothing here yet',
  'filtered-empty': 'Nothing matches these filters',
  offline: 'Connection unavailable',
  denied: 'Access denied',
  forbidden: 'Access denied',
  missing: 'Link not found',
  archived: 'Class archived',
  paused: 'Class paused',
  unavailable: 'Could not verify access',
}

export default function RouteStatusPanel({
  state, title, description, onRetry, retryLabel = 'Retry',
  backTo = '/app', backLabel = 'Back to workspace',
  showWorkspace = true,
}) {
  const loading = state === 'loading'
  const nonError = loading || state === 'empty' || state === 'filtered-empty'
  const allowRetry = !loading && typeof onRetry === 'function' &&
    !['empty', 'filtered-empty', 'archived'].includes(state)
  return (
    <section role={nonError ? 'status' : 'alert'} aria-busy={loading}
      aria-live={nonError ? 'polite' : 'assertive'}
      className={loading
        ? 'flex min-h-[360px] items-center justify-center px-3 py-6'
        : 'rounded-panel border border-line bg-surface p-6 text-center shadow-panel sm:p-8'}>
      {loading ? (
        <CenteredPageLoader
          title={title || titles.loading}
          description={description || 'Please wait while we check your access.'}
          announce={false}
        />
      ) : (
        <>
          <h1 className="ui-section-title text-ink">{title || titles[state] || titles.unavailable}</h1>
          <p className="mx-auto mt-2 max-w-[460px] ui-body-sm text-muted">
            {description || (state === 'offline'
              ? 'Reconnect and retry. Previously loaded data is not a confirmed permission.'
              : 'This content is not currently available.')}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {allowRetry ? (
              <button type="button" onClick={onRetry}
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
                <RefreshCw size={15} aria-hidden="true" /> {retryLabel}
              </button>
            ) : null}
            <Link to={backTo} className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand hover:bg-subtle">
              <ArrowLeft size={15} aria-hidden="true" /> {backLabel}
            </Link>
            {showWorkspace && backTo !== '/app' ? (
              <Link to="/app" className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand hover:bg-subtle">
                Workspace
              </Link>
            ) : null}
          </div>
        </>
      )}
    </section>
  )
}
