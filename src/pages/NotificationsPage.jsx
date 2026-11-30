import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  Bell,
  BookOpen,
  CheckCheck,
  ChevronRight,
  Radio,
  UsersRound,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import {
  getNotifications,
  getNotificationLoadState,
  hydrateAccountNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotificationChanges,
} from '../lib/localNotifications'
import { subscribeToSettingsChanges } from '../lib/localSettings'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'

const iconMap = {
  students: UsersRound,
  resource: BookOpen,
  class: Bell,
  live: Radio,
  announcement: Bell,
}

function NotificationsPage() {
  const navigate = useNavigate()
  const [filter, setFilter] = useState('all')
  const [items, setItems] = useState(() => getNotifications('account'))
  const [loadState, setLoadState] = useState(() => getNotificationLoadState())
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const refresh = () => {
      setItems(getNotifications('account'))
      setLoadState(getNotificationLoadState())
    }
    const unsubscribeNotifications = subscribeToNotificationChanges(refresh)
    const unsubscribeSettings = subscribeToSettingsChanges((event) => {
      if (!event.detail?.role || event.detail.role === 'account') refresh()
    })

    refresh()
    void hydrateAccountNotifications()

    return () => {
      unsubscribeNotifications()
      unsubscribeSettings()
    }
  }, [])

  const unreadCount = items.filter((item) => item.unread).length
  const visible = useMemo(
    () => (filter === 'unread' ? items.filter((item) => item.unread) : items),
    [filter, items],
  )

  async function openNotification(item) {
    if (busy) return
    if (item.unread) {
      setBusy(true)
      setActionError('')
      const revision = getAuthRevision()
      const result = await markNotificationRead('account', item.id)
      if (revision !== getAuthRevision()) return
      setBusy(false)
      if (result?.ok === false) {
        // Keep the error on screen rather than navigating away and
        // giving the impression that the read receipt was persisted.
        setActionError(result.error || 'Could not mark the notification as read.')
        return
      }
    }
    navigate(item.target)
  }

  async function markAll() {
    if (busy || !unreadCount) return
    setBusy(true)
    setActionError('')
    const revision = getAuthRevision()
    const result = await markAllNotificationsRead('account')
    if (revision !== getAuthRevision()) return
    if (result?.ok === false) setActionError(result.error || 'Could not save notification status.')
    setBusy(false)
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-muted">Account</p>
            <h1 className="mt-1 ui-page-title text-ink">Notifications</h1>
            <p className="mt-1 ui-body text-muted">
              Updates from your classes, live sessions, and shared materials.
            </p>
          </div>

          <button
            type="button"
            onClick={markAll}
            disabled={!unreadCount || busy}
            className="ui-control ui-control-md ui-button focus-ring bg-white text-brand hover:bg-subtle disabled:cursor-not-allowed disabled:text-muted"
          >
            <CheckCheck size={15} strokeWidth={1.9} aria-hidden="true" />
            Mark all read
          </button>
        </div>

        {loadState.status === 'loading' ? (
          <p role="status" className="mt-4 text-[12px] text-muted">Checking actual classroom updates…</p>
        ) : null}
        {loadState.error || actionError ? (
          <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-danger/20 bg-danger-soft p-3 text-[12px] text-danger">
            <span>{actionError || loadState.error}</span>
            <button type="button" onClick={() => { setActionError(''); void hydrateAccountNotifications() }}
              className="focus-ring font-semibold underline">Retry notifications</button>
          </div>
        ) : null}
        <section className="mt-5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="flex min-h-[58px] flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="ui-panel-title text-ink">Updates</h2>
              <p className="mt-0.5 ui-meta text-muted">
                {unreadCount ? unreadCount + ' unread' : 'You’re up to date'}
              </p>
            </div>

            <div className="inline-flex w-fit rounded-[10px] bg-subtle p-1" role="group" aria-label="Notification filter">
              {[
                ['all', 'All', items.length],
                ['unread', 'Unread', unreadCount],
              ].map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  aria-pressed={filter === id}
                  className={
                    'focus-ring rounded-[8px] px-3 py-2 ui-label transition-colors ' +
                    (filter === id ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink')
                  }
                >
                  {label}
                  <span className="ml-1.5 font-medium text-muted">{count}</span>
                </button>
              ))}
            </div>
          </div>

          {visible.length ? (
            <div className="divide-y divide-line">
              {visible.map((item) => {
                const Icon = iconMap[item.kind] || Bell
                const live = item.kind === 'live'

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => { void openNotification(item) }}
                    disabled={busy}
                    className={
                      'app-row-interactive focus-ring group grid w-full gap-3 px-4 py-4 text-left transition-colors sm:grid-cols-[auto_minmax(0,1fr)_110px_20px] sm:items-center ' +
                      (item.unread
                        ? live
                          ? 'bg-success-soft/25 hover:bg-success-soft/45'
                          : 'bg-brand-soft/20 hover:bg-brand-soft/35'
                        : 'bg-surface hover:bg-subtle/70')
                    }
                  >
                    <span className={
                      'grid h-10 w-10 shrink-0 place-items-center rounded-[10px] ' +
                      (live
                        ? 'bg-success-soft text-success'
                        : item.unread
                          ? 'bg-brand-soft text-brand'
                          : 'bg-[#F2F4F7] text-muted')
                    }>
                      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                    </span>

                    <span className="min-w-0">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-[13.5px] font-semibold text-ink group-hover:text-brand">
                          {item.title}
                        </span>
                        {live ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 ui-meta font-semibold text-success-strong">
                            <span className="live-follow-dot h-1.5 w-1.5 rounded-full bg-success" />
                            Live
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block truncate ui-meta text-muted">{item.detail}</span>
                    </span>

                    <span className="ml-[52px] flex items-center gap-2 ui-meta text-muted sm:ml-0 sm:justify-end">
                      {item.unread ? <span className="h-2 w-2 rounded-full bg-brand" aria-label="Unread" /> : null}
                      {item.time}
                    </span>

                    <ChevronRight
                      size={16}
                      strokeWidth={1.8}
                      className="hidden text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand sm:block"
                      aria-hidden="true"
                    />
                  </button>
                )
              })}
            </div>
          ) : loadState.status === 'loading' && !items.length ? (
            <p role="status" className="px-5 py-11 text-center text-[12px] text-muted">Loading your classroom updates…</p>
          ) : loadState.status === 'error' && !items.length ? (
            <div role="status" className="px-5 py-11 text-center">
              <p className="text-[13px] font-semibold text-ink">Classroom updates are unavailable</p>
              <p className="mt-2 text-[12px] text-muted">Check your connection, then retry above. We cannot confirm whether you have new notifications.</p>
            </div>
          ) : (
            <div className="px-5 py-11 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-success-soft text-success">
                <CheckCheck size={22} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h2 className="mt-3 ui-panel-title text-ink">
                {filter === 'unread' ? 'You’re all caught up' : 'No notifications yet'}
              </h2>
              <p className="mx-auto mt-1.5 max-w-[420px] ui-body-sm text-muted">
                {filter === 'unread'
                  ? 'New updates that need your attention will appear here.'
                  : 'Class, live-session, and material updates will appear here.'}
              </p>
            </div>
          )}
        </section>
      </main>
    </WorkspaceShell>
  )
}

export default function AccountScopedNotifications() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <NotificationsPage key={revision}/>
}
