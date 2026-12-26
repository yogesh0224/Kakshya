import FeedbackToast from '../components/FeedbackToast'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Copy,
  Repeat2,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import BoardPinButton from '../components/BoardPinButton'
import ResourceGlyph from '../components/ResourceGlyph'
import WorkspaceShell from '../components/WorkspaceShell'
import ClassWorkspaceHeader, { TeachingLink } from '../components/ClassWorkspaceHeader'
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
  if (item.operationalStatus && item.operationalStatus !== 'active') {
    return <span className="sr-only">Teaching unavailable · {item.operationalStatus}</span>
  }
  const managed = item.serverBacked && item.organizationId
  return (
    <div className="class-actions" role="group" aria-label="Ready to teach?">
      {managed ? (
        <Link to={'/classes/' + encodeURIComponent(item.id) + '/resources'} className="class-button border border-line bg-white text-ink hover:bg-subtle">
          Prepare materials
        </Link>
      ) : item.serverBacked && <BoardPinButton key={item.id} item={item} />}
      <TeachingLink item={item} label={managed ? 'Board access & PIN' : 'Teach on this device'} />
    </div>
  )
}

function RecentLessonsCard({ item, memories, loading, error, onRetry }) {
  const basePath = '/classes/' + item.id
  return (
    <section className="class-panel">
      <div className="class-panel-head">
        <h2>Past lessons</h2>
        <Link to={basePath + '/memories'} className="class-link">View all</Link>
      </div>
      {error ? (
        <div role="alert" className="flex items-center justify-between gap-2 border-b border-danger/20 bg-danger-soft px-5 py-3">
          <span className="text-sm text-danger">{error}</span>
          <button type="button" onClick={onRetry} className="focus-ring text-[12px] font-semibold text-danger hover:underline">Retry</button>
        </div>
      ) : null}
      {memories.length ? (
        <div className="divide-y divide-line">
          {memories.slice(0, 2).map((memory) => {
            const reuse = memory.summaryOnly ? null : buildLessonReuseRequest(memory, item.id)
            return (
              <div key={memory.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="min-w-0">
                    <Link to={basePath + '/memory/' + memory.id}
                      className="focus-ring block break-words text-[14px] font-semibold text-ink hover:text-brand">
                      {getReadableMemoryTitle(memory, item.subject)}
                    </Link>
                    <p className="mt-1 text-[12px] text-muted">
                      {shortLessonDate(memory.endedAt)}
                      {!memory.summaryOnly && ' · ' + getMemoryTraceItems(memory).length + ' teaching moments'}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {memory.summaryOnly ? null : reuse && !(item.serverBacked && item.organizationId) && (!item.operationalStatus || item.operationalStatus === 'active') ? (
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
      ) : null}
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
    <section className="class-panel">
      <div className="class-panel-head">
        <h2>Announcement</h2>
        <button type="button" disabled={busy} aria-expanded={editing}
          onClick={() => setEditing(value => !value)} className="class-link">
          {editing ? 'Cancel' : announcement ? 'Post new' : 'Post'}
        </button>
      </div>
      {error ? (
        <div role="alert" className="flex flex-wrap gap-2 px-5 py-3 text-sm text-danger">
          <span>{error}</span>
          {onRetry ? <button type="button" onClick={onRetry} className="focus-ring font-semibold underline">Retry loading</button> : null}
        </div>
      ) : null}
      {editing ? (
        <form onSubmit={submit} className="class-compose">
          <textarea
            aria-label="Class announcement"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={3}
            maxLength={280}
            autoFocus
            placeholder="Share a short update with this class…"
            className="focus-ring w-full resize-none rounded-control border border-line bg-white px-3 py-2.5 text-sm leading-6 text-ink placeholder:text-muted"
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
        <div className="px-5 py-4">
          <p className="whitespace-pre-wrap break-words text-sm leading-6 text-ink">{announcement.text}</p>
          <p className="mt-1.5 text-[12px] text-muted">
            {[announcement.author, announcement.posted].filter(Boolean).join(' · ')}
          </p>
        </div>
      ) : loading ? (
        <p role="status" className="class-empty text-muted">Loading announcement…</p>
      ) : (
        <p className="class-empty text-muted">No announcements yet.</p>
      )}
    </section>
  )
}

function ResourcesCard({ item, resources = [], loading = false, error = '', onRetry }) {

  return (
    <section className="class-panel">
      <div className="class-panel-head">
        <h2>Recent resources</h2>
        <Link to={'/classes/' + item.id + '/resources'} className="class-link">
          {!loading && !error && !resources.length && item.serverBacked && item.operationalStatus === 'active' ? 'Add material' : 'View all'}
        </Link>
      </div>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 px-5 py-4 text-sm text-danger">
          <span>{error}</span>
          <button type="button" onClick={onRetry} className="focus-ring font-semibold underline">Retry resources</button>
        </div>
      ) : loading ? (
        <p role="status" className="class-empty text-muted">Loading class resources…</p>
      ) : resources.length ? (
        <div className="divide-y divide-line">
          {resources.slice(0, 3).map((resource) => (
            <Link
              key={resource.id}
              to={'/classes/' + item.id + '/resources'}
              className="class-resource-link group flex min-h-[68px] items-center gap-3 px-5 py-3 hover:bg-subtle"
            >
              <ResourceGlyph type={resource.type} compact />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink group-hover:text-brand">
                  {resource.name}
                </span>
                <span className="mt-0.5 block truncate text-[12px] text-muted">{resource.meta}</span>
              </span>
              <ArrowRight size={14} strokeWidth={1.8} className="text-muted group-hover:text-brand" />
            </Link>
          ))}
        </div>
      ) : (
        <p className="class-empty text-muted">No resources yet</p>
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
    } catch {
      setCopied(false)
      setCopyFailed(true)
    }
  }

  return (
    <section className="class-panel">
      <div className="class-panel-head">
        <h2>Students</h2>
        {item.classCode && !item.organizationId && (
          <button type="button" onClick={copyInvite} className="class-link">
            <Copy size={14} aria-hidden="true" /> Copy invite
          </button>
        )}
      </div>
      {copied && <FeedbackToast message="Invitation link copied" onDismiss={() => setCopied(false)} />}
      {copyFailed && <p role="alert" className="break-all px-5 pt-3 text-sm text-muted">
        Copy the invitation link manually <span className="select-all text-ink">{joinLink}</span>
      </p>}
      <Link to={'/classes/' + item.id + '/students'}
        className="flex min-h-14 items-center justify-between px-5 text-sm font-medium text-ink hover:bg-subtle">
        View roster <ArrowRight size={16} aria-hidden="true" />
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
        setMemoryError(result.ok ? '' : result.error || 'Saved lesson history could not be verified.')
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
    setMemoryError(result.ok ? '' : result.error || 'Saved lesson history could not be verified.')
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
    <WorkspaceShell mode="home" hideClassShortcuts>
      <ClassWorkspaceHeader item={item} showActions={false}>
        <TeachingHomeHero item={item} />
      </ClassWorkspaceHeader>

      <div className="class-view ui-container-standard ui-page">
        {item.operationalStatus && item.operationalStatus !== 'active' ? (
          <p className="mb-4 rounded-lg bg-attention-soft px-4 py-3 text-sm text-attention-strong">
            Teaching changes are unavailable for this class.
          </p>
        ) : null}

        <div className="class-overview">
            <div className="min-w-0 space-y-4">
              <ResourcesCard item={item} resources={resources}
                loading={resourceLoading} error={resourceError}
                onRetry={() => setResourceRetry((count) => count + 1)} />
              {(memories.length > 0 || memoryLoading || memoryError) ? (
                <RecentLessonsCard
                  item={item}
                  memories={memories}
                  loading={memoryLoading}
                  error={memoryError}
                  onRetry={retryMemories}
                />
              ) : null}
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
    </WorkspaceShell>
  )
}

export default ClassOverviewPage
