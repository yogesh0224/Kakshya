import MemoryExpiry from '../components/MemoryExpiry'
import {
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  Search,
} from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import '../styles/StudentNotebook.css'
import WorkspaceShell from '../components/WorkspaceShell'
import { Skeleton, SkeletonCard } from '../components/SkeletonLoaders'
import { getStudentClass } from '../data/studentExperience'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import {
  getClassMemories,
  getReadableMemoryTitle,
  getMemoryTraceItems,
  subscribeToClassMemories,
} from '../lib/localSessions'
import { fetchTeacherMemorySummaryPage, fetchStudentMemoryIndex } from '../lib/teachingApi'
import { memoryMomentCount } from '../lib/studentMemoryIndex'
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { memoryFlowPreview, lastTeachingPositionLabel } from '../lib/classMemoryPresentation'
import { getTeachingMode } from '../lib/teachingSessionMode'
import { readStudyProgress, resumeMemoryPath } from '../lib/studentStudyProgress'
import NotebookLessons from '../components/NotebookLessons'
import { dateLabel, timeLabel, durationLabel, notebookResults } from '../lib/notebookLessons'
import { classMemoryCalendarDayLabel } from '../lib/classNotebookDates'

function FlowPreview({ trace, compact = false }) {
  const preview = memoryFlowPreview(trace, compact ? 3 : 4)

  if (!preview.items.length) {
    return <span className="ui-meta text-muted">No replayable moments</span>
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {preview.items.map((item, index) => (
        <span
          key={item.id + ':' + index}
          className={
            'inline-flex items-center gap-1.5 rounded-full border px-2 py-1 ui-meta font-medium ' +
            (item.kind === 'whiteboard'
              ? 'border-secondary/20 bg-secondary-soft text-secondary'
              : 'border-brand/15 bg-brand-soft text-brand')
          }
        >
          <span
            className={
              'h-1.5 w-1.5 rounded-full ' +
              (item.kind === 'whiteboard' ? 'bg-secondary' : 'bg-brand')
            }
            aria-hidden="true"
          />
          {item.label}
        </span>
      ))}
      {preview.remaining ? (
        <span className="ui-meta font-medium text-muted">+{preview.remaining} more</span>
      ) : null}
    </div>
  )
}

function ClassNotebookPage({ audience = 'student' }) {
  const { classId } = useParams()
  const teacherView = audience === 'teacher'
  const classItem = teacherView ? resolveClassWorkspace(classId) : getStudentClass(classId)
  const teacherServerHistory = teacherView && Boolean(classItem?.serverBacked)
  const classTitle = classItem?.title || classItem?.name || 'Class'
  const classHome = teacherView ? '/classes/' + classId : '/student/classes/' + classId
  const memoryPath = (memoryId) => classHome + '/memory/' + memoryId
  const [loading, setLoading] = useState(Boolean(classItem?.serverBacked))
  const [loadError, setLoadError] = useState('')
  const [verifiedClassId, setVerifiedClassId] = useState('')
  const [lessonQuery, setLessonQuery] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedDay = searchParams.get('day') || ''
  const selectedDay = !teacherView && classMemoryCalendarDayLabel(requestedDay) ? requestedDay : ''
  const historyRequestRef = useRef(0)
  const moreRequestRef = useRef(null)
  const [teacherPages, setTeacherPages] = useState({
    classId: '', accountId: '', items: [], page: 0, hasMore: false,
    loadingMore: false, pageError: '',
  })
  const [, setMemoryRevision] = useState(0)
  const [studentIndex, setStudentIndex] = useState({ classId: '', accountId: '', items: [] })
  const accountId = getAuthSession()?.userId || ''

  useEffect(() => {
    // A date selected for one class must never filter another class's notebook.
    setLessonQuery('')
  }, [classId])

  useEffect(() => {
    let active = true
    const requestId = ++historyRequestRef.current
    moreRequestRef.current = null
    const unsubscribe = subscribeToClassMemories(() => {
      if (active) setMemoryRevision((value) => value + 1)
    })
    if (classItem?.serverBacked) {
      setLoading(true)
      setLoadError('')
      setVerifiedClassId('')
      if (teacherServerHistory) {
        setTeacherPages({ classId, accountId, items: [], page: 0, hasMore: false, loadingMore: false, pageError: '' })
      }
      const load = teacherServerHistory
        ? fetchTeacherMemorySummaryPage(classId)
        : fetchStudentMemoryIndex(classId)
      load.then((result) => {
        if (!active || historyRequestRef.current !== requestId || getAuthSession()?.userId !== accountId) return
        if (!teacherServerHistory) setStudentIndex({ classId, accountId, items: result.ok ? result.memories : [] })
        if (teacherServerHistory) {
          setTeacherPages({
            classId, accountId, items: result.ok ? result.memories : [],
            page: result.ok ? result.page : 0, hasMore: result.ok ? result.hasMore : false,
            loadingMore: false, pageError: '',
          })
        }
        setLoading(false)
        setLoadError(result.ok ? '' : result.error || 'Could not load past lessons.')
        setVerifiedClassId(result.ok ? classId : '')
      })
    } else {
      setLoading(false)
    }
    return () => {
      active = false
      ++historyRequestRef.current
      moreRequestRef.current = null
      unsubscribe()
    }
  }, [classId, classItem?.serverBacked, teacherServerHistory, accountId])

  async function retryLoading() {
    const requestId = ++historyRequestRef.current
    moreRequestRef.current = null
    setLoading(true)
    setLoadError('')
    setVerifiedClassId('')
    const result = teacherServerHistory
      ? await fetchTeacherMemorySummaryPage(classId)
      : await fetchStudentMemoryIndex(classId)
    if (historyRequestRef.current !== requestId || getAuthSession()?.userId !== accountId) return
    if (!teacherServerHistory) setStudentIndex({ classId, accountId, items: result.ok ? result.memories : [] })
    if (teacherServerHistory) {
      setTeacherPages({
        classId, accountId, items: result.ok ? result.memories : [],
        page: result.ok ? result.page : 0, hasMore: result.ok ? result.hasMore : false,
        loadingMore: false, pageError: '',
      })
    }
    setLoading(false)
    setLoadError(result.ok ? '' : result.error || 'Could not load past lessons.')
    setVerifiedClassId(result.ok ? classId : '')
  }

  async function loadMoreTeacherLessons() {
    if (!teacherServerHistory || teacherPages.classId !== classId ||
        teacherPages.accountId !== accountId || getAuthSession()?.userId !== accountId ||
        !teacherPages.hasMore || teacherPages.loadingMore || loading || loadError ||
        moreRequestRef.current !== null) return
    const requestId = historyRequestRef.current
    const nextPage = teacherPages.page + 1
    const token = {}
    moreRequestRef.current = token
    setTeacherPages((previous) => ({ ...previous, loadingMore: true, pageError: '' }))
    const result = await fetchTeacherMemorySummaryPage(classId, nextPage)
    if (moreRequestRef.current !== token || historyRequestRef.current !== requestId ||
        getAuthSession()?.userId !== accountId) return
    moreRequestRef.current = null
    if (!result.ok && [401, 403, 404].includes(result.status)) {
      setTeacherPages({ classId, accountId, items: [], page: 0, hasMore: false, loadingMore: false, pageError: '' })
      setVerifiedClassId('')
      setLoadError(result.error || 'Class access could not be verified.')
      return
    }
    setTeacherPages((previous) => {
      if (previous.classId !== classId || previous.accountId !== accountId ||
          previous.page + 1 !== nextPage) return previous
      const knownIds = new Set(previous.items.map((item) => item.id))
      return {
        ...previous,
        items: result.ok
          ? [...previous.items, ...result.memories.filter((item) => !knownIds.has(item.id))]
          : previous.items,
        page: result.ok ? result.page : previous.page,
        hasMore: result.ok ? result.hasMore : previous.hasMore,
        loadingMore: false,
        pageError: result.ok ? '' : result.error || 'Could not load older lessons.',
      }
    })
  }

  const memoriesVerified = !classItem?.serverBacked ||
    (verifiedClassId === classId && !loading && !loadError &&
      (teacherServerHistory ? teacherPages.accountId === accountId : studentIndex.accountId === accountId))
  // A failed membership check is not proof of an empty notebook. Never show
  // browser-cached Django Class Memory as if it were verified.
  const allMemories = memoriesVerified
    ? teacherServerHistory
      ? (teacherPages.classId === classId && teacherPages.accountId === accountId ? teacherPages.items : [])
      : classItem?.serverBacked
        ? (studentIndex.classId === classId && studentIndex.accountId === accountId ? studentIndex.items : [])
        : getClassMemories(classId)
    : []
  // Older zero-moment records are part of lesson history, not invisible data.
  const memories = allMemories
  const playableMemories = memories.filter((memory) => memoryMomentCount(memory) > 0)
  // Keep records without saved content accessible. They remain in the chronology.
  const normalizedQuery = lessonQuery.trim().toLocaleLowerCase()
  const titleFor = (memory) => getReadableMemoryTitle(memory, classItem?.subject)
  const results = notebookResults(memories, titleFor, normalizedQuery, selectedDay)
  const { grouped, visibleMemories } = results

  function setCalendarDayFilter(day) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (day) next.set('day', day)
      else next.delete('day')
      return next
    }, { replace: true })
  }

  if (!classItem) return null

  const savedPosition = !teacherView ? readStudyProgress(classId) : null
  const inProgressMemory = !teacherView
    ? playableMemories.find((memory) => memory.id === savedPosition?.sessionId) : null
  const latest = !teacherView ? playableMemories[0] || null : memories[0] || null
  const featuredMemory = inProgressMemory || latest
  const featuredLink = featuredMemory && !teacherView
    ? resumeMemoryPath(classId, featuredMemory, savedPosition)
    : featuredMemory ? memoryPath(featuredMemory.id) : ''

  return (
    <WorkspaceShell mode={teacherView ? 'home' : 'study'} hideClassShortcuts={teacherView} label={teacherView ? undefined : 'Class notebook'}>
      {teacherView ? <ClassWorkspaceHeader item={classItem} /> : null}
      <div className={teacherView ? 'class-view ui-container-standard ui-page' : 'student-notebook app-page-enter ui-container-standard ui-page'}>
        {!teacherView ? (
          <Link
            to={classHome}
            className="notebook-back"
          >
            <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>{classTitle}</span>
          </Link>
        ) : null}

        {teacherView ? (
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="ui-section-title text-ink">Past lessons</h2>
            {memories.length > 0 && <label className="class-search">
              <span className="sr-only">Filter saved lessons</span>
              <Search size={16} className="text-muted" aria-hidden="true" />
              <input type="search" value={lessonQuery} onChange={(event) => setLessonQuery(event.target.value)}
                placeholder="Search by title or date"
                className="placeholder:text-muted" />
            </label>}
          </header>
        ) : (
          <header className="notebook-heading">
            <h1 className="ui-page-title">Class Notebook</h1>
            {inProgressMemory && !selectedDay && !normalizedQuery && (
              <Link to={featuredLink} className="notebook-resume">
                <span className="sr-only">Continue where you left off</span>
                <span aria-hidden="true">Resume</span>
                <span className="truncate">{getReadableMemoryTitle(inProgressMemory, classItem.subject)}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </header>
        )}

        {loadError ? (
          <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3">
            <p className="text-[13px] text-danger">{loadError}</p>
            <button type="button" onClick={retryLoading} className="focus-ring inline-flex items-center gap-2 text-[12px] font-semibold text-danger">
              <RefreshCw size={14} aria-hidden="true" /> Retry
            </button>
          </div>
        ) : null}
        {loading && !teacherView ? (
          <div role="status" aria-label="Loading saved lessons" className="notebook-panel p-5 space-y-5">
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-6 w-3/4 rounded-lg" />
            <Skeleton className="h-6 w-1/2 rounded-lg" />
          </div>
        ) : loading ? (
          <div role="status" className="mt-5 space-y-4" aria-label="Loading past lessons">
            <div className="overflow-hidden rounded-[16px] border border-line bg-white p-6 shadow-panel">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-5 w-36 rounded-full" />
                <Skeleton className="h-4 w-20 rounded-[5px]" />
              </div>
              <Skeleton className="mt-3 h-6 w-3/5 rounded-[6px]" />
              <div className="mt-3 flex items-center gap-4">
                <Skeleton className="h-4 w-24 rounded-[5px]" />
                <Skeleton className="h-4 w-32 rounded-[5px]" />
              </div>
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
            <p className="sr-only">Loading past lessons…</p>
          </div>
        ) : null}

        {!teacherView && memories.length ? (
          <NotebookLessons
            key={classId}
            memories={memories}
            results={results}
            titleFor={titleFor}
            hrefFor={memory => resumeMemoryPath(classId, memory, savedPosition)}
            lessonQuery={lessonQuery}
            setLessonQuery={setLessonQuery}
            selectedDay={selectedDay}
            setCalendarDayFilter={setCalendarDayFilter}
          />
        ) : null}

        {teacherView && grouped.length ? (
          <section id="class-notebook-history" aria-label="Saved lessons" className="mt-5">
            {normalizedQuery && <p role="status" className="mb-3 ui-meta text-muted">
              {visibleMemories.length} {visibleMemories.length === 1 ? 'lesson' : 'lessons'} found
            </p>}
            <div className="space-y-6">
              {grouped.map((group) => (
                <section key={group.key}>
                  <h3 className="mb-2 text-sm font-semibold text-muted">{dateLabel(group.date)}</h3>
                  <div className="class-panel">
                    {group.memories.map((memory) => {
                      const trace = getMemoryTraceItems(memory)

                      return (
                        <Link
                          key={memory.id}
                          title={'Review lesson · ' + getReadableMemoryTitle(memory, classItem.subject)}
                          to={!teacherView ? resumeMemoryPath(classId, memory, savedPosition) : memoryPath(memory.id)}
                          className="class-lesson"
                        >
                          <div className="min-w-0">
                            <h4 className="text-[15px] font-semibold text-ink">{getReadableMemoryTitle(memory, classItem.subject)}</h4>
                            <p className="mt-1 text-[13px] text-muted">
                              {timeLabel(memory.endedAt)}
                              {!memory.summaryOnly && ' · ' + durationLabel(memory.durationSeconds)}
                              {!memory.summaryOnly && memory.teachingMode && ' · ' + getTeachingMode(memory.teachingMode).shortLabel}
                              {memory.id === latest?.id && !normalizedQuery && <span className="ml-2 font-semibold text-brand">Latest</span>}
                              <MemoryExpiry expiresAt={memory.expiresAt} />
                            </p>
                            {!teacherView && memory.id === savedPosition?.sessionId && (
                              <p className="mt-1 text-xs font-medium text-brand">Reading position saved on this device</p>
                            )}
                            {memory.summaryOnly ? (
                              <span className="sr-only">Full replay and writing load only after opening this lesson.</span>
                            ) : trace.length ? (
                              <div className="mt-3">
                                <FlowPreview trace={trace} compact />
                                {lastTeachingPositionLabel(trace) && <p className="mt-2 text-xs text-muted">Last taught · {lastTeachingPositionLabel(trace)}</p>}
                              </div>
                            ) : <p className="mt-2 ui-meta text-muted">No replayable moments · lesson record still available</p>}
                          </div>
                          <span className="class-link">{teacherView ? 'Review this lesson' : 'Open memory'} <ArrowRight size={15} aria-hidden="true" /></span>
                        </Link>
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
          </section>
        ) : teacherView && normalizedQuery ? (
          <section className="class-panel class-empty mt-4 flex flex-wrap items-center justify-between">
            <p role="status">No lessons found</p>
            <button type="button" onClick={() => { setLessonQuery(''); setCalendarDayFilter('') }}
              className="focus-ring mt-3 rounded-[8px] px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand-soft">
              Clear filters
            </button>
          </section>
        ) : !loading && !loadError && !memories.length ? teacherView ? (
          <p className="class-panel class-empty mt-4 text-muted">No saved lessons yet</p>
        ) : (
          <p className="notebook-panel notebook-empty">No saved lessons yet</p>
        ) : null}

        {teacherServerHistory && memoriesVerified &&
        (teacherPages.hasMore || teacherPages.pageError) ? (
          <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-line bg-white p-4 shadow-panel">
            <div>
              <p className="text-[12px] font-semibold text-ink">
                Showing {teacherPages.items.length} verified lessons
              </p>
              <p className="mt-1 text-[11px] text-muted">
                Search and calendar summaries cover loaded history only. Older lessons load on request.
              </p>
              {teacherPages.pageError ? (
                <p role="alert" className="mt-2 text-[12px] text-danger">{teacherPages.pageError}</p>
              ) : null}
            </div>
            {teacherPages.hasMore ? (
              <button type="button" onClick={loadMoreTeacherLessons}
                disabled={teacherPages.loadingMore}
                className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-[8px] border border-brand/20 bg-brand-soft px-4 text-[12px] font-semibold text-brand hover:bg-brand-soft/70 disabled:opacity-60">
                <RefreshCw size={14} aria-hidden="true" />
                {teacherPages.loadingMore ? 'Loading older lessons…' :
                  teacherPages.pageError ? 'Retry older lessons' : 'Load older lessons'}
              </button>
            ) : null}
          </section>
        ) : null}
      </div>
    </WorkspaceShell>
  )
}

// Reset private history state on every verified identity publication, including
// sign-out/sign-in by the same user without a route change.
export default function AccountScopedNotebook(props) {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <ClassNotebookPage key={revision} {...props}/>
}
