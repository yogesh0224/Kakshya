import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Bell,
  BookOpenText,
  CalendarDays,
  Check,
  Copy,
  NotebookTabs,
  Play,
  Repeat2,
  UsersRound,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import BoardPinButton from '../components/BoardPinButton'
import ResourceGlyph from '../components/ResourceGlyph'
import WorkspaceShell from '../components/WorkspaceShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { Skeleton } from '../components/SkeletonLoaders'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { getClassMemories, getMemoryTraceItems, getReadableMemoryTitle, subscribeToClassMemories } from '../lib/localSessions'
import { fetchTeacherMemorySummaries } from '../lib/teachingApi'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { getClassResources, subscribeToClassResourceChanges } from '../lib/localClassResources'
import { buildLessonReuseRequest } from '../lib/lessonReuse'
import { fetchLatestClassAnnouncement, postClassAnnouncement } from '../lib/classAnnouncementsApi'
import {
  getLatestClassAnnouncement,
  saveClassAnnouncement,
  subscribeToAnnouncementChanges,
} from '../lib/localAnnouncements'

function shortLessonDate(value) {
  const date = new Date(value || 0)
  return Number.isNaN(date.getTime())
    ? 'Past lesson'
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function TeachingHomeHero({ item }) {
  const memoryPath = '/classes/' + item.id + '/memories'
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-brand/20 bg-gradient-to-r from-brand-soft via-white to-white p-5 shadow-panel">
      <div className="min-w-0 flex-[1_1_270px]">
        <h2 className="ui-section-title text-ink">Ready to teach?</h2>
        <p className="mt-1 text-[13px] text-muted">
          {item.serverBacked && item.organizationId ? 'Prepare materials here and teach from the paired board.' : 'Prepare your class or revisit a saved lesson.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>a]:w-full max-sm:[&>button]:w-full">
        {!item.operationalStatus || item.operationalStatus === 'active' ? (
          <Link to={item.serverBacked && item.organizationId
            ? '/institution-workspace/' + encodeURIComponent(item.organizationId)
            : '/classes/' + item.id + '/start'}
            className="focus-ring inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[9px] bg-brand px-4 text-[13px] font-semibold text-white hover:bg-brand-strong">
            <Play size={15} fill="currentColor" aria-hidden="true"/>
            {item.serverBacked && item.organizationId ? 'Board access & PIN' : 'Prepare to teach'}
          </Link>
        ) : (
          <span role="status" className="inline-flex items-center rounded-[9px] bg-attention-soft px-4 py-2 text-[12px] font-semibold text-attention-strong">
            Teaching unavailable · {item.operationalStatus}
          </span>
        )}
        {item.serverBacked && !item.organizationId && (!item.operationalStatus || item.operationalStatus === 'active') &&
          <BoardPinButton key={item.id} item={item} />}
        {item.serverBacked && item.organizationId && <Link to={'/classes/' + encodeURIComponent(item.id) + '/resources'}
          className="focus-ring inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[9px] border border-line bg-white px-4 text-[13px] font-semibold text-brand hover:bg-subtle">
          Prepare materials
        </Link>}
        <Link to={memoryPath}
          className="focus-ring inline-flex min-h-[42px] items-center justify-center gap-2 rounded-[9px] border border-line bg-white px-4 text-[13px] font-semibold text-ink hover:bg-subtle">
          <NotebookTabs size={15} aria-hidden="true"/>
          Past lessons
        </Link>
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
            const reuse = memory.summaryOnly ? null : buildLessonReuseRequest(memory, item.id)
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
                      {shortLessonDate(memory.endedAt)} · {memory.summaryOnly
                        ? 'Open to review teaching moments'
                        : getMemoryTraceItems(memory).length + ' teaching moments'}
                    </p>
                  </div>
                </div>
                <div className="ml-[52px] flex shrink-0 flex-wrap gap-2 sm:ml-0">
                  {memory.summaryOnly ? (
                    <Link to={basePath + '/memory/' + memory.id}
                      className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[12px] font-semibold text-[#475467] hover:bg-subtle">
                      <Repeat2 size={14} aria-hidden="true" /> Review to reuse
                    </Link>
                  ) : reuse && !(item.serverBacked && item.organizationId) ? (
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
      ) : error ? (
        <div className="px-5 py-6 ui-body-sm text-muted">
          Saved lesson history could not be verified. Retry to load it.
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
              <ResourceGlyph type={resource.type} compact />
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
  const [copyFailed, setCopyFailed] = useState(false)
  const joinPath = '/join/' + String(item.classCode || '').toLowerCase()
  const joinLink = typeof window === 'undefined' ? joinPath : window.location.origin + joinPath

  async function copyInvite() {
    setCopyFailed(false)
    try {
      await navigator.clipboard.writeText(joinLink)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      setCopied(false)
      setCopyFailed(true)
    }
  }

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center gap-2.5">
        <UsersRound size={17} strokeWidth={1.8} className="text-[#1C3158]" />
        <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">Class access</h2>
      </div>

      {item.classCode && !item.organizationId && <>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-row bg-brand-soft/45 p-3.5">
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

      {copyFailed && <p role="alert" className="mt-2 break-all text-[13px] text-muted">
        Copy the invitation link manually <span className="select-all text-ink">{joinLink}</span>
      </p>}
      </>}
      <Link
        to={'/classes/' + item.id + '/students'}
        className="focus-ring mt-3 flex items-center justify-between rounded-row px-1 py-1 text-[12px] font-medium text-[#42516A] hover:text-brand"
      >
        <span>{item.students || 0} {item.students === 1 ? 'student' : 'students'} enrolled</span>
        <ArrowRight size={14} strokeWidth={1.8} />
      </Link>
    </section>
  )
}

function ClassOverviewPage() {
  const { classId } = useParams()
  const item = resolveClassWorkspace(classId)
  const currentClassIdRef = useRef(item.id)
  currentClassIdRef.current = item.id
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
  const [verifiedTeacherSummaries, setVerifiedTeacherSummaries] = useState({
    classId: '', memories: [],
  })
  const [resourceRevision, setResourceRevision] = useState(0)
  const [resourceLoading, setResourceLoading] = useState(Boolean(item.serverBacked))
  const [resourceError, setResourceError] = useState('')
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
      setMemoryLoading(true)
      setMemoryError('')
      setVerifiedTeacherSummaries({ classId: item.id, memories: [] })
      fetchTeacherMemorySummaries(item.id).then((result) => {
        if (!active) return
        setMemoryLoading(false)
        setMemoryError(result.ok ? '' : result.error || 'Unable to load past lessons.')
        setVerifiedTeacherSummaries({
          classId: item.id, memories: result.ok ? result.memories : [],
        })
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
      setResourceLoading(true)
      setResourceError('')
      hydrateClassResources(item.id).then((result) => {
        if (!active) return
        setResourceLoading(false)
        setResourceError(result.ok ? '' : result.error || 'Unable to load class materials.')
      })
    }
    return () => { active = false; unsubscribe() }
  }, [item.id, item.serverBacked, resourceRetry])

  async function retryMemories() {
    const targetClassId = item.id
    setMemoryLoading(true)
    setMemoryError('')
    setVerifiedTeacherSummaries({ classId: targetClassId, memories: [] })
    const result = await fetchTeacherMemorySummaries(targetClassId)
    // The component may have changed to another classroom during the request.
    if (currentClassIdRef.current !== targetClassId) return
    setMemoryLoading(false)
    setMemoryError(result.ok ? '' : result.error || 'Unable to load past lessons.')
    setVerifiedTeacherSummaries({
      classId: targetClassId, memories: result.ok ? result.memories : [],
    })
  }

  // Teacher server history cards are metadata-only, never cached raw snapshots.
  // Demo workspaces retain the original complete local lesson behavior.
  const memories = item.serverBacked
    ? (verifiedTeacherSummaries.classId === item.id ? verifiedTeacherSummaries.memories : [])
    : getClassMemories(item.id)
  // Django resources are shown only once the permission-checked GET succeeds.
  const resources = !item.serverBacked || (!resourceLoading && !resourceError)
    ? getClassResources(item.id, item.serverBacked ? [] : item.resources || []) : []
  void resourceRevision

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
          <TeachingHomeHero item={item} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(300px,1fr)] lg:items-start">
            <div className="min-w-0 space-y-4">
              {(memories.length > 0 || memoryLoading || memoryError) ? (
                <RecentLessonsCard
                  item={item}
                  memories={memories}
                  loading={memoryLoading}
                  error={memoryError}
                  onRetry={retryMemories}
                />
              ) : null}
              <ResourcesCard item={item} resources={resources}
                loading={resourceLoading} error={resourceError}
                onRetry={() => setResourceRetry((count) => count + 1)} />
            </div>
            <div className="min-w-0 space-y-4">
              <AnnouncementCard
                announcement={item.serverBacked && announcement?.classId !== item.id ? null : announcement}
                onPost={postAnnouncement}
                busy={announcementBusy} loading={announcementLoading} error={announcementError}
                onRetry={() => setAnnouncementRefresh((count) => count + 1)} />
              <ClassAccessCard item={item} />
            </div>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default ClassOverviewPage
