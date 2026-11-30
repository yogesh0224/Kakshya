import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  NotebookTabs,
  Play,
  RefreshCw,
  Search,
} from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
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
import { readStudyProgress, resumeMemoryPath, resumeMomentIndex } from '../lib/studentStudyProgress'
import {
  classMemoryDayKey as dateKey,
  classMemoryMonthKey,
  classMemoryMonthLabel,
  classMemoryCalendarDays,
  classMemoryCalendarDayLabel,
  stepClassMemoryMonth,
} from '../lib/classNotebookDates'

function dateLabel(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return 'Earlier class'
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function shortDate(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function timeLabel(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function durationLabel(seconds) {
  const minutes = Math.max(1, Math.round(Number(seconds || 0) / 60))
  return minutes + ' min'
}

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
  const [visibleMonth, setVisibleMonth] = useState('')
  const [calendarOpen, setCalendarOpen] = useState(false)
  const pickerRef = useRef(null)
  const dateButtonRef = useRef(null)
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
    if (!calendarOpen) return undefined
    function dismissOutside(event) {
      if (!pickerRef.current?.contains(event.target)) setCalendarOpen(false)
    }
    function dismissEscape(event) {
      if (event.key !== 'Escape') return
      setCalendarOpen(false)
      dateButtonRef.current?.focus()
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissEscape)
    }
  }, [calendarOpen])

  useEffect(() => {
    // A date selected for one class must never filter another class's notebook.
    setVisibleMonth('')
    setCalendarOpen(false)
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
  const incompleteMemoryCount = memories.length - playableMemories.length
  const normalizedQuery = lessonQuery.trim().toLocaleLowerCase()
  const textMatchedMemories = normalizedQuery
    ? memories.filter((memory) => [
        getReadableMemoryTitle(memory, classItem?.subject),
        dateLabel(memory.endedAt),
        shortDate(memory.endedAt),
      ].some((value) => String(value || '').toLocaleLowerCase().includes(normalizedQuery)))
    : memories
  const visibleMemories = !teacherView && selectedDay
    ? textMatchedMemories.filter((memory) => dateKey(memory.endedAt) === selectedDay)
    : textMatchedMemories

  // Only authorized, verified memories populate the calendar. Never infer
  // saved lessons from unverified browser-cache data or class schedule fixtures.
  const dayLessonCounts = new Map()
  memories.forEach((memory) => {
    const day = dateKey(memory.endedAt)
    if (day) dayLessonCounts.set(day, (dayLessonCounts.get(day) || 0) + 1)
  })
  const latestLessonDay = memories.map((memory) => dateKey(memory.endedAt)).find(Boolean) || ''
  const calendarMonth = visibleMonth ||
    classMemoryMonthKey(selectedDay) ||
    classMemoryMonthKey(latestLessonDay) ||
    classMemoryMonthKey(dateKey(new Date()))
  const calendarDays = classMemoryCalendarDays(calendarMonth)
  const totalClassDays = dayLessonCounts.size

  function setCalendarDayFilter(day) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (day) next.set('day', day)
      else next.delete('day')
      return next
    }, { replace: true })
  }

  function changeCalendarMonth(nextMonth) {
    if (!classMemoryMonthLabel(nextMonth)) return
    setVisibleMonth(nextMonth)
  }

  function chooseCalendarDay(day) {
    if (!dayLessonCounts.get(day)) return
    setVisibleMonth(classMemoryMonthKey(day))
    setCalendarDayFilter(day)
    setCalendarOpen(false)
    dateButtonRef.current?.focus()
  }
  const grouped = visibleMemories.reduce((groups, memory) => {
    const key = dateKey(memory.endedAt)
    const current = groups.find((group) => group.key === key)
    if (current) current.memories.push(memory)
    else groups.push({ key, date: memory.endedAt, memories: [memory] })
    return groups
  }, [])

  if (!classItem) return null

  const savedPosition = !teacherView ? readStudyProgress(classId) : null
  const inProgressMemory = !teacherView
    ? playableMemories.find((memory) => memory.id === savedPosition?.sessionId) : null
  const latest = !teacherView ? playableMemories[0] || null : memories[0] || null
  const featuredMemory = inProgressMemory || latest
  const featuredLink = featuredMemory && !teacherView
    ? resumeMemoryPath(classId, featuredMemory, savedPosition)
    : featuredMemory ? memoryPath(featuredMemory.id) : ''
  const totalMoments = memories.reduce(
    (sum, memory) => sum + memoryMomentCount(memory),
    0,
  )

  return (
    <WorkspaceShell mode={teacherView ? undefined : 'study'} label={teacherView ? undefined : 'Class notebook'}>
      {teacherView ? <ClassWorkspaceHeader item={classItem} /> : null}
      <main className="app-page-enter ui-container-standard ui-page">
        {!teacherView ? (
          <Link
            to={classHome}
            className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
          >
            <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>{classTitle}</span>
          </Link>
        ) : null}

        <header className={teacherView ? 'max-w-[860px]' : 'mt-2 max-w-[860px]'}>
          {teacherView ? <p className="ui-label font-semibold text-brand">Your teaching history</p> : null}
          <h1 className="mt-1 text-[25px] font-semibold tracking-[-0.035em] text-ink sm:text-[29px]">{teacherView ? 'Past lessons' : 'Class Notebook'}</h1>
          <p className="mt-1.5 max-w-[760px] ui-body text-muted">
            {teacherView
              ? 'Every completed lesson for this class, ready to revisit or reuse after you leave the teaching desk.'
              : 'Review saved lessons, teacher annotations and whiteboards, or narrow the list by date.'}
          </p>

          {memories.length ? (
            <p className="mt-2.5 ui-meta font-medium text-[#526077]">
              {totalClassDays} class {totalClassDays === 1 ? 'day' : 'days'}
              <span className="mx-2 text-[#C2C8D0]" aria-hidden="true">·</span>
              {memories.length} {memories.length === 1 ? 'memory' : 'memories'}{teacherServerHistory ? ' loaded' : ''}
              {teacherServerHistory ? (teacherPages.hasMore ? ' · older lessons available' : '') : (
                <>
                  <span className="mx-2 text-[#C2C8D0]" aria-hidden="true">·</span>
                  {totalMoments} teaching {totalMoments === 1 ? 'moment' : 'moments'}
                </>
              )}
            </p>
          ) : null}
        </header>

        {loadError ? (
          <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3">
            <p className="text-[13px] text-danger">{loadError}</p>
            <button type="button" onClick={retryLoading} className="focus-ring inline-flex items-center gap-2 text-[12px] font-semibold text-danger">
              <RefreshCw size={14} aria-hidden="true" /> Retry
            </button>
          </div>
        ) : null}
        {loading ? (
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
          <section aria-labelledby="student-notebook-lessons" className="mt-4 rounded-[12px] border border-line bg-white p-4 shadow-panel sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="student-notebook-lessons" className="text-[17px] font-semibold text-ink">Saved lessons</h2>
                <p className="mt-0.5 text-[12px] text-muted">
                  {visibleMemories.length} {visibleMemories.length === 1 ? 'lesson' : 'lessons'}{selectedDay ? ' on ' + classMemoryCalendarDayLabel(selectedDay) : ' available'}
                </p>
              </div>
              {!selectedDay && inProgressMemory ? (
                <Link to={featuredLink}
                  className="focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-brand/20 bg-brand-soft px-3 text-[12px] font-semibold text-brand hover:bg-brand-soft/70">
                  Continue where you left off · Moment {resumeMomentIndex(savedPosition, featuredMemory.id, memoryMomentCount(featuredMemory)) + 1}
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              ) : null}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label htmlFor="student-lesson-search" className="sr-only">Search saved lesson titles or dates</label>
              <div className="flex h-10 min-w-[180px] flex-1 items-center gap-2 rounded-[8px] border border-line px-3 focus-within:border-brand">
                <Search size={16} className="shrink-0 text-muted" aria-hidden="true" />
                <input id="student-lesson-search" type="search" value={lessonQuery}
                  onChange={(event) => setLessonQuery(event.target.value)}
                  placeholder="Search lesson titles or class dates"
                  className="focus-ring min-w-0 w-full bg-transparent text-[13px] text-ink placeholder:text-muted"
                />
              </div>

              <div ref={pickerRef} className="relative shrink-0">
                <button ref={dateButtonRef} type="button"
                  aria-label="Find class notes by date"
                  aria-haspopup="dialog" aria-controls="student-notebook-date-picker"
                  aria-expanded={calendarOpen}
                  onClick={() => {
                    if (!calendarOpen) setVisibleMonth(classMemoryMonthKey(selectedDay || latestLessonDay))
                    setCalendarOpen((open) => !open)
                  }}
                  className={'focus-ring inline-flex h-10 items-center gap-2 rounded-[8px] border px-3 text-[12px] font-semibold ' +
                    (selectedDay ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-white text-[#42516A] hover:bg-subtle')}
                >
                  <CalendarDays size={16} aria-hidden="true" />
                  {selectedDay
                    ? new Date(selectedDay + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
                    : 'Choose date'}
                  <ChevronDown size={14} aria-hidden="true" />
                </button>

                {calendarOpen ? (
                  <div id="student-notebook-date-picker" role="dialog"
                    aria-label="Choose class note date"
                    className="fixed left-1/2 top-[18vh] z-50 max-h-[75dvh] w-[min(320px,calc(100vw-2rem))] -translate-x-1/2 overflow-y-auto rounded-[12px] border border-line bg-white p-3 shadow-[0_16px_42px_rgba(16,24,40,0.18)] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-none sm:translate-x-0 sm:overflow-visible">
                    <div className="flex items-center justify-between gap-2">
                      <button type="button" onClick={() => changeCalendarMonth(stepClassMemoryMonth(calendarMonth, -1))}
                        aria-label="Previous month" className="focus-ring grid h-9 w-9 place-items-center rounded-[7px] hover:bg-subtle">
                        <ChevronLeft size={17} aria-hidden="true" />
                      </button>
                      <span className="text-[13px] font-semibold text-ink">{classMemoryMonthLabel(calendarMonth)}</span>
                      <button type="button" onClick={() => changeCalendarMonth(stepClassMemoryMonth(calendarMonth, 1))}
                        aria-label="Next month" className="focus-ring grid h-9 w-9 place-items-center rounded-[7px] hover:bg-subtle">
                        <ChevronRight size={17} aria-hidden="true" />
                      </button>
                    </div>
                    <label className="mt-2 flex items-center justify-end gap-2 text-[11px] text-muted">
                      Jump to month
                      <input type="month" value={calendarMonth}
                        onChange={(event) => changeCalendarMonth(event.target.value)}
                        aria-label="Jump to class-note month"
                        className="focus-ring h-8 max-w-[155px] rounded-[6px] border border-line bg-white px-2 text-[11px] text-ink" />
                    </label>

                    <div role="group" aria-label={'Saved class lessons for ' + classMemoryMonthLabel(calendarMonth)}
                      className="mt-2 grid grid-cols-7 gap-1">
                      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, index) => (
                        <span key={index} className="py-1 text-center text-[11px] font-medium text-muted">{label}</span>
                      ))}
                      {calendarDays.map((day, index) => {
                        if (!day) return <span key={'blank-' + index} aria-hidden="true" />
                        const count = dayLessonCounts.get(day) || 0
                        const active = selectedDay === day
                        return (
                          <button key={day} type="button"
                            onClick={() => chooseCalendarDay(day)}
                            disabled={!count}
                            aria-pressed={active}
                            aria-label={classMemoryCalendarDayLabel(day) + ', ' +
                              (count ? count + (count === 1 ? ' saved lesson' : ' saved lessons') : 'no saved lessons')}
                            className={'focus-ring flex h-9 flex-col items-center justify-center gap-0.5 rounded-[6px] text-[12px] font-medium ' +
                              (active ? 'bg-brand text-white' :
                                count ? 'bg-brand-soft text-brand hover:bg-brand-soft/70' :
                                  'cursor-default text-[#98A2B3]')}
                          >
                            <span>{Number(day.slice(-2))}</span>
                            {count ? <span className={'h-1 w-1 rounded-full ' + (active ? 'bg-white' : 'bg-brand')} aria-hidden="true" /> : null}
                          </button>
                        )
                      })}
                    </div>
                    <p className="mt-2 text-[11px] text-muted">Blue dates have saved lessons.</p>
                  </div>
                ) : null}
              </div>

              {selectedDay ? (
                <button type="button" onClick={() => setCalendarDayFilter('')}
                  className="focus-ring h-10 rounded-[8px] px-2 text-[12px] font-semibold text-brand hover:bg-brand-soft">
                  Clear date
                </button>
              ) : null}
            </div>

            {visibleMemories.length ? (
              <div role="region" aria-label="Saved lesson results" className="mt-4 grid gap-2 md:grid-cols-2">
                {visibleMemories.map((memory) => {
                  const count = memoryMomentCount(memory)
                  return (
                    <Link key={memory.id} to={resumeMemoryPath(classId, memory, savedPosition)}
                      className="app-row-interactive focus-ring group flex min-w-0 items-center justify-between gap-3 rounded-[9px] border border-line bg-white px-3.5 py-3 hover:border-brand/30 hover:bg-brand-soft/25">
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold text-ink group-hover:text-brand"
                          title={getReadableMemoryTitle(memory, classItem.subject)}>
                          {getReadableMemoryTitle(memory, classItem.subject)}
                        </span>
                        <span className="mt-1 block text-[11px] text-muted">
                          {dateLabel(memory.endedAt)} · {timeLabel(memory.endedAt)}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-muted">
                          {count ? count + ' teaching moments' : 'Lesson record · no replayable moments'}
                          {' · '}{durationLabel(memory.durationSeconds)}
                        </span>
                      </span>
                      <ArrowRight size={16} className="shrink-0 text-brand" aria-hidden="true" />
                    </Link>
                  )
                })}
              </div>
            ) : (
              <div role="status" className="mt-4 rounded-[9px] border border-dashed border-line px-4 py-5 text-[12px] text-muted">
                <p>No lessons found for this selection.</p>
                <button type="button" onClick={() => { setLessonQuery(''); setCalendarDayFilter('') }}
                  className="focus-ring mt-2 min-h-9 font-semibold text-brand hover:underline">
                  Clear search and date
                </button>
              </div>
            )}
          </section>
        ) : null}

        {featuredMemory && teacherView && !normalizedQuery ? (
          <section className="mt-5 overflow-hidden rounded-[16px] border border-brand/20 bg-white shadow-[0_12px_34px_rgba(16,24,40,0.07)]">
            <div className="grid gap-4 px-5 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 ui-meta">
                  <span className="rounded-full bg-brand-soft px-2.5 py-1 font-semibold text-brand">
                    {teacherView ? 'Most recent lesson' : inProgressMemory ? 'Continue where you left off' : 'Start with the latest class'}
                  </span>
                  <span className="text-muted">{shortDate(featuredMemory.endedAt)}</span>
                </div>

                <h2 className="mt-2 text-[20px] font-semibold tracking-[-0.025em] text-ink">
                  <span className="break-words">{getReadableMemoryTitle(featuredMemory, classItem.subject)}</span>
                </h2>

                {featuredMemory.summaryOnly ? (
                  <p className="mt-1.5 ui-meta text-[#526077]">
                    Open this saved lesson to see its materials, boards and handwriting.
                  </p>
                ) : (
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 ui-meta text-[#526077]">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock3 size={13} strokeWidth={1.8} />
                      {durationLabel(featuredMemory.durationSeconds)}
                    </span>
                    <span>
                      {memoryMomentCount(featuredMemory)} teaching{' '}
                      {memoryMomentCount(featuredMemory) === 1 ? 'moment' : 'moments'}
                    </span>
                    {featuredMemory.teachingMode ? (
                      <span>{getTeachingMode(featuredMemory.teachingMode).shortLabel}</span>
                    ) : null}
                  </p>
                )}

                {!teacherView && inProgressMemory ? (
                  <p className="mt-2 text-[12px] font-medium text-brand">
                    Ready at moment {resumeMomentIndex(savedPosition, featuredMemory.id, memoryMomentCount(featuredMemory)) + 1} of {memoryMomentCount(featuredMemory)} · saved on this device
                  </p>
                ) : null}

                {!featuredMemory.summaryOnly ? (
                  <div className="mt-3">
                    <FlowPreview trace={getMemoryTraceItems(featuredMemory)} />
                  </div>
                ) : null}
                {!featuredMemory.summaryOnly && teacherView && lastTeachingPositionLabel(getMemoryTraceItems(featuredMemory)) ? (
                  <p className="mt-3 max-w-full break-words text-[12px] font-medium text-[#526077]">
                    Last taught: {lastTeachingPositionLabel(getMemoryTraceItems(featuredMemory))}
                  </p>
                ) : null}
              </div>

              <Link
                to={featuredLink}
                className="ui-control ui-control-md ui-button focus-ring w-fit shrink-0 border-brand bg-brand text-white hover:bg-brand-strong"
              >
                {teacherView ? 'Review this lesson' : inProgressMemory ? 'Resume lesson' : 'Study latest lesson'}
                <ArrowRight size={15.5} strokeWidth={1.8} />
              </Link>
            </div>
          </section>
        ) : null}


        {memories.length && teacherView ? (
          <div className="mt-6">
            <label htmlFor="student-lesson-search" className="mb-2 block text-[12px] font-semibold text-[#526077]">
              {teacherView ? 'Filter saved lessons' : 'Find a past lesson'}
            </label>
            <div className="flex max-w-[520px] items-center gap-2 rounded-[10px] border border-line bg-white px-3 focus-within:border-brand">
              <Search size={17} className="shrink-0 text-muted" aria-hidden="true" />
              <input id="student-lesson-search" type="search" value={lessonQuery}
                onChange={(event) => setLessonQuery(event.target.value)}
                placeholder="Search lesson titles or class dates"
                className="focus-ring h-11 min-w-0 w-full bg-transparent text-[13px] text-ink placeholder:text-muted"
              />
            </div>
            {normalizedQuery || (!teacherView && selectedDay) ? (
              <p role="status" className="mt-2 text-[12px] text-muted">
                {visibleMemories.length} {visibleMemories.length === 1 ? 'lesson' : 'lessons'} found
                {selectedDay && !teacherView ? ' for the selected date' : ''}
              </p>
            ) : null}
          </div>
        ) : null}

        {teacherView && grouped.length ? (
          <section id="class-notebook-history" className={normalizedQuery ? 'mt-4' : 'mt-5'}>
            <div className="flex flex-col gap-1 border-b border-line pb-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="ui-section-title text-ink">Saved lessons{teacherServerHistory && teacherPages.hasMore ? ' (recent pages)' : ''}</h2>
                <p className="mt-0.5 ui-meta text-muted">{selectedDay && !teacherView ? 'Lessons from the selected class date.' : 'Newest class memories appear first.'}</p>
              </div>
              <p className="ui-meta text-muted">Open any memory to retrace the lesson.</p>
            </div>

            <div className="mt-5 space-y-6">
              {grouped.map((group) => (
                <section key={group.key}>
                  <div className="mb-2.5 flex items-center gap-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-full border border-brand/15 bg-brand-soft text-brand">
                      <CalendarDays size={14.5} strokeWidth={1.8} />
                    </span>
                    <div>
                      <h3 className="text-[15px] font-semibold text-ink">{dateLabel(group.date)}</h3>
                      <p className="ui-meta text-muted">
                        {group.memories.length} class {group.memories.length === 1 ? 'memory' : 'memories'}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-[14px] border border-line bg-white shadow-panel">
                    {group.memories.map((memory, index) => {
                      const trace = getMemoryTraceItems(memory)

                      return (
                        <Link
                          key={memory.id}
                          to={!teacherView ? resumeMemoryPath(classId, memory, savedPosition) : memoryPath(memory.id)}
                          className={
                            'app-row-interactive focus-ring group block px-4 py-4 hover:bg-subtle/55 sm:px-5 ' +
                            (index ? 'border-t border-line' : '')
                          }
                        >
                          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                            <div className="min-w-0">
                              <div className="flex items-start gap-3">
                                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-[#F2F5F9] text-[#42516A]">
                                  <BookOpen size={16.5} strokeWidth={1.8} />
                                </span>
                                <div className="min-w-0">
                                  <h4 className="break-words text-[15px] font-semibold text-ink group-hover:text-brand">
                                    {getReadableMemoryTitle(memory, classItem.subject)}
                                  </h4>
                                  {memory.summaryOnly ? (
                                    <p className="mt-0.5 ui-meta text-muted">
                                      {timeLabel(memory.endedAt)} · Open lesson to view its saved teaching content
                                    </p>
                                  ) : (
                                    <p className="mt-0.5 ui-meta text-muted">
                                      {timeLabel(memory.endedAt)}
                                      <span className="mx-1.5 text-[#C2C8D0]" aria-hidden="true">·</span>
                                      {durationLabel(memory.durationSeconds)}
                                      <span className="mx-1.5 text-[#C2C8D0]" aria-hidden="true">·</span>
                                      {trace.length} {trace.length === 1 ? 'moment' : 'moments'}
                                      {memory.teachingMode ? (
                                        <>
                                          <span className="mx-1.5 text-[#C2C8D0]" aria-hidden="true">·</span>
                                          {getTeachingMode(memory.teachingMode).shortLabel}
                                        </>
                                      ) : null}
                                    </p>
                                  )}
                                  {!teacherView && memory.id === savedPosition?.sessionId ? (
                                    <p className="mt-1 text-[11px] font-semibold text-brand">
                                      Moment {resumeMomentIndex(savedPosition, memory.id, trace.length) + 1} of {trace.length} · saved on this device
                                    </p>
                                  ) : null}
                                </div>
                              </div>

                              {memory.summaryOnly ? (
                                <p className="ml-12 mt-2 ui-meta text-muted">
                                  Full replay and writing load only after opening this lesson.
                                </p>
                              ) : trace.length ? (
                                <div className="ml-12 mt-3">
                                  <FlowPreview trace={trace} compact />
                                  {teacherView && lastTeachingPositionLabel(trace) ? (
                                    <p className="mt-2 break-words text-[11px] font-medium text-muted">
                                      Last taught: {lastTeachingPositionLabel(trace)}
                                    </p>
                                  ) : null}
                                </div>
                              ) : (
                                <p className="ml-12 mt-2 ui-meta text-muted">No replayable moments · lesson record still available</p>
                              )}
                            </div>

                            <span className="inline-flex shrink-0 items-center gap-1.5 ui-label font-semibold text-brand">
                              {!teacherView && memory.id === savedPosition?.sessionId ? 'Resume lesson' : teacherView ? 'Review lesson' : 'Open memory'}
                              <ArrowRight
                                size={14.5}
                                strokeWidth={1.8}
                                className="transition-transform group-hover:translate-x-0.5"
                              />
                            </span>
                          </div>
                        </Link>
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
          </section>
        ) : teacherView && normalizedQuery ? (
          <section className="mt-4 rounded-[14px] border border-dashed border-line bg-white px-5 py-9 text-center">
            <Search size={22} aria-hidden="true" className="mx-auto text-muted" />
            <h2 className="mt-3 text-[14px] font-semibold text-ink">No lessons found</h2>
            <p className="mt-1 text-[12px] text-muted">Try a different lesson title or date.</p>
            <button type="button" onClick={() => { setLessonQuery(''); setCalendarDayFilter('') }}
              className="focus-ring mt-3 rounded-[8px] px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand-soft">
              Clear search and date
            </button>
          </section>
        ) : !loading && !loadError && !memories.length ? (
          <section className="mt-6 rounded-[16px] border border-dashed border-line bg-white px-5 py-12 text-center">
            <NotebookTabs size={25} strokeWidth={1.7} className="mx-auto text-muted" />
            <h2 className="mt-3 ui-panel-title text-ink">
              {teacherView ? 'Your teaching history starts here' : 'Your class notebook will grow here'}
            </h2>
            <p className="mx-auto mt-1.5 max-w-[470px] ui-body-sm text-muted">
              After a lesson is completed, its saved materials and teacher writing will appear here.
            </p>
            {teacherView ? (
              <Link to={classHome + '/start'}
                className="ui-control ui-control-md ui-button focus-ring mt-4 border-brand bg-brand text-white hover:bg-brand-strong">
                <Play size={15} aria-hidden="true" /> Start teaching
              </Link>
            ) : null}
          </section>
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

        {!teacherView && incompleteMemoryCount ? (
          <p className="mt-5 border-t border-line pt-4 ui-meta leading-5 text-muted">
            {incompleteMemoryCount} older class {incompleteMemoryCount === 1 ? 'record has' : 'records have'} no replayable teaching moments. They remain in the chronology, but cannot replay handwriting.
          </p>
        ) : null}
      </main>
    </WorkspaceShell>
  )
}

// Reset private history state on every verified identity publication, including
// sign-out/sign-in by the same user without a route change.
export default function AccountScopedNotebook(props) {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <ClassNotebookPage key={revision} {...props}/>
}
