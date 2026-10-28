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
  Presentation,
  Repeat2,
  UsersRound,
} from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { Skeleton } from '../components/SkeletonLoaders'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { getClassMemories, getMemoryTraceItems, getReadableMemoryTitle, subscribeToClassMemories } from '../lib/localSessions'
import { hydrateClassMemories } from '../lib/teachingApi'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { getClassResources, subscribeToClassResourceChanges } from '../lib/localClassResources'
import { buildLessonReuseRequest } from '../lib/lessonReuse'
import { firstLessonJourneyStatus } from '../lib/firstLessonJourney'
import { fetchLatestClassAnnouncement, postClassAnnouncement } from '../lib/classAnnouncementsApi'
import {
  getLatestClassAnnouncement,
  saveClassAnnouncement,
  subscribeToAnnouncementChanges,
} from '../lib/localAnnouncements'

function FirstLessonGuide({ item, status, justCreated = false }) {
  if (!status) return null
  const hasMaterial = status === 'prepare-lesson'
  const basePath = '/classes/' + item.id

  return (
    <section aria-labelledby="first-lesson-setup-title"
      className="rounded-[18px] border border-brand/20 bg-white p-5 shadow-panel sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
          <BookOpenText size={19} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-brand">Your first lesson</p>
          <h2 id="first-lesson-setup-title" className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-ink">
            {justCreated ? 'Class created. Here is what comes next.' : 'Get ready to teach your first lesson.'}
          </h2>
          <p className="mt-1 text-[13px] leading-5 text-muted">
            Add a PDF, slide deck, image or link if you have one. You can also start with a blank whiteboard.
          </p>
        </div>
      </div>
      <ol className="mt-4 grid gap-2 text-[12px] sm:grid-cols-3">
        <li className="rounded-[10px] bg-success-soft/60 px-3 py-3 text-success-strong">
          <span className="font-semibold">1. Class created</span>
          <span className="mt-1 block">Ready for materials and learners</span>
        </li>
        <li className={'rounded-[10px] px-3 py-3 ' + (hasMaterial
          ? 'bg-success-soft/60 text-success-strong'
          : 'border border-brand/20 bg-brand-soft/50 text-ink')}>
          <span className="font-semibold">2. {hasMaterial ? 'Material ready' : 'Add a material (optional)'}</span>
          <span className="mt-1 block">{hasMaterial ? 'At least one material is attached' : 'Upload a file or attach a web link'}</span>
        </li>
        <li className="rounded-[10px] border border-line bg-[#F8FAFC] px-3 py-3 text-ink">
          <span className="font-semibold">3. Prepare your lesson</span>
          <span className="mt-1 block">Choose materials or use the whiteboard</span>
        </li>
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link to={basePath + '/resources?setup=1'}
          className={'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-[9px] px-4 text-[12px] font-semibold ' +
            (hasMaterial
              ? 'border border-line bg-white text-brand hover:bg-subtle'
              : 'bg-brand text-white hover:bg-brand-strong')}>
          <FileText size={15} aria-hidden="true" />
          {hasMaterial ? 'Add another material' : 'Add your first material'}
        </Link>
        <Link to={basePath + '/start'}
          className={'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-[9px] px-4 text-[12px] font-semibold ' +
            (hasMaterial
              ? 'bg-brand text-white hover:bg-brand-strong'
              : 'border border-line bg-white text-brand hover:bg-subtle')}>
          <Play size={15} aria-hidden="true" />
          Prepare to teach
        </Link>
        <Link to={basePath + '/students'}
          className="focus-ring px-2 py-2 text-[12px] font-semibold text-[#475467] hover:text-brand">
          Invite learners later
        </Link>
      </div>
    </section>
  )
}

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

function TeachingHomeHero({ item, latest, loading, error = '' }) {
  const memoryPath = '/classes/' + item.id + '/memories'
  return (
    <section className="rounded-[18px] border border-[#DFE5EF] bg-white shadow-[0_6px_22px_rgba(18,39,79,0.04)]">
      <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(260px,.72fr)] lg:items-center">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[12px] font-semibold text-brand">
            <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-brand-soft">
              <Presentation size={16} aria-hidden="true" />
            </span>
            Your teaching space
          </div>
          <h2 className="mt-3 text-[23px] font-semibold leading-[1.25] tracking-[-0.035em] text-ink sm:text-[25px]">
            Pick up where teaching happens.
          </h2>
          <p className="mt-2 max-w-[490px] text-[13px] leading-5 text-muted">
            Open your teaching desk, review what you explained, or build on a previous lesson.
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            {!item.operationalStatus || item.operationalStatus === 'active' ? (
              <Link to={'/classes/' + item.id + '/start'}
                className="focus-ring inline-flex min-h-[42px] items-center gap-2 rounded-[9px] bg-brand px-4 text-[13px] font-semibold text-white transition-colors hover:bg-brand-strong">
                <Play size={15} fill="currentColor" aria-hidden="true" />
                Prepare to teach
              </Link>
            ) : (
              <span role="status" className="inline-flex items-center rounded-[9px] bg-attention-soft px-4 py-2 text-[12px] font-semibold text-attention-strong">
                Teaching unavailable · {item.operationalStatus}
              </span>
            )}
            <Link to={memoryPath}
              className="focus-ring inline-flex min-h-[42px] items-center gap-2 rounded-[9px] border border-line bg-white px-4 text-[13px] font-semibold text-[#344054] hover:bg-subtle">
              <NotebookTabs size={15} aria-hidden="true" />
              Past lessons
            </Link>
          </div>
        </div>

        <div className="rounded-[13px] border border-[#E5EAF3] bg-[#F7F9FC] p-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.09em] text-[#667085]">
            <Clock3 size={14} aria-hidden="true" />
            Latest saved lesson
          </div>
          {error ? (
            <p role="alert" className="mt-3 text-[12px] text-danger">
              Could not verify the latest saved lesson. Open Past lessons to retry.
            </p>
          ) : latest ? (
            <>
              <h3 className="mt-2 line-clamp-2 break-words text-[16px] font-semibold leading-6 text-ink">
                {getReadableMemoryTitle(latest, item.subject)}
              </h3>
              <p className="mt-1.5 text-[12px] text-muted">
                {shortLessonDate(latest.endedAt)} · {getMemoryTraceItems(latest).length} teaching moments
              </p>
              <Link to={'/classes/' + item.id + '/memory/' + latest.id}
                className="focus-ring mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:underline">
                Review lesson <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </>
          ) : loading ? (
            <div className="mt-2 space-y-2" role="status" aria-label="Loading saved lessons">
              <Skeleton className="h-5 w-4/5 rounded-[6px]" />
              <Skeleton className="h-3.5 w-1/2 rounded-[5px]" />
              <Skeleton className="mt-2.5 h-4 w-28 rounded-[5px]" />
              <p className="sr-only">Loading saved lessons…</p>
            </div>
          ) : (
            <>
              <p className="mt-2 text-[14px] font-semibold text-ink">
                No saved lessons yet
              </p>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                Finished lessons will appear here. Your teaching work stays accessible after class.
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
      ) : loading ? (
        <div className="divide-y divide-line" role="status" aria-label="Finding your saved lessons">
          {Array.from({ length: 2 }).map((_, index) => (
            <div key={index} className="flex items-center gap-3 p-4 sm:p-5">
              <Skeleton className="h-10 w-10 shrink-0 rounded-[10px]" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-1/2 rounded-[5px]" />
                <Skeleton className="h-3 w-1/3 rounded-[4px]" />
              </div>
              <Skeleton className="h-8 w-20 rounded-[8px]" />
            </div>
          ))}
          <p className="sr-only">Finding your saved lessons…</p>
        </div>
      ) : (
        <div className="flex items-center gap-3 px-5 py-6 sm:px-6">
          <CalendarDays size={21} className="shrink-0 text-[#98A2B3]" aria-hidden="true" />
          <p className="text-[13px] leading-5 text-muted">
            No saved lessons in this class yet. When you finish a lesson, its Class Memory will appear here.
          </p>
        </div>
      )}
    </section>
  )
}

function AnnouncementCard({ announcement, onPost, busy = false, loading = false, error = '', onRetry }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')

  async function submit(event) {
    event.preventDefault()
    const clean = text.trim()
    if (!clean || busy) return
    const result = await onPost(clean)
    if (result?.ok) {
      setText('')
      setEditing(false)
    }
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
          {editing ? 'Cancel' : announcement ? 'Post new' : 'Post'}
        </button>
      </div>

      {error ? (
        <div role="alert" className="mt-3 flex flex-wrap gap-2 text-[12px] text-danger">
          <span>{error}</span>
          {onRetry ? <button type="button" onClick={onRetry} className="focus-ring font-semibold underline">Retry loading</button> : null}
        </div>
      ) : null}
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
              disabled={!text.trim() || busy}
              className="ui-control ui-control-sm ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong disabled:opacity-40"
            >
              {busy ? 'Posting…' : 'Post'}
            </button>
          </div>
        </form>
      ) : announcement ? (
        <div className="mt-3 rounded-row bg-[#F8FAFD] px-3.5 py-3">
          <p className="text-[12.5px] leading-[18px] text-[#33415D]">{announcement.text}</p>
          <p className="mt-1.5 text-[12px] text-muted">
            {[announcement.author, announcement.posted].filter(Boolean).join(' · ')}
          </p>
        </div>
      ) : loading ? (
        <p role="status" className="mt-3 text-[12px] text-muted">Loading the latest class announcement…</p>
      ) : (
        <p className="mt-3 text-[12px] text-muted">No announcement posted.</p>
      )}
    </section>
  )
}

function ResourcesCard({ item, resources = [], loading = false, error = '', onRetry }) {

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">Recent resources</h2>
          <p className="mt-0.5 text-[12px] text-muted">
            {loading ? 'Checking class materials…' : error ? 'Materials unavailable' : resources.length + ' in this class'}
          </p>
        </div>
        <Link
          to={'/classes/' + item.id + '/resources'}
          className="focus-ring rounded-[7px] px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft"
        >
          View all
        </Link>
      </div>

      {error ? (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-danger">
          <span>{error}</span>
          <button type="button" onClick={onRetry} className="focus-ring font-semibold underline">Retry resources</button>
        </div>
      ) : loading ? (
        <p role="status" className="mt-3 text-[12px] text-muted">Loading class resources…</p>
      ) : resources.length ? (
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
  const location = useLocation()
  const item = resolveClassWorkspace(classId)
  const [announcement, setAnnouncement] = useState(
    () => item.serverBacked ? null : getLatestClassAnnouncement(item.id) || item.announcement,
  )
  const [announcementError, setAnnouncementError] = useState('')
  const [announcementBusy, setAnnouncementBusy] = useState(false)
  const [announcementLoading, setAnnouncementLoading] = useState(Boolean(item.serverBacked))
  const [announcementRefresh, setAnnouncementRefresh] = useState(0)
  const [, setMemoryRevision] = useState(0)
  const [memoryLoading, setMemoryLoading] = useState(Boolean(item.serverBacked))
  const [memoryError, setMemoryError] = useState('')
  const [verifiedMemoryClassId, setVerifiedMemoryClassId] = useState('')
  const [resourceRevision, setResourceRevision] = useState(0)
  const [resourceLoading, setResourceLoading] = useState(Boolean(item.serverBacked))
  const [resourceError, setResourceError] = useState('')
  const [verifiedResourceClassId, setVerifiedResourceClassId] = useState('')
  const [resourceRetry, setResourceRetry] = useState(0)

  useEffect(() => {
    let active = true
    if (!item.serverBacked) {
      const sync = () => setAnnouncement(getLatestClassAnnouncement(item.id) || item.announcement)
      sync()
      return subscribeToAnnouncementChanges(sync)
    }
    setAnnouncement(null)
    setAnnouncementError('')
    setAnnouncementLoading(true)
    fetchLatestClassAnnouncement(item.id).then((result) => {
      if (!active) return
      setAnnouncementLoading(false)
      if (result.ok) setAnnouncement(result.announcement)
      else setAnnouncementError(result.error)
    })
    return () => { active = false }
  }, [item.id, item.serverBacked, announcementRefresh])

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassMemories(() => {
      if (active) setMemoryRevision((value) => value + 1)
    })
    if (item.serverBacked) {
      setVerifiedMemoryClassId('')
      setMemoryLoading(true)
      hydrateClassMemories(item.id).then((result) => {
        if (!active) return
        setMemoryLoading(false)
        setMemoryError(result.ok ? '' : result.error || 'Unable to load past lessons.')
        setVerifiedMemoryClassId(result.ok ? item.id : '')
      })
    } else {
      setMemoryLoading(false)
    }
    return () => {
      active = false
      unsubscribe()
    }
  }, [item.id, item.serverBacked])

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassResourceChanges(() => {
      if (active) setResourceRevision((value) => value + 1)
    })
    if (!item.serverBacked) {
      setResourceLoading(false)
      setResourceError('')
    } else {
      setVerifiedResourceClassId('')
      setResourceLoading(true)
      setResourceError('')
      hydrateClassResources(item.id).then((result) => {
        if (!active) return
        setResourceLoading(false)
        setResourceError(result.ok ? '' : result.error || 'Unable to load class materials.')
        setVerifiedResourceClassId(result.ok ? item.id : '')
      })
    }
    return () => { active = false; unsubscribe() }
  }, [item.id, item.serverBacked, resourceRetry])

  async function retryMemories() {
    setMemoryLoading(true)
    const result = await hydrateClassMemories(item.id)
    setMemoryLoading(false)
    setMemoryError(result.ok ? '' : result.error || 'Unable to load past lessons.')
  }

  // Even an older memory with zero replayable moments remains discoverable.
  const memories = getClassMemories(item.id)
  // Django resources are shown only once the permission-checked GET succeeds.
  const resources = !item.serverBacked || (!resourceLoading && !resourceError)
    ? getClassResources(item.id, item.serverBacked ? [] : item.resources || []) : []
  void resourceRevision
  const firstLessonStatus = firstLessonJourneyStatus({
    serverBacked: item.serverBacked,
    operationalStatus: item.operationalStatus,
    resourcesVerified: verifiedResourceClassId === item.id && !resourceLoading && !resourceError,
    memoriesVerified: verifiedMemoryClassId === item.id && !memoryLoading && !memoryError,
    resources,
    memories,
  })

  async function postAnnouncement(text) {
    if (!item.serverBacked) {
      const next = saveClassAnnouncement(item.id, text)
      if (next) setAnnouncement(next)
      return { ok: Boolean(next) }
    }
    setAnnouncementBusy(true)
    setAnnouncementError('')
    const result = await postClassAnnouncement(item.id, text)
    if (result.ok) setAnnouncement(result.announcement)
    else setAnnouncementError(result.error)
    setAnnouncementBusy(false)
    return result
  }

  return (
    <WorkspaceShell>
      <ClassWorkspaceHeader item={item} showActions={false} />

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
          {location.state?.newlyCreatedClassId === item.id && !firstLessonStatus ? (
            <p role="status" className="rounded-[10px] border border-success/25 bg-success-soft/60 px-4 py-3 text-[12px] font-medium text-success-strong">
              Class created successfully. {resourceError || memoryError
                ? 'Your class is ready, but the next-step checklist cannot be verified yet. Retry the failed data check below.'
                : 'Checking class materials and saved lessons for your next step…'}
            </p>
          ) : null}
          <FirstLessonGuide item={item} status={firstLessonStatus}
            justCreated={location.state?.newlyCreatedClassId === item.id} />
          <TeachingHomeHero item={item}
            latest={!memoryError && !memoryLoading ? memories[0] || null : null}
            loading={memoryLoading} error={memoryError} />

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(290px,.75fr)] xl:items-start">
            <div className="space-y-5">
              <RecentLessonsCard
                item={item}
                memories={memories}
                loading={memoryLoading}
                error={memoryError}
                onRetry={retryMemories}
              />
              <AnnouncementCard
                announcement={item.serverBacked && announcement?.classId !== item.id ? null : announcement}
                onPost={postAnnouncement}
                busy={announcementBusy} loading={announcementLoading} error={announcementError}
                onRetry={() => setAnnouncementRefresh((count) => count + 1)} />
            </div>
            <div className="space-y-5">
              <ResourcesCard item={item} resources={resources}
                loading={resourceLoading} error={resourceError}
                onRetry={() => setResourceRetry((count) => count + 1)} />
              <ClassAccessCard item={item} />
            </div>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default ClassOverviewPage
