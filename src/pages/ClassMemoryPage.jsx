import FeedbackToast from '../components/FeedbackToast'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, NotebookTabs, PencilLine, Repeat2, RefreshCw } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { Skeleton } from '../components/SkeletonLoaders'
import { ReuseLessonAcrossClasses } from '../components/ReuseLessonAcrossClasses'
import StudentClassMemoryView from '../components/StudentClassMemoryView'
import { getStudentClass } from '../data/studentExperience'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import {
  getAdjacentClassMemories,
  getClassMemory,
  getReadableMemoryTitle,
  getMemoryTraceItems,
  subscribeToClassMemories,
} from '../lib/localSessions'
import { fetchServerMemory } from '../lib/teachingApi'
import { fetchResourcePreview } from '../lib/resourcePreviewApi'
import { createInstitutionRequestScope, institutionAccessRequiresRecheck } from '../lib/institutionRequestScope'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import {
  listTeacherMemoryBookmarks,
  saveTeacherMemoryBookmark,
  removeTeacherMemoryBookmark,
} from '../lib/memoryBookmarksApi'
import { buildLessonReuseRequest } from '../lib/lessonReuse'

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

function ClassMemoryPage({ audience = 'student', authRevision }) {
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
  const [verificationRevision, setVerificationRevision] = useState(0)
  const scopeRef = useRef(null)

  const isCurrentScope = useCallback(scope => Boolean(scope &&
    scopeRef.current === scope && scope.isActive(getAuthRevision(), memoryKey)), [memoryKey])

  const clearVerifiedMemory = useCallback((error = '') => {
    scopeRef.current?.invalidate()
    setVerifiedMemoryKey('')
    setVerifiedServerMemory(null)
    setLoadError(error)
    setLoading(!error)
  }, [])

  const retryLoading = useCallback(() => {
    clearVerifiedMemory()
    setVerificationRevision(value => value + 1)
  }, [clearVerifiedMemory])

  useLayoutEffect(() => {
    if (!classItem?.serverBacked) return undefined
    const scope = createInstitutionRequestScope(authRevision, memoryKey)
    scopeRef.current = scope
    const unsubscribe = subscribeToClassMemories(() => {
      if (isCurrentScope(scope)) setMemoryRevision(value => value + 1)
    })
    setLoading(true)
    setLoadError('')
    setVerifiedMemoryKey('')
    setVerifiedServerMemory(null)

    async function verifySavedMemory() {
      // Verify this exact lesson, not a second read from browser storage.
      const detail = await fetchServerMemory(sessionId)
      const authorizedMemory = detail?.ok && detail.memory?.id === sessionId &&
        detail.memory?.classId === classId ? detail.memory : null
      if (!isCurrentScope(scope)) return
      setVerifiedServerMemory(authorizedMemory || null)
      setVerifiedMemoryKey(authorizedMemory ? memoryKey : '')
      setLoadError(authorizedMemory ? '' : detail?.error ||
        'This saved lesson is not accessible from your account.')
      setLoading(false)
    }
    void verifySavedMemory()
    return () => {
      scope.invalidate()
      unsubscribe()
    }
  }, [classId, sessionId, classItem?.serverBacked, memoryKey, authRevision, verificationRevision, isCurrentScope])

  // Recheck on return to the tab, not on a continuous large-snapshot poll.
  useEffect(() => {
    if (!classItem?.serverBacked) return undefined
    const recheck = () => {
      if (document.visibilityState === 'visible') retryLoading()
    }
    document.addEventListener('visibilitychange', recheck)
    return () => document.removeEventListener('visibilitychange', recheck)
  }, [classItem?.serverBacked, retryLoading])

  const previewLoader = useCallback(async resourceId => {
    const scope = scopeRef.current
    const stale = { ok: false, error: 'Lesson access changed. Reopen the lesson.' }
    if (!isCurrentScope(scope)) return stale
    // Do not attach to an in-flight request from an invalidated verification.
    const result = await fetchResourcePreview(resourceId, { refresh: true })
    if (!isCurrentScope(scope)) return stale
    if (institutionAccessRequiresRecheck(result.status, { includeMissing: false })) {
      clearVerifiedMemory('Lesson access could not be verified. Retry to check your current permissions.')
    }
    return result
  }, [isCurrentScope, clearVerifiedMemory])

  const memory = classItem?.serverBacked && verifiedMemoryKey !== memoryKey
    ? null : classItem?.serverBacked ? verifiedServerMemory : getClassMemory(classId, sessionId)
  const trace = getMemoryTraceItems(memory).filter(entry => entry.kind === 'resource' || entry.kind === 'whiteboard')
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedMoment = searchParams.get('moment')
  const activeMoment = requestedMoment !== null && /^\d+$/.test(requestedMoment) && Number(requestedMoment) < trace.length ? Number(requestedMoment) : 0
  function setActiveMoment(index) {
    if (Number.isInteger(index) && index >= 0 && index < trace.length) setSearchParams({ moment: String(index) }, { replace: true })
  }
  const [topicBookmarks, setTopicBookmarks] = useState([])
  const [topicLabel, setTopicLabel] = useState('')
  const [bookmarkError, setBookmarkError] = useState('')
  const [bookmarkLoading, setBookmarkLoading] = useState(false)
  const [bookmarkBusy, setBookmarkBusy] = useState(false)

  useEffect(() => {
    // The editing draft and pending indicator belong to a particular memory,
    // not to this React component's lifetime.
    setTopicLabel('')
    setTopicBookmarks([])
    setBookmarkError('')
    setBookmarkBusy(false)
    setBookmarkLoading(false)
  }, [memoryKey, verificationRevision, verifiedMemoryKey])

  useEffect(() => {
    if (!teacherView || !classItem?.serverBacked || verifiedMemoryKey !== memoryKey) {
      setTopicBookmarks([])
      setBookmarkError('')
      return undefined
    }
    let active = true
    const scope = scopeRef.current
    setBookmarkLoading(true)
    void listTeacherMemoryBookmarks(sessionId).then((result) => {
      if (!active || !isCurrentScope(scope)) return
      setBookmarkLoading(false)
      setTopicBookmarks(result.ok ? result.bookmarks : [])
      setBookmarkError(result.ok ? '' : result.error)
    })
    return () => { active = false }
  }, [teacherView, classItem?.serverBacked, verifiedMemoryKey, memoryKey, sessionId, verificationRevision, isCurrentScope])

  async function saveTopicMarker() {
    if (bookmarkBusy || !topicLabel.trim() || !trace.length || !memory?.serverBacked) return
    setBookmarkBusy(true)
    setBookmarkError('')
    const scope = scopeRef.current
    if (!isCurrentScope(scope)) return
    const result = await saveTeacherMemoryBookmark(memory.id, activeMoment, topicLabel.trim())
    if (!isCurrentScope(scope)) return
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
    const scope = scopeRef.current
    if (!isCurrentScope(scope)) return
    const result = await removeTeacherMemoryBookmark(memory.id, bookmark.id)
    if (!isCurrentScope(scope)) return
    setBookmarkBusy(false)
    if (result.ok) setTopicBookmarks((current) => current.filter((item) => item.id !== bookmark.id))
    else setBookmarkError(result.error)
  }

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
  const reuseRequest = teacherView ? buildLessonReuseRequest(memory, classId) : null
  const adjacent = memory ? getAdjacentClassMemories(classId, memory.id) : { newer: null, older: null }

  if (classItem?.serverBacked && !memory && loading) {
    return (
      <WorkspaceShell mode="study" label="Class memory">
        <div role="status" className="app-page-enter ui-container-reading ui-page">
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
        </div>
      </WorkspaceShell>
    )
  }

  if (!classItem || !memory) {
    return (
      <WorkspaceShell mode="study" label="Class memory">
        <div className="app-page-enter ui-container-reading ui-page text-center">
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
        </div>
      </WorkspaceShell>
    )
  }

  const optionalLessonActions = teacherView && (reuseRequest || (memory?.serverBacked && trace.length > 0)) ? (
    <div className="grid items-start gap-3" role="group" aria-label="Optional lesson actions">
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
      {bookmarkError ? <FeedbackToast message={bookmarkError} tone="error" onDismiss={() => setBookmarkError('')} /> : null}
      {bookmarkLoading ? <p role="status" className="mt-2 text-[12px] text-muted">Loading bookmarks…</p> : null}
      {topicBookmarks.length ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Saved teaching bookmarks">
          {topicBookmarks.map((bookmark) => (
            <li key={bookmark.id} className="flex items-center gap-1 rounded-[8px] border border-line bg-subtle p-1">
              <button type="button" onClick={() => {
                setActiveMoment(bookmark.moment_index)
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

  const teacherTools = teacherView && (optionalLessonActions || adjacent.older || adjacent.newer) ? <>
    {optionalLessonActions}
    {(adjacent.older || adjacent.newer) && <nav aria-label="Class days" className="mt-4 flex flex-wrap justify-between gap-3 border-t border-line pt-3">
      {adjacent.older && <Link className="focus-ring text-[13px] font-medium text-brand" to={memoryPath(adjacent.older.id)}><ArrowLeft size={14} className="inline"/> Previous memory<span className="block text-[12px] text-muted">{getReadableMemoryTitle(adjacent.older, classSubject)} · {formatSessionDate(adjacent.older.endedAt)}</span></Link>}
      {adjacent.newer && <Link className="focus-ring text-[13px] font-medium text-brand" to={memoryPath(adjacent.newer.id)}>Next memory <ArrowRight size={14} className="inline"/><span className="block text-[12px] text-muted">{getReadableMemoryTitle(adjacent.newer, classSubject)} · {formatSessionDate(adjacent.newer.endedAt)}</span></Link>}
    </nav>}
  </> : null

  if (trace.length) return <StudentClassMemoryView
    key={memoryKey + ':' + audience}
    classItem={classItem}
    classId={classId}
    memory={memory}
    trace={trace}
    lessonTitle={lessonTitle}
    backTo={memoryIndexPath}
    backLabel={teacherView ? 'Past lessons' : 'Class notebook'}
    rememberPosition={!teacherView}
    previewLoader={classItem.serverBacked ? previewLoader : undefined}
    teacherTools={teacherTools}
  />

  return <WorkspaceShell mode="study" label="Class memory">
    <div className="app-page-enter ui-container-reading ui-page">
      <Link to={memoryIndexPath} className="focus-ring inline-flex items-center gap-2 text-brand text-[13px] font-semibold"><ArrowLeft size={16}/> {teacherView ? 'Past lessons' : 'Class notebook'}</Link>
      <h1 className="mt-4 text-[22px] font-semibold text-ink break-words">{lessonTitle}</h1>
      <p className="mt-1 text-[13px] text-muted">{formatSessionDate(memory.endedAt)}</p>
      <section className="mt-5 rounded-xl border border-line bg-white p-6 text-center">
        <NotebookTabs size={24} className="mx-auto text-muted"/>
        <h2 className="mt-3 font-semibold text-ink">No preserved teaching moments</h2>
        <p className="mt-2 text-[13px] text-muted">This saved lesson does not contain material or board work that can be replayed.</p>
      </section>
      {teacherTools}
    </div>
  </WorkspaceShell>
}

export default function AccountScopedMemory(props) {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  const { classId, sessionId } = useParams()
  return <ClassMemoryPage key={JSON.stringify([revision, classId, sessionId, props.audience || 'student'])}
    {...props} authRevision={revision}/>
}
