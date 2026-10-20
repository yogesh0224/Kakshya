import WorkspaceShell from './WorkspaceShell'
import RouteStatusPanel from './RouteStatusPanel'

const messages = {
  loading: ['Checking your class', 'Loading your latest joined classes…'],
  missing: ['Class not found', 'This class link is missing, incorrect, or no longer exists.'],
  denied: ['You cannot access this class', 'You may not be enrolled, or your membership may have changed.'],
  archived: ['This class is archived', 'Your teacher has archived this class. Return to your classes to continue learning.'],
  paused: ['This class is currently paused', 'Class access is temporarily unavailable. Check your other classes or try again later.'],
  unavailable: ['Could not load this class', 'Kakshya could not contact the classroom service. Try again when your connection is ready.'],
}

export default function StudentClassAccessMessage({ state, error = '', onRetry = () => {}, canRetry = true }) {
  const [title, description] = messages[state] || messages.unavailable
  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <RouteStatusPanel
          state={state} title={title}
          description={state === 'unavailable' && error ? error : description}
          onRetry={canRetry && ['unavailable', 'missing', 'denied', 'paused'].includes(state)
            ? onRetry : undefined}
          retryLabel="Retry class access"
          backTo="/student/classes" backLabel="Back to your classes"
        />
      </main>
    </WorkspaceShell>
  )
}
