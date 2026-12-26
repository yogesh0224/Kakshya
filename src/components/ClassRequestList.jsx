import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchMyClassJoinRequests } from '../lib/classroomsApi'
import { getAuthSession } from '../lib/localAuth'
import { getServerClasses } from '../lib/localClasses'
import { retryClassroomDirectory } from '../lib/useClassroomDirectory'

const REQUEST_REFRESH_INTERVAL_MS = 15000

function requestPresentation(status) {
  switch (status) {
    case 'pending':
      return {
        label: 'Pending teacher approval',
        description: 'You have requested access. You cannot open this class until approved.',
        action: 'Open invitation',
      }
    case 'declined':
      return {
        label: 'Request declined',
        description: 'You may request again from the invitation page.',
        action: 'Request again',
      }
    case 'approved':
      return {
        label: 'Approved',
        description: 'Refresh your joined classes to confirm access.',
        action: 'Refresh joined classes',
      }
    case 'paused':
      return {
        label: 'Membership paused',
        description: 'Your teacher must restore access before you can join.',
        action: 'View request',
      }
    default:
      return {
        label: 'Status unavailable',
        description: 'Refresh to check your request status.',
        action: 'View request',
      }
  }
}

// Requests are never joined-class records. Their status comes solely from the
// authenticated Django endpoint, not localStorage, class-code lookup or demo
// fixtures. Mount/unmount and account switches cannot reuse another person's
// in-flight response.
export default function ClassRequestList({ directory, showEmpty = false, compact = false }) {
  const session = getAuthSession()
  const userId = session?.userId || ''
  const isDjango = session?.authSource === 'django' && Boolean(userId)
  const [state, setState] = useState({
    userId: '', status: 'idle', requests: [], error: '',
  })
  const requestVersion = useRef(0)
  const lastRefreshAt = useRef(0)

  const refresh = useCallback(async (force = false) => {
    if (!isDjango) return
    const now = Date.now()
    if (!force && now - lastRefreshAt.current < REQUEST_REFRESH_INTERVAL_MS) return
    lastRefreshAt.current = now
    const version = ++requestVersion.current
    setState({ userId, status: 'loading', requests: [], error: '' })
    const result = await fetchMyClassJoinRequests()
    if (version !== requestVersion.current || getAuthSession()?.userId !== userId) return
    setState({
      userId,
      status: result.ok ? 'ready' : 'error',
      requests: result.ok ? result.requests : [],
      error: result.error || '',
    })
  }, [isDjango, userId])

  useEffect(() => {
    if (!isDjango) return undefined
    lastRefreshAt.current = 0
    void refresh(true)
    const onFocus = () => { if (!document.hidden) void refresh() }
    const onVisibility = () => { if (!document.hidden) void refresh() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      requestVersion.current += 1
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [isDjango, refresh])

  if (!isDjango) return null
  const verified = state.userId === userId
  const status = verified ? state.status : 'loading'
  const joinedIds = new Set(
    directory?.status === 'ready' && directory?.userId === userId
      ? getServerClasses().filter((room) => room.membershipRole === 'student')
          .map((room) => room.id)
      : [],
  )
  const requests = (verified ? state.requests : []).filter(
    (item) => !(item.status === 'approved' && joinedIds.has(item.class_id)),
  )
  if (status === 'ready' && !requests.length && !showEmpty) return null

  return (
    <section aria-label="Class requests"
      className="mt-5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h2 className="ui-panel-title text-ink">Class requests</h2>
          {!compact && <p className="mt-0.5 ui-meta text-muted">
            Requests awaiting teacher approval are separate from joined classes.
          </p>}
        </div>
        <button type="button" onClick={() => { void refresh(true) }}
          disabled={status === 'loading'}
          className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand disabled:opacity-50">
          Refresh requests
        </button>
      </div>
      {status === 'loading' ? (
        <p role="status" className="px-4 py-5 ui-body-sm text-muted">
          {compact ? 'Loading requests…' : 'Checking your class requests…'}
        </p>
      ) : status === 'error' ? (
        <p role="alert" className="px-4 py-5 ui-body-sm text-danger">
          {state.error || 'Could not verify your class requests. Try refreshing.'}
        </p>
      ) : requests.length ? (
        <div className="divide-y divide-line">
          {requests.map((item) => {
            const presentation = requestPresentation(item.status)
            const archived = item.class_status === 'archived'
            return (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
                <div className="min-w-0 flex-1">
                  <p className="break-words ui-body font-semibold text-ink">{item.class_name}</p>
                  {item.class_subject ? (
                    <p className="mt-0.5 ui-meta text-muted">{item.class_subject}</p>
                  ) : null}
                  <p className="mt-1 ui-label font-semibold text-ink">
                    {archived ? 'Class archived' : presentation.label}
                  </p>
                  {!compact && <p className="mt-0.5 ui-body-sm text-muted">
                    {archived ? 'This class is no longer accepting requests.' : presentation.description}
                  </p>}
                </div>
                {!archived && item.status === 'approved' ? (
                  <button type="button" onClick={() => { void retryClassroomDirectory() }}
                    className="ui-control ui-control-md ui-button focus-ring border-brand bg-white text-brand">
                    {presentation.action}
                  </button>
                ) : !archived && item.class_code ? (
                  <Link to={'/join/' + encodeURIComponent(item.class_code)}
                    className="ui-control ui-control-md ui-button focus-ring border-brand bg-white text-brand">
                    {presentation.action}
                  </Link>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="px-4 py-5 ui-body-sm text-muted">
          No class requests to show. You can join a class with its invitation code.
        </p>
      )}
    </section>
  )
}
