import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  Copy,
  FileText,
  History,
  UsersRound,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import {
  getLatestClassAnnouncement,
  saveClassAnnouncement,
  subscribeToAnnouncementChanges,
} from '../lib/localAnnouncements'

function ResourceIcon({ type }) {
  const label = type === 'slides' ? 'P' : type === 'image' ? 'IMG' : 'PDF'
  const tone =
    type === 'slides'
      ? 'bg-[#FFF0E6] text-[#E0561B]'
      : type === 'image'
        ? 'bg-success-soft text-success-strong'
        : 'bg-danger-soft text-danger'

  return (
    <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-[9px] text-[10px] font-semibold ' + tone}>
      {label}
    </span>
  )
}

function NextSession({ item }) {
  const next = item.nextClass

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-success-soft text-success">
            <CalendarDays size={17} strokeWidth={1.9} />
          </span>
          <div>
            <h2 className="text-[14px] font-semibold text-ink">Next session</h2>
            <p className="mt-0.5 text-[10.8px] text-muted">
              {next ? next.label + ' · ' + next.time : 'No session scheduled'}
            </p>
          </div>
        </div>

        <Link
          to={'/classes/' + item.id + '/resources'}
          className="focus-ring inline-flex h-9 items-center gap-2 rounded-control border border-line bg-white px-3.5 text-[10.8px] font-semibold text-brand hover:bg-brand-soft"
        >
          Prepare resources
          <ArrowRight size={14} strokeWidth={2} />
        </Link>
      </div>

      {next ? (
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-row bg-[#F8FAFD] px-3.5 py-3">
            <p className="text-[10.5px] font-medium text-muted">Continue from</p>
            <p className="mt-1 truncate text-[11.5px] font-semibold text-[#34415B]">
              {next.lastTaught || 'New session'}
              {next.lastPosition ? ' · ' + next.lastPosition : ''}
            </p>
          </div>
          <div className="rounded-row bg-[#F8FAFD] px-3.5 py-3">
            <p className="text-[10.5px] font-medium text-muted">Prepared material</p>
            <p className="mt-1 text-[11.5px] font-semibold text-[#34415B]">
              {(item.resources || []).length} {(item.resources || []).length === 1 ? 'resource' : 'resources'} in class
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-4 text-[11px] text-muted">
          You can still start the class whenever you are ready.
        </p>
      )}
    </section>
  )
}

function AnnouncementCard({ announcement, onPost }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')

  function submit(event) {
    event.preventDefault()
    const clean = text.trim()
    if (!clean) return
    onPost(clean)
    setText('')
    setEditing(false)
  }

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Bell size={17} strokeWidth={1.8} className="text-brand" />
          <h2 className="text-[14px] font-semibold text-ink">Announcement</h2>
        </div>
        <button
          type="button"
          onClick={() => setEditing((value) => !value)}
          className="focus-ring rounded-[7px] px-2 py-1 text-[10.8px] font-semibold text-brand hover:bg-brand-soft"
        >
          {editing ? 'Cancel' : announcement ? 'Update' : 'Post'}
        </button>
      </div>

      {editing ? (
        <form onSubmit={submit} className="mt-3">
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={3}
            maxLength={280}
            autoFocus
            placeholder="Share a short update with this class…"
            className="focus-ring w-full resize-none rounded-control border border-line bg-white px-3 py-2.5 text-[11px] leading-[17px] text-ink placeholder:text-muted"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-[10.5px] text-muted">{text.length}/280</span>
            <button
              type="submit"
              disabled={!text.trim()}
              className="focus-ring h-8 rounded-control bg-brand px-3 text-[10.5px] font-semibold text-white hover:bg-brand-strong disabled:opacity-40"
            >
              Post
            </button>
          </div>
        </form>
      ) : announcement ? (
        <div className="mt-3 rounded-row bg-[#F8FAFD] px-3.5 py-3">
          <p className="text-[11.5px] leading-[18px] text-[#33415D]">{announcement.text}</p>
          <p className="mt-1.5 text-[10.5px] text-muted">{announcement.posted}</p>
        </div>
      ) : (
        <p className="mt-3 text-[11px] text-muted">No announcement posted.</p>
      )}
    </section>
  )
}

function ResourcesCard({ item }) {
  const resources = item.resources || []

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-semibold text-ink">Recent resources</h2>
          <p className="mt-0.5 text-[10.8px] text-muted">{resources.length} in this class</p>
        </div>
        <Link
          to={'/classes/' + item.id + '/resources'}
          className="focus-ring rounded-[7px] px-2 py-1 text-[10.8px] font-semibold text-brand hover:bg-brand-soft"
        >
          View all
        </Link>
      </div>

      {resources.length ? (
        <div className="mt-2 divide-y divide-line">
          {resources.slice(0, 3).map((resource) => (
            <Link
              key={resource.id}
              to={'/classes/' + item.id + '/resources'}
              className="app-row-interactive focus-ring group flex min-h-[58px] items-center gap-3 rounded-[8px] px-1 py-2"
            >
              <ResourceIcon type={resource.type} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11.5px] font-semibold text-ink group-hover:text-brand">
                  {resource.name}
                </span>
                <span className="mt-0.5 block truncate text-[10.5px] text-muted">{resource.meta}</span>
              </span>
              <ArrowRight size={14} strokeWidth={1.8} className="text-muted group-hover:text-brand" />
            </Link>
          ))}
        </div>
      ) : (
        <div className="mt-3 rounded-row border border-dashed border-line px-3 py-5 text-center">
          <p className="text-[11px] font-medium text-ink">No resources yet</p>
          <Link to={'/classes/' + item.id + '/resources'} className="mt-1 inline-block text-[10.8px] font-semibold text-brand">
            Add material
          </Link>
        </div>
      )}
    </section>
  )
}

function ClassAccessCard({ item }) {
  const [copied, setCopied] = useState(false)
  const joinPath = '/join/' + String(item.classCode || '').toLowerCase()
  const joinLink = typeof window === 'undefined' ? joinPath : window.location.origin + joinPath

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(joinLink)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center gap-2.5">
        <UsersRound size={17} strokeWidth={1.8} className="text-[#1C3158]" />
        <h2 className="text-[14px] font-semibold text-ink">Class access</h2>
      </div>

      <div className="mt-3 flex items-end justify-between gap-3 rounded-row bg-brand-soft/45 p-3.5">
        <div>
          <p className="text-[10.5px] text-muted">Class code</p>
          <p className="mt-0.5 text-[19px] font-semibold tracking-[0.08em] text-ink">{item.classCode}</p>
        </div>
        <button
          type="button"
          onClick={copyInvite}
          className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-control border border-brand/20 bg-white px-3 text-[10.5px] font-semibold text-brand hover:bg-brand-soft"
        >
          {copied ? <Check size={13} strokeWidth={2} /> : <Copy size={13} strokeWidth={1.8} />}
          {copied ? 'Copied' : 'Copy invite'}
        </button>
      </div>

      <Link
        to={'/classes/' + item.id + '/students'}
        className="focus-ring mt-3 flex items-center justify-between rounded-row px-1 py-1 text-[11px] font-medium text-[#42516A] hover:text-brand"
      >
        <span>{item.students} students enrolled</span>
        <ArrowRight size={14} strokeWidth={1.8} />
      </Link>
    </section>
  )
}

function RecentActivityCard({ items = [] }) {
  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center gap-2.5">
        <History size={17} strokeWidth={1.8} className="text-[#1C3158]" />
        <h2 className="text-[14px] font-semibold text-ink">Recent activity</h2>
      </div>

      {items.length ? (
        <div className="mt-3 space-y-3">
          {items.slice(0, 3).map((activity) => (
            <div key={activity.id} className="flex gap-3">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold text-ink">{activity.title}</p>
                {activity.detail ? (
                  <p className="mt-0.5 truncate text-[10.5px] text-muted">{activity.detail}</p>
                ) : null}
                <p className="mt-0.5 text-[10px] text-muted">{activity.date}</p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-[11px] text-muted">Activity will appear after you start using the class.</p>
      )}
    </section>
  )
}

function ClassOverviewPage() {
  const { classId } = useParams()
  const item = resolveClassWorkspace(classId)
  const [announcement, setAnnouncement] = useState(
    () => getLatestClassAnnouncement(item.id) || item.announcement,
  )

  useEffect(() => {
    function syncAnnouncement() {
      setAnnouncement(getLatestClassAnnouncement(item.id) || item.announcement)
    }
    return subscribeToAnnouncementChanges(syncAnnouncement)
  }, [item.id, item.announcement])

  function postAnnouncement(text) {
    const next = saveClassAnnouncement(item.id, text)
    if (next) setAnnouncement(next)
  }

  return (
    <WorkspaceShell>
      <ClassWorkspaceHeader item={item} />

      <div className="app-page-enter mx-auto max-w-[1360px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="app-stagger grid gap-3.5 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,.65fr)] xl:items-start">
          <div className="space-y-3.5">
            <NextSession item={item} />
            <AnnouncementCard announcement={announcement} onPost={postAnnouncement} />
            <ResourcesCard item={item} />
          </div>

          <div className="space-y-3.5">
            <ClassAccessCard item={item} />
            <RecentActivityCard items={item.recentActivity} />
          </div>
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default ClassOverviewPage
