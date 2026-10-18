import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Layers,
  List,
  NotebookTabs,
  Presentation,
  Repeat2,
  RefreshCw,
  Star,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { MemoryWhiteboard } from '../components/ClassMemoryCanvas'
import { ReuseLessonAcrossClasses } from '../components/ReuseLessonAcrossClasses'
import { TeachingContextSurface } from '../components/TeachingContextSurface'
import { resolveTeachingContextSnapshot } from '../lib/classMemoryContext'
import {
  memoryFlowLabel,
  memoryMomentTimeLabel,
  memoryMomentCaptureLabel,
  memoryPositionLabel,
  memoryTransitionLabel,
} from '../lib/classMemoryPresentation'
import { getStudentClass } from '../data/studentExperience'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import {
  getAdjacentClassMemories,
  getClassMemory,
  getMemoryDisplayTitle,
  getReadableMemoryTitle,
  getMemoryTraceItems,
  subscribeToClassMemories,
} from '../lib/localSessions'
import { fetchServerMemory, hydrateClassMemories } from '../lib/teachingApi'
import { getTeachingMode } from '../lib/teachingSessionMode'
import { buildLessonReuseRequest } from '../lib/lessonReuse'
import { fetchClassMemoryBookmarks, updateClassMemoryBookmark } from '../lib/classMemoryBookmarksApi'

function isServerResourceId(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || ''),
  )
}

function formatDuration(seconds) {
  return Math.max(1, Math.round(Number(seconds || 0) / 60)) + ' min'
}

function formatSessionDate(value) {
  if (!value) return 'Recent class'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Recent class'
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
}

function ClassMemoryPage({ audience = 'student' }) {
  const { classId, sessionId } = useParams()
  const teacherView = audience === 'teacher'
  const classItem = teacherView ? resolveClassWorkspace(classId) : getStudentClass(classId)
  const [, setMemoryRevision] = useState(0)
  const [loading, setLoading] = useState(Boolean(classItem?.serverBacked && !getClassMemory(classId, sessionId)))
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    if (!classItem?.serverBacked) return undefined
    let active = true
    const unsubscribe = subscribeToClassMemories(() => {
      if (active) setMemoryRevision((value) => value + 1)
    })
    async function load() {
      if (!getClassMemory(classId, sessionId)) setLoading(true)
      const list = await hydrateClassMemories(classId)
      let detail = null
      if (!getClassMemory(classId, sessionId)) {
        detail = await fetchServerMemory(sessionId)
      }
      if (!active) return
      setLoading(false)
      setLoadError(getClassMemory(classId, sessionId)
        ? ''
        : detail?.error || list.error || 'This lesson could not be loaded.')
    }
    load()
    return () => {
      active = false
      unsubscribe()
    }
  }, [classId, sessionId, classItem?.serverBacked])

  async function retryLoading() {
    setLoading(true)
    setLoadError('')
    const list = await hydrateClassMemories(classId)
    const detail = getClassMemory(classId, sessionId) ? null : await fetchServerMemory(sessionId)
    setLoading(false)
    setLoadError(getClassMemory(classId, sessionId)
      ? ''
      : detail?.error || list.error || 'This lesson could not be loaded.')
  }

  const memory = getClassMemory(classId, sessionId)
  const trace = getMemoryTraceItems(memory)
  const [activeMoment, setActiveMoment] = useState(0)
  const [viewMode, setViewMode] = useState('showcase')
  const [bookmarkedIndexes, setBookmarkedIndexes] = useState([])
  const [bookmarksLoading, setBookmarksLoading] = useState(false)
  const [bookmarkSavingIndex, setBookmarkSavingIndex] = useState(null)
  const [bookmarksError, setBookmarksError] = useState('')
  const [bookmarkRefresh, setBookmarkRefresh] = useState(0)
  const canBookmark = teacherView && Boolean(memory?.serverBacked)

  useEffect(() => {
    let active = true
    setBookmarkedIndexes([])
    setBookmarksError('')
    if (!canBookmark || !memory?.id) {
      setBookmarksLoading(false)
      return undefined
    }
    setBookmarksLoading(true)
    fetchClassMemoryBookmarks(memory.id).then((result) => {
      if (!active) return
      setBookmarksLoading(false)
      if (result.ok) setBookmarkedIndexes(result.indexes)
      else setBookmarksError(result.error)
    })
    return () => { active = false }
  }, [canBookmark, memory?.id, bookmarkRefresh])

  async function toggleMomentBookmark(index) {
    if (!canBookmark || bookmarksLoading || bookmarkSavingIndex !== null) return
    const next = !bookmarkedIndexes.includes(index)
    setBookmarkSavingIndex(index)
    setBookmarksError('')
    const result = await updateClassMemoryBookmark(memory.id, index, next)
    if (result.ok) setBookmarkedIndexes(result.indexes)
    else setBookmarksError(result.error)
    setBookmarkSavingIndex(null)
  }

  function jumpToMoment(index) {
    if (!Number.isInteger(index) || index < 0 || index >= trace.length) return
    setActiveMoment(index)
    setViewMode('showcase')
    window.requestAnimationFrame(() => {
      document.getElementById('memory-showcase')?.scrollIntoView({
        behavior: 'smooth', block: 'start',
      })
    })
  }

  const classTitle = classItem?.title || classItem?.name || 'Class'
  const classSubject = classItem?.subject || 'Class memory'
  const classHomePath = teacherView
    ? '/classes/' + classId
    : '/student/classes/' + classId
  const memoryIndexPath = teacherView
    ? classHomePath + '/memories'
    : '/student/classes/' + classId + '/notebook'
  const memoryPath = (memoryId) =>
    teacherView
      ? '/classes/' + classId + '/memory/' + memoryId
      : '/student/classes/' + classId + '/memory/' + memoryId

  const lessonTitle = getReadableMemoryTitle(memory, classSubject)
  const originalLessonTitle = getMemoryDisplayTitle(memory, classSubject)
  const reuseRequest = teacherView ? buildLessonReuseRequest(memory, classId) : null
  const teachingMode = memory?.teachingMode ? getTeachingMode(memory.teachingMode) : null
  const adjacent = memory ? getAdjacentClassMemories(classId, memory.id) : { newer: null, older: null }

  useEffect(() => {
    if (viewMode !== 'showcase' || !trace.length) return undefined
    function handleKeyDown(e) {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      if (e.key === 'ArrowLeft') {
        setActiveMoment((c) => Math.max(0, c - 1))
      } else if (e.key === 'ArrowRight') {
        setActiveMoment((c) => Math.min(trace.length - 1, c + 1))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [viewMode, trace.length])

  useEffect(() => {
    if (viewMode !== 'timeline' || !trace.length || typeof IntersectionObserver === 'undefined') return undefined

    const nodes = trace
      .map((_, index) => document.getElementById('memory-moment-' + index))
      .filter(Boolean)

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => Math.abs(a.boundingClientRect.top - 170) - Math.abs(b.boundingClientRect.top - 170))

        if (!visible.length) return
        setActiveMoment(Number(visible[0].target.dataset.memoryIndex || 0))
      },
      {
        rootMargin: '-145px 0px -58% 0px',
        threshold: [0, 0.15, 0.4],
      },
    )

    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [viewMode, trace.length])

  if (classItem?.serverBacked && !memory && loading) {
    return (
      <WorkspaceShell mode="study" label="Class memory">
        <main role="status" className="app-page-enter ui-container-reading ui-page">
          <div className="rounded-[16px] border border-line bg-white px-5 py-10 text-center shadow-panel">
            <NotebookTabs size={25} className="mx-auto text-brand" aria-hidden="true" />
            <h1 className="mt-3 text-[18px] font-semibold text-ink">Opening your saved lesson…</h1>
            <p className="mt-2 text-[13px] text-muted">Loading the materials, writing and teaching moments.</p>
          </div>
        </main>
      </WorkspaceShell>
    )
  }

  if (!classItem || !memory) {
    return (
      <WorkspaceShell mode="study" label="Class memory">
        <main className="app-page-enter ui-container-reading ui-page text-center">
          <NotebookTabs size={25} strokeWidth={1.7} className="mx-auto text-muted" />
          <h1 className="mt-3 ui-section-title text-ink">Class memory not available</h1>
          <p className="mx-auto mt-1.5 max-w-[430px] ui-body-sm text-muted">
            {loadError || (teacherView
              ? 'This Class Memory may have been removed or is no longer available for this class.'
              : 'This classroom copy may have been removed or may not belong to one of your learning classes.')}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {classItem?.serverBacked ? (
              <button type="button" onClick={retryLoading}
                className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-ink hover:bg-subtle">
                <RefreshCw size={15} aria-hidden="true" /> Retry loading
              </button>
            ) : null}
            <Link
              to={classItem ? memoryIndexPath : '/app'}
              className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
            >
              {teacherView ? 'All past lessons' : 'Return to class'}
            </Link>
          </div>
        </main>
      </WorkspaceShell>
    )
  }

  return (
    <WorkspaceShell mode="study" label="Class memory">
      <main className="app-page-enter ui-container-standard ui-page">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2 ui-meta text-muted">
            <Link
              to={classHomePath}
              className="focus-ring max-w-[240px] truncate rounded-[6px] font-medium hover:text-brand"
            >
              {classTitle}
            </Link>
            <span className="text-[#C2C8D0]">/</span>
            <Link to={memoryIndexPath} className="focus-ring rounded-[6px] font-medium hover:text-brand">
              {teacherView ? 'Past lessons' : 'Class Notebook'}
            </Link>
            <span className="text-[#C2C8D0]">/</span>
            <span className="font-medium text-[#42516A]">Class memory</span>
          </div>

          <Link
            to={memoryIndexPath}
            className="focus-ring inline-flex w-fit shrink-0 items-center gap-1.5 rounded-[7px] px-1 py-1 ui-label font-semibold text-brand hover:underline"
          >
            {teacherView ? <ArrowLeft size={14} strokeWidth={1.8} /> : <CalendarDays size={14} strokeWidth={1.8} />}
            {teacherView ? 'All past lessons' : 'All class days'}
          </Link>
        </div>

        <header className="mt-5 rounded-[18px] border border-line bg-white p-5 shadow-panel sm:p-7">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand">
            {teacherView ? 'Saved teaching session' : 'Class Memory'}
          </p>
          <h1 className="mt-2 max-w-[860px] break-words text-[24px] font-semibold leading-[1.24] tracking-[-0.035em] text-ink sm:text-[30px]">
            {lessonTitle}
          </h1>
          {originalLessonTitle !== lessonTitle ? (
            <p className="mt-1 break-all text-[11px] text-muted" title={originalLessonTitle}>
              Original material: {originalLessonTitle}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 ui-meta font-medium text-[#526077]">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays size={13.5} strokeWidth={1.8} className="text-muted" />
              {formatSessionDate(memory.endedAt)}
            </span>
            <span className="text-[#C2C8D0]" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Clock3 size={13.5} strokeWidth={1.8} className="text-muted" />
              {formatDuration(memory.durationSeconds)}
            </span>
            <span className="text-[#C2C8D0]" aria-hidden="true">·</span>
            <span>{trace.length} teaching {trace.length === 1 ? 'moment' : 'moments'}</span>
            {teachingMode ? (
              <>
                <span className="text-[#C2C8D0]" aria-hidden="true">·</span>
                <span>{teachingMode.shortLabel}</span>
              </>
            ) : null}
          </div>

          <p className="mt-1.5 max-w-[720px] ui-meta leading-5 text-muted">
            {teacherView
              ? 'Review the material pages, annotations, and whiteboard moments you saved during this lesson. You can return here at any time.'
              : 'Materials, teacher marks, and board work preserved in the order they were taught.'}
          </p>
          {reuseRequest ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Link
                to={'/classes/' + classId + '/start'}
                state={{ lessonReuse: reuseRequest }}
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
              >
                <Repeat2 size={15} aria-hidden="true" />
                Teach again with these materials
              </Link>
              <span className="text-[12px] text-muted">
                Starts a new lesson. Previous writing and Class Memory stay separate.
              </span>
              {memory.serverBacked ? (
                <ReuseLessonAcrossClasses sourceClassId={classId} memoryId={memory.id} />
              ) : null}
            </div>
          ) : null}
        </header>

        {trace.length ? (
          <>
            {canBookmark && bookmarkedIndexes.length > 0 ? (
              <div aria-label="Your bookmarked moments"
                className="mt-4 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 inline-flex items-center gap-1 text-[12px] font-semibold text-muted">
                  <Star size={13} fill="currentColor" aria-hidden="true" /> Bookmarks
                </span>
                {bookmarkedIndexes
                  .filter((index) => index < trace.length)
                  .map((index) => (
                    <button key={index} type="button" onClick={() => jumpToMoment(index)}
                      className="focus-ring inline-flex max-w-[220px] items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-[12px] font-medium text-[#475467] hover:border-brand/30 hover:bg-brand-soft"
                      aria-label={'Jump to bookmarked moment ' + (index + 1)}>
                      <span className="font-bold text-brand">{index + 1}</span>
                      <span className="truncate">
                        {trace[index].kind === 'whiteboard'
                          ? trace[index].boardName || 'Whiteboard'
                          : trace[index].resourceName || 'Class resource'}
                      </span>
                    </button>
                  ))}
              </div>
            ) : null}
            {canBookmark && bookmarksError ? (
              <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-danger">
                <span>{bookmarksError}</span>
                <button type="button" onClick={() => setBookmarkRefresh((n) => n + 1)}
                  className="focus-ring rounded-[6px] border border-danger/30 px-2 py-1 font-semibold">
                  Reload bookmarks
                </button>
              </div>
            ) : null}
            {trace.length > 1 ? (
              <div className="sticky top-[60px] z-30 -mx-1 border-b border-line bg-surface/95 px-2 py-2.5 backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
                    <span className="hidden shrink-0 pr-1 ui-meta font-semibold text-muted sm:inline">
                      Lesson flow
                    </span>
                    {trace.map((entry, index) => {
                      const active = activeMoment === index
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => setActiveMoment(index)}
                          aria-current={active ? 'step' : undefined}
                          className={
                            'focus-ring flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors ' +
                            (active
                              ? 'bg-brand text-white shadow-xs'
                              : 'text-[#475467] hover:bg-subtle hover:text-ink')
                          }
                        >
                          <span
                            className={
                              'grid h-4 w-4 place-items-center rounded-full text-[10px] font-bold ' +
                              (active ? 'bg-white/20 text-white' : 'bg-[#E4E7EC] text-muted')
                            }
                          >
                            {index + 1}
                          </span>
                          <span>{memoryFlowLabel(entry, index, trace)}</span>
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex shrink-0 items-center gap-1 rounded-[8px] border border-line bg-subtle p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode('showcase')}
                      className={
                        'focus-ring flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-[11.5px] font-semibold transition-all ' +
                        (viewMode === 'showcase' ? 'bg-white text-ink shadow-xs' : 'text-muted hover:text-ink')
                      }
                    >
                      <Layers size={13} strokeWidth={2} />
                      Showcase
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('timeline')}
                      className={
                        'focus-ring flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-[11.5px] font-semibold transition-all ' +
                        (viewMode === 'timeline' ? 'bg-white text-ink shadow-xs' : 'text-muted hover:text-ink')
                      }
                    >
                      <List size={13} strokeWidth={2} />
                      Timeline
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {viewMode === 'showcase' ? (
              (() => {
                const entry = trace[activeMoment] || trace[0]
                const previous = trace[activeMoment - 1]
                const transition = memoryTransitionLabel(entry, previous, activeMoment, trace)
                const isBoard = entry.kind === 'whiteboard'
                const Icon = isBoard
                  ? NotebookTabs
                  : entry.resourceKind === 'slides'
                    ? Presentation
                    : FileText

                const board = isBoard
                  ? (memory.whiteboards || []).find((item) => item.id === entry.boardId)
                  : null

                const artifact = !isBoard
                  ? (memory.resourceArtifacts || []).find(
                      (item) =>
                        item.momentId === entry.id ||
                        (!item.momentId &&
                          item.resourceId === entry.resourceId &&
                          item.page === entry.page),
                    )
                  : null

                const marks = artifact?.strokes?.length || 0
                const contextSnapshot = artifact ? resolveTeachingContextSnapshot(artifact) : null
                const placeholderPreview =
                  contextSnapshot?.format === 'resource-placeholder' &&
                  !isServerResourceId(entry.resourceId)

                return (
                  <section id="memory-showcase" className="scroll-mt-[88px] mt-5 rounded-[16px] border border-line bg-white p-4 shadow-sm sm:p-6">
                    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-soft text-brand">
                            <Icon size={14} strokeWidth={1.8} />
                          </span>
                          <span className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-semibold text-muted">
                            Moment {activeMoment + 1} of {trace.length}
                          </span>
                          {memoryMomentTimeLabel(entry) ? (
                            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
                              {memoryMomentTimeLabel(entry)} into class
                            </span>
                          ) : null}
                        </div>
                        <h2 className="mt-1.5 break-words text-[18px] font-semibold text-ink sm:text-[20px]">
                          {isBoard ? (entry.boardName || 'Whiteboard') : entry.resourceName}
                        </h2>
                        {memoryMomentCaptureLabel(entry) ? (
                          <p className="mt-1 text-[11px] font-medium text-muted">{memoryMomentCaptureLabel(entry)}</p>
                        ) : null}
                        {transition ? (
                          <p className="mt-0.5 text-[12.5px] font-medium text-brand">
                            {transition}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canBookmark ? (
                          <button type="button" onClick={() => toggleMomentBookmark(activeMoment)}
                            disabled={bookmarksLoading || bookmarkSavingIndex !== null}
                            aria-pressed={bookmarkedIndexes.includes(activeMoment)}
                            aria-label={bookmarkedIndexes.includes(activeMoment) ? 'Remove moment bookmark' : 'Bookmark this moment'}
                            className="focus-ring inline-flex h-8 items-center gap-1 rounded-[7px] border border-line px-2.5 text-[12px] font-medium text-ink hover:bg-subtle disabled:opacity-50">
                            <Star size={14}
                              fill={bookmarkedIndexes.includes(activeMoment) ? 'currentColor' : 'none'}
                              className={bookmarkedIndexes.includes(activeMoment) ? 'text-attention' : ''} />
                            {bookmarkedIndexes.includes(activeMoment) ? 'Bookmarked' : 'Bookmark'}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setActiveMoment((curr) => Math.max(0, curr - 1))}
                          disabled={activeMoment === 0}
                          className="focus-ring inline-flex h-8 items-center gap-1 rounded-[7px] border border-line px-2.5 text-[12px] font-medium text-ink hover:bg-subtle disabled:opacity-40"
                          aria-label="Previous teaching moment"
                        >
                          <ChevronLeft size={14} />
                          Prev
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveMoment((curr) => Math.min(trace.length - 1, curr + 1))}
                          disabled={activeMoment === trace.length - 1}
                          className="focus-ring inline-flex h-8 items-center gap-1 rounded-[7px] border border-line px-2.5 text-[12px] font-medium text-ink hover:bg-subtle disabled:opacity-40"
                          aria-label="Next teaching moment"
                        >
                          Next
                          <ChevronRight size={14} />
                        </button>
                        {!teacherView && !isBoard ? (
                          <Link
                            to={
                              '/student/resources/' +
                              entry.resourceId +
                              '?session=' +
                              memory.id +
                              '&class=' +
                              classId +
                              '&page=' +
                              (entry.page || 1)
                            }
                            className="focus-ring inline-flex h-8 items-center gap-1 rounded-[7px] bg-brand px-3 text-[12px] font-medium text-white hover:bg-brand-strong"
                          >
                            Focus view
                            <ArrowRight size={13} strokeWidth={1.8} />
                          </Link>
                        ) : null}
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-[12px] border border-line bg-[#F1F4F8] p-2 sm:p-3">
                      {isBoard ? (
                        <MemoryWhiteboard
                          board={{
                            ...(board || { id: entry.boardId, strokes: [] }),
                            strokes: entry.strokes || board?.strokes || [],
                            backgroundStyle: entry.backgroundStyle || board?.backgroundStyle || 'grid',
                            name: entry.boardName || board?.name || 'Whiteboard',
                          }}
                        />
                      ) : artifact ? (
                        <TeachingContextSurface artifact={artifact} reading />
                      ) : (
                        <div className="rounded-row border border-dashed border-line bg-white px-4 py-8 text-center">
                          <p className="ui-label text-ink">Class context unavailable</p>
                          <p className="mt-1 ui-meta text-muted">
                            This teaching moment came from an older Class Memory format.
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between text-[11.5px] text-muted">
                      <span>
                        {marks && !placeholderPreview
                          ? 'Teacher marks & writing preserved on this view.'
                          : 'Shown live in class.'}
                      </span>
                      <span className="hidden sm:inline">
                        Tip: Use Left and Right arrow keys to flip between moments
                      </span>
                    </div>
                  </section>
                )
              })()
            ) : (
              <div className="mt-6">
                {trace.map((entry, index) => {
                  const previous = trace[index - 1]
                  const transition = memoryTransitionLabel(entry, previous, index, trace)
                  const active = activeMoment === index
                  const isBoard = entry.kind === 'whiteboard'
                  const Icon = isBoard
                    ? NotebookTabs
                    : entry.resourceKind === 'slides'
                      ? Presentation
                      : FileText

                  const board = isBoard
                    ? (memory.whiteboards || []).find((item) => item.id === entry.boardId)
                    : null

                  const artifact = !isBoard
                    ? (memory.resourceArtifacts || []).find(
                        (item) =>
                          item.momentId === entry.id ||
                          (!item.momentId &&
                            item.resourceId === entry.resourceId &&
                            item.page === entry.page),
                      )
                    : null

                  const marks = artifact?.strokes?.length || 0
                  const contextSnapshot = artifact ? resolveTeachingContextSnapshot(artifact) : null
                  const placeholderPreview =
                    contextSnapshot?.format === 'resource-placeholder' &&
                    !isServerResourceId(entry.resourceId)

                  return (
                    <section
                      id={'memory-moment-' + index}
                      data-memory-index={index}
                      key={entry.id}
                      className="scroll-mt-[138px]"
                    >
                      <div className="grid grid-cols-[34px_minmax(0,1fr)] gap-3 sm:grid-cols-[42px_minmax(0,1fr)] sm:gap-4">
                        <div className="relative flex justify-center">
                          {index < trace.length - 1 ? (
                            <span
                              className="absolute bottom-[-2px] top-9 w-px bg-[#DCE3EA]"
                              aria-hidden="true"
                            />
                          ) : null}
                          <span
                            className={
                              'relative z-10 grid h-8 w-8 place-items-center rounded-full border transition-colors ' +
                              (active
                                ? 'border-brand/25 bg-brand text-white'
                                : isBoard
                                  ? 'border-secondary/20 bg-secondary-soft text-secondary'
                                  : 'border-brand/15 bg-brand-soft text-brand')
                            }
                          >
                            <Icon size={14.5} strokeWidth={1.8} aria-hidden="true" />
                          </span>
                        </div>

                        <div className={index < trace.length - 1 ? 'pb-9' : ''}>
                          {transition ? (
                            <p className="mb-2 ui-meta font-semibold text-[#667085]">
                              {transition}
                            </p>
                          ) : null}
                          {canBookmark ? (
                            <button type="button" onClick={() => toggleMomentBookmark(index)}
                              disabled={bookmarksLoading || bookmarkSavingIndex !== null}
                              aria-pressed={bookmarkedIndexes.includes(index)}
                              aria-label={bookmarkedIndexes.includes(index)
                                ? 'Remove bookmark from moment ' + (index + 1)
                                : 'Bookmark moment ' + (index + 1)}
                              className="focus-ring mb-2 inline-flex items-center gap-1.5 rounded-[6px] border border-line px-2 py-1 text-[11px] font-semibold text-[#475467] hover:bg-subtle disabled:opacity-50">
                              <Star size={13}
                                fill={bookmarkedIndexes.includes(index) ? 'currentColor' : 'none'}
                                className={bookmarkedIndexes.includes(index) ? 'text-attention' : ''} />
                              {bookmarkedIndexes.includes(index) ? 'Bookmarked' : 'Bookmark moment'}
                            </button>
                          ) : null}
                          {(memoryMomentTimeLabel(entry) || memoryMomentCaptureLabel(entry)) ? (
                            <p className="mb-2 text-[11px] font-medium text-muted">
                              {memoryMomentTimeLabel(entry) ? memoryMomentTimeLabel(entry) + ' into class' : ''}
                              {memoryMomentTimeLabel(entry) && memoryMomentCaptureLabel(entry) ? ' · ' : ''}
                              {memoryMomentCaptureLabel(entry)}
                            </p>
                          ) : null}

                          {isBoard ? (
                            <MemoryWhiteboard
                              board={{
                                ...(board || { id: entry.boardId, strokes: [] }),
                                strokes: entry.strokes || board?.strokes || [],
                                backgroundStyle: entry.backgroundStyle || board?.backgroundStyle || 'grid',
                                name: entry.boardName || board?.name || 'Whiteboard',
                              }}
                            />
                          ) : (
                            <>
                              <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                                <div className="min-w-0">
                                  <h2 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">
                                    {entry.resourceName}
                                  </h2>
                                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 ui-meta text-muted">
                                    <span>{memoryPositionLabel(entry)}</span>
                                    <span className="text-[#C2C8D0]" aria-hidden="true">·</span>
                                    <span>
                                      {marks ? 'teacher writing' : 'shown in class'}
                                    </span>
                                  </p>
                                </div>

                                {!teacherView ? (
                                  <Link
                                    to={
                                      '/student/resources/' +
                                      entry.resourceId +
                                      '?session=' +
                                      memory.id +
                                      '&class=' +
                                      classId +
                                      '&page=' +
                                      (entry.page || 1)
                                    }
                                    className="focus-ring inline-flex w-fit shrink-0 items-center gap-1.5 rounded-[6px] ui-label font-semibold text-brand hover:underline"
                                  >
                                    Focus view
                                    <ArrowRight size={14} strokeWidth={1.8} />
                                  </Link>
                                ) : null}
                              </div>

                              <div className="rounded-[13px] border border-line bg-[#F1F4F8] p-2.5 sm:p-3.5">
                                {artifact ? (
                                  <TeachingContextSurface artifact={artifact} reading />
                                ) : (
                                  <div className="rounded-row border border-dashed border-line bg-white px-4 py-8 text-center">
                                    <p className="ui-label text-ink">Class context unavailable</p>
                                    <p className="mt-1 ui-meta text-muted">
                                      This teaching moment came from an older Class Memory format.
                                    </p>
                                  </div>
                                )}
                              </div>

                              {marks && !placeholderPreview ? (
                                <p className="mt-2 px-1 ui-meta leading-5 text-muted">
                                  Teacher writing is preserved on this captured position.
                                </p>
                              ) : null}
                            </>
                          )}
                        </div>
                      </div>
                    </section>
                  )
                })}
              </div>
            )}
          </>
        ) : (
          <section className="mt-5 rounded-[16px] border border-dashed border-line bg-white px-5 py-11 text-center">
            <NotebookTabs size={24} strokeWidth={1.7} className="mx-auto text-muted" />
            <h2 className="mt-3 ui-panel-title text-ink">No preserved teaching moments</h2>
            <p className="mx-auto mt-1.5 max-w-[430px] ui-body-sm text-muted">
              This class memory does not contain material or board work that can be replayed.
            </p>
          </section>
        )}

        {(adjacent.newer || adjacent.older) ? (
          <nav
            className="mt-8 flex items-center justify-between gap-4 border-t border-line pt-4"
            aria-label="Class days"
          >
            {adjacent.older ? (
              <Link
                to={memoryPath(adjacent.older.id)}
                className="focus-ring group min-w-0 rounded-[7px] py-1 text-left"
              >
                <span className="flex items-center gap-1.5 ui-meta font-semibold text-muted group-hover:text-brand">
                  <ArrowLeft size={13.5} strokeWidth={1.8} />
                  Previous memory
                </span>
                <span className="mt-0.5 block max-w-[320px] truncate ui-label font-semibold text-ink group-hover:text-brand">
                  {getReadableMemoryTitle(adjacent.older, classSubject)}
                </span>
                <span className="mt-0.5 block ui-meta text-muted">
                  {formatSessionDate(adjacent.older.endedAt)}
                </span>
              </Link>
            ) : <span />}

            {adjacent.newer ? (
              <Link
                to={memoryPath(adjacent.newer.id)}
                className="focus-ring group min-w-0 rounded-[7px] py-1 text-right"
              >
                <span className="flex items-center justify-end gap-1.5 ui-meta font-semibold text-muted group-hover:text-brand">
                  Next memory
                  <ArrowRight size={13.5} strokeWidth={1.8} />
                </span>
                <span className="mt-0.5 block max-w-[320px] truncate ui-label font-semibold text-ink group-hover:text-brand">
                  {getReadableMemoryTitle(adjacent.newer, classSubject)}
                </span>
                <span className="mt-0.5 block ui-meta text-muted">
                  {formatSessionDate(adjacent.newer.endedAt)}
                </span>
              </Link>
            ) : <span />}
          </nav>
        ) : null}
      </main>
    </WorkspaceShell>
  )
}

export default ClassMemoryPage
