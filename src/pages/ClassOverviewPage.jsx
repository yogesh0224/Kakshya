import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Bell,
  BookOpenText,
  CalendarDays,
  Clock3,
  Check,
  Copy,
  FileText,
  NotebookTabs,
  Play,
  Repeat2,
  UsersRound,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { getClassMemories, getMemoryTraceItems, getReadableMemoryTitle, subscribeToClassMemories } from '../lib/localSessions'
import { hydrateClassMemories } from '../lib/teachingApi'
import { buildLessonReuseRequest } from '../lib/lessonReuse'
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
    <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-[9px] text-[12px] font-semibold ' + tone}>
      {label}
    </span>
  )
}

function shortLessonDate(value) {
  const date = new Date(value || 0)
  return Number.isNaN(date.getTime())
    ? 'Past lesson'
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function TeachingHomeHero({ item, latest, loading }) {
  const memoryPath = '/classes/' + item.id + '/memories'
  return (
    <section className="relative overflow-hidden rounded-[22px] bg-[#14254D] p-6 text-white shadow-[0_16px_48px_rgba(15,35,76,0.18)] sm:p-8">
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-36 h-80 w-80 rounded-full border-[50px] border-white/[0.05]" />
      <div aria-hidden="true" className="pointer-events-none absolute bottom-[-150px] left-[38%] h-80 w-80 rounded-full bg-[#376AFF]/20 blur-[80px]" />
      <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-center">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#AFC8FF]">Your classroom workspace</p>
          <h2 className="mt-3 max-w-[560px] text-[28px] font-semibold leading-[1.2] tracking-[-0.035em] sm:text-[34px]">
            Every lesson stays within reach.
          </h2>
          <p className="mt-3 max-w-[540px] text-[14px] leading-6 text-[#CAD7F2]">
            Teach with your materials, preserve what you explained, and return to previous lessons whenever you need them.
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Link to={'/classes/' + item.id + '/start'}
              className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-white px-4 text-[13px] font-semibold text-[#17346F] shadow-[0_4px_12px_rgba(0,0,0,0.12)] transition-colors hover:bg-[#EDF3FF]">
              <Play size={16} fill="currentColor" aria-hidden="true" />
              Start teaching
            </Link>
            <Link to={memoryPath}
              className="focus-ring inline-flex min-h-[44px] items-center gap-2 rounded-[10px] border border-white/25 bg-white/10 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-white/20">
              <NotebookTabs size={16} aria-hidden="true" />
              Browse past lessons
            </Link>
          </div>
        </div>

        <div className="rounded-[16px] border border-white/15 bg-white/[0.10] p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#CAD7F2]">
            <span>LAST SAVED LESSON</span>
            <Clock3 size={15} aria-hidden="true" />
          </div>
          {latest ? (
            <>
              <h3 className="mt-3 line-clamp-2 break-words text-[17px] font-semibold leading-6 text-white">
                {getReadableMemoryTitle(latest, item.subject)}
              </h3>
              <p className="mt-2 text-[12px] text-[#B8C9E9]">
                {shortLessonDate(latest.endedAt)} · {getMemoryTraceItems(latest).length} teaching moments
              </p>
              <Link to={'/classes/' + item.id + '/memory/' + latest.id}
                className="focus-ring mt-4 inline-flex items-center gap-2 text-[13px] font-semibold text-white hover:underline">
                Review last lesson <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </>
          ) : (
            <>
              <p className="mt-3 text-[15px] font-semibold text-white">
                {loading ? 'Loading your history…' : 'Your first lesson is waiting'}
              </p>
              <p className="mt-2 text-[12px] leading-5 text-[#C6D5EE]">
                Completed lessons will appear here automatically and remain available after teaching.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

function RecentLessonsCard({ item, memories, loading, error, onRetry }) {
  const basePath = '/classes/' + item.id
  return (
    <section className="overflow-hidden rounded-[18px] border border-line bg-white shadow-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div>
          <div className="flex items-center gap-2.5">
            <NotebookTabs size={20} className="text-brand" aria-hidden="true" />
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Past lessons</h2>
          </div>
          <p className="mt-1 text-[12px] text-muted">Return to previous explanations and reuse teaching materials.</p>
        </div>
        <Link to={basePath + '/memories'}
          className="focus-ring inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:underline">
          View all lessons <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      {error ? (
        <div role="alert" className="flex items-center justify-between gap-2 border-b border-danger/20 bg-danger-soft px-5 py-3">
          <span className="text-[12px] text-danger">{error}</span>
          <button type="button" onClick={onRetry} className="focus-ring text-[12px] font-semibold text-danger hover:underline">Retry</button>
        </div>
      ) : null}
      {memories.length ? (
        <div className="divide-y divide-line">
          {memories.slice(0, 3).map((memory) => {
            const reuse = buildLessonReuseRequest(memory, item.id)
            return (
              <div key={memory.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-brand-soft text-brand">
                    <BookOpenText size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <Link to={basePath + '/memory/' + memory.id}
                      className="focus-ring block break-words text-[14px] font-semibold text-ink hover:text-brand">
                      {getReadableMemoryTitle(memory, item.subject)}
                    </Link>
                    <p className="mt-1 text-[12px] text-muted">
                      {shortLessonDate(memory.endedAt)} · {getMemoryTraceItems(memory).length} teaching moments
                    </p>
                  </div>
                </div>
                <div className="ml-[52px] flex shrink-0 flex-wrap gap-2 sm:ml-0">
                  {reuse ? (
                    <Link to={basePath + '/start'} state={{ lessonReuse: reuse }}
                      className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[12px] font-semibold text-[#475467] hover:bg-subtle">
                      <Repeat2 size={14} aria-hidden="true" /> Teach again
                    </Link>
                  ) : null}
                  <Link to={basePath + '/memory/' + memory.id}
                    className="focus-ring inline-flex items-center gap-1.5 rounded-lg bg-brand-soft px-3 py-2 text-[12px] font-semibold text-brand hover:bg-[#E5EFFF]">
                    Review <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="flex items-center gap-3 px-5 py-6 sm:px-6">
          <CalendarDays size={21} className="shrink-0 text-[#98A2B3]" aria-hidden="true" />
          <p className="text-[13px] leading-5 text-muted">
            {loading ? 'Finding your saved lessons…' : 'No saved lessons in this class yet. When you finish a lesson, its Class Memory will appear here.'}
          </p>
        </div>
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
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">Announcement</h2>
        </div>
        <button
          type="button"
          onClick={() => setEditing((value) => !value)}
          className="focus-ring rounded-[7px] px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft"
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
            className="focus-ring w-full resize-none rounded-control border border-line bg-white px-3 py-2.5 text-[12px] leading-[17px] text-ink placeholder:text-muted"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-[12px] text-muted">{text.length}/280</span>
            <button
              type="submit"
              disabled={!text.trim()}
              className="ui-control ui-control-sm ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong disabled:opacity-40"
            >
              Post
            </button>
          </div>
        </form>
      ) : announcement ? (
        <div className="mt-3 rounded-row bg-[#F8FAFD] px-3.5 py-3">
          <p className="text-[12.5px] leading-[18px] text-[#33415D]">{announcement.text}</p>
          <p className="mt-1.5 text-[12px] text-muted">{announcement.posted}</p>
        </div>
      ) : (
        <p className="mt-3 text-[12px] text-muted">No announcement posted.</p>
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
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">Recent resources</h2>
          <p className="mt-0.5 text-[12px] text-muted">{resources.length} in this class</p>
        </div>
        <Link
          to={'/classes/' + item.id + '/resources'}
          className="focus-ring rounded-[7px] px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft"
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
                <span className="block truncate text-[12.5px] font-semibold text-ink group-hover:text-brand">
                  {resource.name}
                </span>
                <span className="mt-0.5 block truncate text-[12px] text-muted">{resource.meta}</span>
              </span>
              <ArrowRight size={14} strokeWidth={1.8} className="text-muted group-hover:text-brand" />
            </Link>
          ))}
        </div>
      ) : (
        <div className="mt-3 rounded-row border border-dashed border-line px-3 py-5 text-center">
          <p className="text-[12px] font-medium text-ink">No resources yet</p>
          <Link to={'/classes/' + item.id + '/resources'} className="mt-1 inline-block text-[12px] font-semibold text-brand">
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
        <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">Class access</h2>
      </div>

      <div className="mt-3 flex items-end justify-between gap-3 rounded-row bg-brand-soft/45 p-3.5">
        <div>
          <p className="text-[12px] text-muted">Class code</p>
          <p className="mt-0.5 text-[19px] font-semibold tracking-[0.08em] text-ink">{item.classCode}</p>
        </div>
        <button
          type="button"
          onClick={copyInvite}
          className="ui-control ui-control-sm ui-button focus-ring border-brand/20 bg-white text-brand hover:bg-brand-soft"
        >
          {copied ? <Check size={13} strokeWidth={2} /> : <Copy size={13} strokeWidth={1.8} />}
          {copied ? 'Copied' : 'Copy invite'}
        </button>
      </div>

      <Link
        to={'/classes/' + item.id + '/students'}
        className="focus-ring mt-3 flex items-center justify-between rounded-row px-1 py-1 text-[12px] font-medium text-[#42516A] hover:text-brand"
      >
        <span>{item.students} students enrolled</span>
        <ArrowRight size={14} strokeWidth={1.8} />
      </Link>
    </section>
  )
}

function ClassOverviewPage() {
  const { classId } = useParams()
  const item = resolveClassWorkspace(classId)
  const [announcement, setAnnouncement] = useState(
    () => getLatestClassAnnouncement(item.id) || item.announcement,
  )
  const [, setMemoryRevision] = useState(0)
  const [memoryLoading, setMemoryLoading] = useState(Boolean(item.serverBacked))
  const [memoryError, setMemoryError] = useState('')

  useEffect(() => {
    function syncAnnouncement() {
      setAnnouncement(getLatestClassAnnouncement(item.id) || item.announcement)
    }
    return subscribeToAnnouncementChanges(syncAnnouncement)
  }, [item.id, item.announcement])

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassMemories(() => {
      if (active) setMemoryRevision((value) => value + 1)
    })
    if (item.serverBacked) {
      setMemoryLoading(true)
      hydrateClassMemories(item.id).then((result) => {
        if (!active) return
        setMemoryLoading(false)
        setMemoryError(result.ok ? '' : result.error || 'Unable to load past lessons.')
      })
    } else {
      setMemoryLoading(false)
    }
    return () => {
      active = false
      unsubscribe()
    }
  }, [item.id, item.serverBacked])

  async function retryMemories() {
    setMemoryLoading(true)
    const result = await hydrateClassMemories(item.id)
    setMemoryLoading(false)
    setMemoryError(result.ok ? '' : result.error || 'Unable to load past lessons.')
  }

  // Even an older memory with zero replayable moments remains discoverable.
  const memories = getClassMemories(item.id)

  function postAnnouncement(text) {
    const next = saveClassAnnouncement(item.id, text)
    if (next) setAnnouncement(next)
  }

  return (
    <WorkspaceShell>
      <ClassWorkspaceHeader item={item} />

      <div className="app-page-enter ui-container-wide ui-page">
        {item.operationalStatus && item.operationalStatus !== 'active' ? (
          <div className="mb-4 rounded-[12px] border border-attention/25 bg-attention-soft px-4 py-3">
            <p className="text-[12px] font-semibold text-attention-strong">
              This class is {item.operationalStatus}.
            </p>
            <p className="mt-1 text-[12px] leading-5 text-[#6B5B2A]">
              Kakshya has temporarily locked teaching changes for this class. Existing learning context remains available while an administrator reviews it.
            </p>
          </div>
        ) : null}

        <div className="space-y-5">
          <TeachingHomeHero item={item} latest={memories[0] || null} loading={memoryLoading} />

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(290px,.75fr)] xl:items-start">
            <RecentLessonsCard
              item={item}
              memories={memories}
              loading={memoryLoading}
              error={memoryError}
              onRetry={retryMemories}
            />
            <ResourcesCard item={item} />
            <ClassAccessCard item={item} />
            <AnnouncementCard announcement={announcement} onPost={postAnnouncement} />
          </div>
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default ClassOverviewPage
