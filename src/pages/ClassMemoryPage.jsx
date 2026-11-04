import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  Clock3,
  FileText,
  Layers,
  List,
  NotebookTabs,
  PencilLine,
  Presentation,
  Repeat2,
  RefreshCw,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { Skeleton } from '../components/SkeletonLoaders'
import { MemoryWhiteboard } from '../components/ClassMemoryCanvas'
import { ReuseLessonAcrossClasses } from '../components/ReuseLessonAcrossClasses'
import { TeachingContextSurface } from '../components/TeachingContextSurface'
import StudentClassMemoryView from '../components/StudentClassMemoryView'
import { resolveTeachingContextSnapshot } from '../lib/classMemoryContext'
import {
  memoryFlowLabel,
  lastTeachingPositionLabel,
  memoryWrittenMomentIndices,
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
import { fetchServerMemory } from '../lib/teachingApi'
import {
  listTeacherMemoryBookmarks,
  saveTeacherMemoryBookmark,
  removeTeacherMemoryBookmark,
} from '../lib/memoryBookmarksApi'
import { getTeachingMode } from '../lib/teachingSessionMode'
import { buildLessonReuseRequest } from '../lib/lessonReuse'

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
  const [loading, setLoading] = useState(Boolean(classItem?.serverBacked))
  const [loadError, setLoadError] = useState('')
  const [verifiedMemoryKey, setVerifiedMemoryKey] = useState('')
  // Use the exact memory Django just authorized, not a second lookup through
  // browser storage. Persisting a snapshot is best-effort and may fail (quota,
  // privacy mode or a concurrent write) even when the API response is valid.
  const [verifiedServerMemory, setVerifiedServerMemory] = useState(null)
  const memoryKey = classId + ':' + sessionId
  // Async bookmark writes may settle after React Router switches to another
  // lesson without remounting this component. Never apply their stale result.
  const currentMemoryKeyRef = useRef(memoryKey)
  currentMemoryKeyRef.current = memoryKey

  useEffect(() => {
    if (!classItem?.serverBacked) return undefined
    let active = true
    const unsubscribe = subscribeToClassMemories(() => {
      if (active) setMemoryRevision((value) => value + 1)
    })
    setLoading(true)
    setLoadError('')
    setVerifiedMemoryKey('')
    setVerifiedServerMemory(null)

    async function verifySavedMemory() {
      // Existing browser snapshots do not prove permission to read this
      // lesson. Confirm the exact class + memory ID from Django first.
<<<<<<< HEAD
      const list = await hydrateClassMemories(classId)
      let authorizedMemory = list.ok ? list.memories?.find((item) =>
        item.id === sessionId && item.classId === classId) : null
      let detail = null
      if (!authorizedMemory && list.ok) {
        detail = await fetchServerMemory(sessionId)
        if (detail?.ok && detail.memory?.id === sessionId &&
            detail.memory?.classId === classId) {
          authorizedMemory = detail.memory
        }
      }
      if (!active) return
      setVerifiedServerMemory(authorizedMemory || null)
      setVerifiedMemoryKey(authorizedMemory ? memoryKey : '')
      setLoadError(authorizedMemory ? '' : detail?.error || list.error ||
=======
      // Verify the exact saved lesson directly. Fetching every historical
      // snapshot first scales linearly with class age and can fail under a
      // slow network before the authorized detail is ever requested.
      const detail = await fetchServerMemory(sessionId)
      const authorizedMemory = detail?.ok && detail.memory?.id === sessionId &&
        detail.memory?.classId === classId ? detail.memory : null
      if (!active) return
      setVerifiedServerMemory(authorizedMemory || null)
      setVerifiedMemoryKey(authorizedMemory ? memoryKey : '')
      setLoadError(authorizedMemory ? '' : detail?.error ||
>>>>>>> 130c2c3ee6e57e1c331f40228ea3d90cff0264d1
        'This saved lesson is not accessible from your account.')
      setLoading(false)
    }
    void verifySavedMemory()
    return () => {
      active = false
      unsubscribe()
    }
  }, [classId, sessionId, classItem?.serverBacked, memoryKey])

  async function retryLoading() {
    setLoading(true)
    setLoadError('')
    setVerifiedMemoryKey('')
    setVerifiedServerMemory(null)
<<<<<<< HEAD
    const list = await hydrateClassMemories(classId)
    let authorizedMemory = list.ok ? list.memories?.find((item) =>
      item.id === sessionId && item.classId === classId) : null
    let detail = null
    if (!authorizedMemory && list.ok) {
      detail = await fetchServerMemory(sessionId)
      if (detail?.ok && detail.memory?.id === sessionId &&
          detail.memory?.classId === classId) {
        authorizedMemory = detail.memory
      }
    }
=======
    const detail = await fetchServerMemory(sessionId)
    const authorizedMemory = detail?.ok && detail.memory?.id === sessionId &&
      detail.memory?.classId === classId ? detail.memory : null
>>>>>>> 130c2c3ee6e57e1c331f40228ea3d90cff0264d1
    // A retry can finish after route navigation. Its response must not
    // authorize a different saved lesson in this mounted component.
    if (currentMemoryKeyRef.current !== memoryKey) return
    setVerifiedServerMemory(authorizedMemory || null)
    setVerifiedMemoryKey(authorizedMemory ? memoryKey : '')
<<<<<<< HEAD
    setLoadError(authorizedMemory ? '' : detail?.error || list.error ||
=======
    setLoadError(authorizedMemory ? '' : detail?.error ||
>>>>>>> 130c2c3ee6e57e1c331f40228ea3d90cff0264d1
      'This saved lesson is not accessible from your account.')
    setLoading(false)
  }

  const memory = classItem?.serverBacked && verifiedMemoryKey !== memoryKey
    ? null : classItem?.serverBacked ? verifiedServerMemory : getClassMemory(classId, sessionId)
  const trace = getMemoryTraceItems(memory)
  const [activeMoment, setActiveMoment] = useState(0)
  const [viewMode, setViewMode] = useState('showcase')
  const [topicBookmarks, setTopicBookmarks] = useState([])
  const [topicLabel, setTopicLabel] = useState('')
  const [bookmarkError, setBookmarkError] = useState('')
  const [bookmarkLoading, setBookmarkLoading] = useState(false)
  const [bookmarkBusy, setBookmarkBusy] = useState(false)

  useEffect(() => {
    // The editing draft and pending indicator belong to a particular memory,
    // not to this React component's lifetime.
    setTopicLabel('')
    setBookmarkBusy(false)
    setBookmarkLoading(false)
  }, [memoryKey])

  useEffect(() => {
    if (!teacherView || !classItem?.serverBacked || verifiedMemoryKey !== memoryKey) {
      setTopicBookmarks([])
      setBookmarkError('')
      return undefined
    }
    let active = true
    setBookmarkLoading(true)
    void listTeacherMemoryBookmarks(sessionId).then((result) => {
      if (!active) return
      setBookmarkLoading(false)
      setTopicBookmarks(result.ok ? result.bookmarks : [])
      setBookmarkError(result.ok ? '' : result.error)
    })
    return () => { active = false }
  }, [teacherView, classItem?.serverBacked, verifiedMemoryKey, memoryKey, sessionId])

  async function saveTopicMarker() {
    if (bookmarkBusy || !topicLabel.trim() || !trace.length || !memory?.serverBacked) return
    setBookmarkBusy(true)
    setBookmarkError('')
    const requestedKey = memoryKey
    const result = await saveTeacherMemoryBookmark(memory.id, activeMoment, topicLabel.trim())
    if (currentMemoryKeyRef.current !== requestedKey) return
    setBookmarkBusy(false)
    if (!result.ok) {
      setBookmarkError(result.error)
      return
    }
    setTopicBookmarks((current) => [
      ...current.filter((item) => item.moment_index !== result.bookmark.moment_index),
      result.bookmark,
    ].sort((a, b) => a.moment_index - b.moment_index))
    setTopicLabel('')
  }

  async function deleteTopicMarker(bookmark) {
    if (bookmarkBusy || !memory?.serverBacked) return
    setBookmarkBusy(true)
    setBookmarkError('')
    const requestedKey = memoryKey
    const result = await removeTeacherMemoryBookmark(memory.id, bookmark.id)
    if (currentMemoryKeyRef.current !== requestedKey) return
    setBookmarkBusy(false)
    if (result.ok) setTopicBookmarks((current) => current.filter((item) => item.id !== bookmark.id))
    else setBookmarkError(result.error)
  }

  const writtenMomentIndices = memoryWrittenMomentIndices(
    trace, memory?.resourceArtifacts || [], memory?.whiteboards || [],
  )
  function reviewNextWrittenMoment() {
    if (!writtenMomentIndices.length) return
    const next = writtenMomentIndices.find((index) => index > activeMoment)
    setActiveMoment(next ?? writtenMomentIndices[0])
    setViewMode('showcase')
  }

  // Keep keyboard movement scoped to the actual moment chips. Never hijack
  // arrow keys in search fields, document readers or other page controls.
  function handleMomentKeyboard(event) {
    const button = event.target?.closest?.('button[data-moment-index]')
    if (!button || !event.currentTarget.contains(button)) return
    const current = Number(button.dataset.momentIndex)
    if (!Number.isInteger(current) || current < 0 || current >= trace.length) return

    let next = current
    switch (event.key) {
      case 'ArrowRight': next = Math.min(current + 1, trace.length - 1); break
      case 'ArrowLeft': next = Math.max(current - 1, 0); break
      case 'Home': next = 0; break
      case 'End': next = trace.length - 1; break
      default: return
    }
    event.preventDefault()
    setActiveMoment(next)
    setViewMode('showcase')
    const buttons = event.currentTarget.querySelectorAll('button[data-moment-index]')
    buttons[next]?.focus()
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
    if (!teacherView || viewMode !== 'showcase' || !trace.length) return undefined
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
  }, [teacherView, viewMode, trace.length])

  useEffect(() => {
    if (!teacherView || viewMode !== 'timeline' || !trace.length || typeof IntersectionObserver === 'undefined') return undefined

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
  }, [teacherView, viewMode, trace.length])

  if (classItem?.serverBacked && !memory && loading) {
    return (
      <WorkspaceShell mode="study" label="Class memory">
        <main role="status" className="app-page-enter ui-container-reading ui-page">
          <div className="rounded-[16px] border border-line bg-white px-5 py-8 text-center shadow-panel">
            <NotebookTabs size={25} className="mx-auto text-brand animate-pulse" aria-hidden="true" />
            <h1 className="mt-3 text-[18px] font-semibold text-ink">Opening your saved lesson…</h1>
            <p className="mt-1.5 text-[13px] text-muted">Loading the materials, writing and teaching moments.</p>
            <div className="mx-auto mt-6 max-w-sm space-y-2.5">
              <Skeleton className="h-3.5 w-full rounded-[6px]" />
              <Skeleton className="mx-auto h-3 w-4/5 rounded-[5px]" />
              <Skeleton className="mx-auto h-3 w-3/5 rounded-[5px]" />
            </div>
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

  // Student Class Memory is the same focused, full-height reading experience
  // as a saved material. Teacher review/reuse controls remain on this page.
  if (!teacherView && trace.length) {
    return (
      <StudentClassMemoryView
        key={memory.id}
        classItem={classItem}
        classId={classId}
        memory={memory}
        trace={trace}
        lessonTitle={lessonTitle}
      />
    )
  }

  // Showcase keeps the saved page first; Timeline keeps utilities above a long moment list.
  const optionalLessonActions = teacherView && (reuseRequest || (memory?.serverBacked && trace.length > 0)) ? (
    <div className="mt-4 grid items-start gap-3 md:grid-cols-2" role="group" aria-label="Optional lesson actions">
    {reuseRequest ? (
      <details className="group rounded-[12px] border border-line bg-white px-4 py-3 shadow-xs">
        <summary className="focus-ring flex min-h-8 cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-semibold text-brand [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2"><Repeat2 size={15} aria-hidden="true" /> Reuse lesson materials</span>
          <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">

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
      </details>
    ) : null}
  {teacherView && memory?.serverBacked && trace.length ? (
    <section aria-label="Teacher moment bookmarks"
      className="rounded-[12px] border border-line bg-white px-4 py-3 shadow-xs">
      <details className="group">
        <summary className="focus-ring flex min-h-8 cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-semibold text-brand [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2"><PencilLine size={15} aria-hidden="true" /> Teaching bookmarks{topicBookmarks.length ? ' (' + topicBookmarks.length + ')' : ''}</span>
          <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 border-t border-line pt-3">
      <p className="mt-1 text-[12px] text-muted">
        Mark an explanation for your next review. These notes are private to teachers
        and never change the saved teaching record.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor="teaching-bookmark-label" className="sr-only">Bookmark topic</label>
        <input id="teaching-bookmark-label" type="text" maxLength={120}
          value={topicLabel} onChange={(event) => setTopicLabel(event.target.value)}
          placeholder={'Topic for moment ' + (activeMoment + 1)}
          className="focus-ring min-h-10 min-w-0 flex-1 rounded-[8px] border border-line bg-white px-3 text-[13px] text-ink"
        />
        <button type="button" onClick={saveTopicMarker}
          disabled={bookmarkBusy || !topicLabel.trim()}
          className="focus-ring min-h-10 rounded-[8px] bg-brand px-3 text-[12px] font-semibold text-white disabled:opacity-40">
          Save bookmark for moment {activeMoment + 1}
        </button>
      </div>
      {bookmarkError ? <p role="alert" className="mt-2 text-[12px] text-danger">{bookmarkError}</p> : null}
      {bookmarkLoading ? <p role="status" className="mt-2 text-[12px] text-muted">Loading bookmarks…</p> : null}
      {topicBookmarks.length ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Saved teaching bookmarks">
          {topicBookmarks.map((bookmark) => (
            <li key={bookmark.id} className="flex items-center gap-1 rounded-[8px] border border-line bg-subtle p-1">
              <button type="button" onClick={() => {
                setActiveMoment(bookmark.moment_index)
                setViewMode('showcase')
              }}
                className="focus-ring min-h-9 rounded-[6px] px-2 text-left text-[12px] font-medium text-brand">
                {bookmark.label} · moment {bookmark.moment_index + 1}
              </button>
              <button type="button" disabled={bookmarkBusy}
                onClick={() => deleteTopicMarker(bookmark)}
                aria-label={'Remove bookmark ' + bookmark.label}
                className="focus-ring min-h-9 rounded-[6px] px-2 text-[12px] text-muted hover:text-danger">
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
        </div>
      </details>
    </section>
  ) : null}

    </div>
  ) : null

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

        <header className="mt-3 rounded-[16px] border border-line bg-white px-4 py-4 shadow-panel sm:px-5 sm:py-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand">
            {teacherView ? 'Saved teaching session' : 'Class Memory'}
          </p>
          <h1 className="mt-1 max-w-[860px] break-words text-[22px] font-semibold leading-[1.24] tracking-[-0.035em] text-ink sm:text-[26px]">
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


          {teacherView && trace.length > 1 && lastTeachingPositionLabel(trace) ? (
            <div className="mt-2 flex flex-wrap items-center gap-3 rounded-[9px] bg-subtle px-3 py-2">
              <p className="min-w-0 flex-1 break-words text-[12px] font-medium text-ink">
                Last taught: {lastTeachingPositionLabel(trace)}
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveMoment(trace.length - 1)
                  setViewMode('showcase')
                }}
                className="focus-ring inline-flex min-h-9 shrink-0 items-center rounded-[8px] border border-line bg-white px-3 text-[12px] font-semibold text-brand hover:bg-brand-soft"
              >
                View final taught moment
              </button>
            </div>
          ) : null}

        </header>


        {viewMode === 'timeline' ? optionalLessonActions : null}

        {trace.length ? (
          <>
            {trace.length > 1 ? (
              <div className="my-4 rounded-[12px] border border-line bg-surface px-3 py-2.5 shadow-xs">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div role="group" aria-label="Teaching moments in chronological order"
                    aria-describedby="memory-moment-keyboard-help"
                    onKeyDown={handleMomentKeyboard}
                    className="no-scrollbar flex min-w-0 w-full flex-1 items-center gap-1.5 overflow-x-auto py-1 sm:w-auto">
                    <span className="hidden shrink-0 pr-1 ui-meta font-semibold text-muted sm:inline">
                      Lesson flow
                    </span>
                    <span id="memory-moment-keyboard-help" className="sr-only">
                      Use Left and Right arrow keys to move between teaching moments. Home goes to the first moment and End to the last.
                    </span>
                    {trace.map((entry, index) => {
                      const active = activeMoment === index
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          data-moment-index={index}
                          onClick={() => {
                            setActiveMoment(index)
                            setViewMode('showcase')
                          }}
                          aria-current={active ? 'step' : undefined}
                          aria-label={'Moment ' + (index + 1) + ' of ' + trace.length + ': ' + memoryFlowLabel(entry, index, trace)}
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

                  <div className="flex flex-wrap items-center gap-2">
                  {teacherView && writtenMomentIndices.length ? (
                    <button type="button" onClick={reviewNextWrittenMoment}
                      title="Jump through saved moments with teacher writing"
                      className="focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-[8px] border border-brand/30 bg-brand-soft px-2.5 py-1 text-[11.5px] font-semibold text-brand hover:bg-brand-soft/70">
                      <PencilLine size={13} aria-hidden="true" />
                      {writtenMomentIndices.includes(activeMoment) ? 'Next written moment' : 'Review teacher writing'}
                      <span className="opacity-75">({writtenMomentIndices.length})</span>
                    </button>
                  ) : null}
                  <div className="flex shrink-0 items-center gap-1 rounded-[8px] border border-line bg-subtle p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode('showcase')}
                      aria-pressed={viewMode === 'showcase'}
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
                      aria-pressed={viewMode === 'timeline'}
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
                  <section aria-label="Saved teaching content" className="mt-3 rounded-[16px] border border-line bg-white p-4 shadow-sm sm:p-6">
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

                      <div className="flex items-center gap-2">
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

        {viewMode !== 'timeline' ? optionalLessonActions : null}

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
