import { useEffect, useMemo, useState } from 'react'
import {
  Bell,
  BookOpen,
  CheckCheck,
  FileText,
  Radio,
  UsersRound,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import AppShell from '../components/AppShell'
import WorkspaceShell from '../components/WorkspaceShell'
import StudentShell from '../components/StudentShell'
import { studentExperience } from '../data/studentExperience'
import { teacherHome } from '../data/teacherHome'
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotificationChanges,
} from '../lib/localNotifications'
import { subscribeToSettingsChanges } from '../lib/localSettings'

const iconMap = {
  students: UsersRound,
  assignment: FileText,
  resource: BookOpen,
  class: Bell,
  live: Radio,
  announcement: Bell,
}

function NotificationsPage({ role = 'account' }) {
  const navigate = useNavigate()
  const [filter, setFilter] = useState('all')
  const [items, setItems] = useState(() => getNotifications(role))

  useEffect(() => {
    setItems(getNotifications(role))
    const refresh = () => setItems(getNotifications(role))
    const unsubscribeNotifications = subscribeToNotificationChanges(refresh)
    const unsubscribeSettings = subscribeToSettingsChanges((event) => {
      if (!event.detail?.role || event.detail.role === role) refresh()
    })

    return () => {
      unsubscribeNotifications()
      unsubscribeSettings()
    }
  }, [role])

  const visible = useMemo(
    () => (filter === 'unread' ? items.filter((item) => item.unread) : items),
    [filter, items],
  )

  const unreadCount = items.filter((item) => item.unread).length

  function openNotification(item) {
    if (item.unread) markNotificationRead(role, item.id)
    navigate(item.target)
  }

  function markAll() {
    markAllNotificationsRead(role)
  }

  const content = (
    <div className="app-page-enter mx-auto max-w-[900px] px-4 pb-8 pt-5 sm:px-5 lg:px-7 lg:pt-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10.5px] font-medium text-muted">Updates that need attention</p>
          <h1 className="mt-0.5 text-[26px] font-semibold tracking-[-0.035em] text-ink sm:text-[30px]">Notifications</h1>
          <p className="mt-1 text-[11px] text-muted">Open an update and Kakshya takes you to the relevant class, task or resource.</p>
        </div>

        <button
          type="button"
          onClick={markAll}
          disabled={!unreadCount}
          className="focus-ring inline-flex h-9 items-center justify-center gap-2 rounded-control border border-line bg-surface px-3 text-[10.5px] font-semibold text-brand shadow-panel hover:bg-subtle disabled:cursor-not-allowed disabled:text-muted disabled:shadow-none"
        >
          <CheckCheck size={14} strokeWidth={1.9} aria-hidden="true" />
          Mark all read
        </button>
      </div>

      <div className="mt-4 flex items-center gap-2" role="group" aria-label="Notification filter">
        {[
          ['all', 'All'],
          ['unread', 'Unread'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            aria-pressed={filter === id}
            className={
              'focus-ring h-8 rounded-full border px-3 text-[10.5px] font-semibold ' +
              (filter === id
                ? 'border-brand bg-brand-soft text-brand'
                : 'border-line bg-surface text-muted hover:bg-subtle')
            }
          >
            {label}{id === 'unread' && unreadCount ? ' (' + unreadCount + ')' : ''}
          </button>
        ))}
      </div>

      <section className="mt-3 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
        {visible.length ? (
          <div className="divide-y divide-line">
            {visible.map((item) => {
              const Icon = iconMap[item.kind] || Bell
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openNotification(item)}
                  className={
                    'focus-ring flex w-full items-start gap-3 px-4 py-3.5 text-left hover:bg-subtle ' +
                    (item.unread ? 'bg-brand-soft/20' : 'bg-surface')
                  }
                >
                  <span className={
                    'grid h-9 w-9 shrink-0 place-items-center rounded-control ' +
                    (item.unread ? 'bg-brand-soft text-brand' : 'bg-[#F2F4F7] text-muted')
                  }>
                    <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="flex items-start gap-2">
                      <span className="min-w-0 flex-1 text-[10.8px] font-semibold leading-4 text-ink">{item.title}</span>
                      {item.unread ? <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" aria-label="Unread" /> : null}
                    </span>
                    <span className="mt-1 block text-[10.5px] leading-[14px] text-muted">{item.detail}</span>
                    <span className="mt-1.5 block text-[10.5px] text-muted">{item.time}</span>
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="px-5 py-10 text-center">
            <CheckCheck size={22} strokeWidth={1.7} className="mx-auto text-success" aria-hidden="true" />
            <p className="mt-2 text-[10.5px] font-semibold text-ink">{filter === 'unread' ? 'You’re all caught up' : 'No notifications yet'}</p>
            <p className="mt-1 text-[10.5px] text-muted">{filter === 'unread' ? 'New unread updates will appear here.' : 'Class, resource and assignment updates will appear here.'}</p>
          </div>
        )}
      </section>
    </div>
  )

  if (role === 'account') {
    return <WorkspaceShell>{content}</WorkspaceShell>
  }

  if (role === 'student') {
    return (
      <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
        {content}
      </StudentShell>
    )
  }

  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      {content}
    </AppShell>
  )
}

export default NotificationsPage
