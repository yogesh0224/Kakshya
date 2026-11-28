import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Clock3,
  Download,
  FileImage,
  FileText,
  NotebookTabs,
  Presentation,
  Radio,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import StudentClassAccessMessage from '../components/StudentClassAccessMessage'
import { useClassroomDirectory } from '../lib/useClassroomDirectory'
import { refreshClassroomDirectory } from '../lib/classroomStartup'
import { getStudentClass, getStudentVisibleResources } from '../data/studentExperience'
import {
  getClassMemories,
  getReadableMemoryTitle,
} from '../lib/localSessions'
import { readStudyProgress, resumeMemoryPath, resumeMomentIndex } from '../lib/studentStudyProgress'
import { getLiveRoomState, isLiveRoomStateEqual, subscribeToLiveRoomState } from '../lib/localLiveRoom'
import { getTeachingMode, isClassroomTeaching } from '../lib/teachingSessionMode'
import { hydrateActiveLiveRoom, fetchStudentMemoryIndex } from '../lib/teachingApi'
import { memoryMomentCount } from '../lib/studentMemoryIndex'
import { getAuthSession } from '../lib/localAuth'
import { hasUpcomingStudentClass, readableStudentMaterialName } from '../lib/studentClassOverview'
import { fetchLatestClassAnnouncement } from '../lib/classAnnouncementsApi'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'
import { recordClassroomTiming } from '../lib/classroomPerformance'

function resourceIcon(resource) {
  if (resource.type === 'slides' || resource.type === 'pptx') return Presentation
  if (resource.type === 'image') return FileImage
  return FileText
}

export default function StudentClassPage() {
  const { classId } = useParams()
  const directory = useClassroomDirectory()
  const item = getStudentClass(classId)
  const accountId = getAuthSession()?.userId
  const [roomState, setRoomState] = useState(() => getLiveRoomState(classId))
  const [liveStatus, setLiveStatus] = useState({ classId: '', verified: false, error: '' })
  const [memoryState, setMemoryState] = useState({
    classId: '', loading: Boolean(item?.serverBacked), verified: false, error: '',
  })
  const [memoryRetry, setMemoryRetry] = useState(0)
  const [serverAnnouncement, setServerAnnouncement] = useState(null)
  const [announcementError, setAnnouncementError] = useState('')
  const [announcementRefresh, setAnnouncementRefresh] = useState(0)
  const [resourceRefresh, setResourceRefresh] = useState(0)
  const [resourceState, setResourceState] = useState({
    classId: '', loading: Boolean(item?.serverBacked), error: '', verified: false,
  })
  const [, setResourceRevision] = useState(0)
  const firstReady = useRef({ classId, at: performance.now(), recorded: false })

  useEffect(() => {
    firstReady.current = { classId, at: performance.now(), recorded: false }
  }, [classId])

  useEffect(() => {
    setRoomState(getLiveRoomState(classId))
    return subscribeToLiveRoomState(classId, (next) => {
      setRoomState((prev) => (isLiveRoomStateEqual(prev, next) ? prev : next))
    })
  }, [classId])

  useEffect(() => {
    if (!item?.serverBacked) return undefined
    let active = true
    let checking = false
    setLiveStatus({ classId, verified: false, error: '' })
    async function checkLive() {
      if (document.hidden || checking) return
      checking = true
      try {
        const result = await hydrateActiveLiveRoom(classId)
        if (!active) return
        setLiveStatus({
          classId,
          verified: Boolean(result.ok || result.notFound),
          error: result.ok || result.notFound ? '' : result.error || 'Live status unavailable.',
        })
      } finally { checking = false }
    }
    void checkLive()
    const timer = window.setInterval(checkLive, 12000)
    document.addEventListener('visibilitychange', checkLive)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', checkLive)
    }
  }, [classId, item?.serverBacked])

  useEffect(() => {
    if (!item?.serverBacked) return undefined
    let active = true
    let checking = false
    setMemoryState({ classId, loading: true, verified: false, error: '' })
    async function refreshMemories() {
      if (document.hidden || checking) return
      checking = true
      try {
        const result = await fetchStudentMemoryIndex(classId, {
          scope: 'latest', resumeId: readStudyProgress(classId)?.sessionId || '',
        })
        if (!active || getAuthSession()?.userId !== accountId) return
        if (firstReady.current.classId === classId && !firstReady.current.recorded) {
          firstReady.current.recorded = true
          recordClassroomTiming('student-class-ready',
            performance.now() - firstReady.current.at, Boolean(result.ok))
        }
        setMemoryState({
          classId, accountId, items: result.ok ? result.memories : [], loading: false, verified: Boolean(result.ok),
          error: result.ok ? '' : result.error || 'Could not verify saved lessons.',
        })
      } finally { checking = false }
    }
    void refreshMemories()
    const timer = window.setInterval(refreshMemories, 30000)
    document.addEventListener('visibilitychange', refreshMemories)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshMemories)
    }
  }, [classId, item?.serverBacked, memoryRetry, accountId])

  useEffect(() => {
    if (!item?.serverBacked) return undefined
    let active = true
    let checking = false
    setServerAnnouncement(null)
    setAnnouncementError('')
    // Keep the page current when a teacher posts while the student is
    // already studying it, without polling in a background browser tab.
    async function refreshAnnouncement() {
      if (document.hidden || checking) return
      checking = true
      try {
        const result = await fetchLatestClassAnnouncement(classId)
        if (!active) return
        if (result.ok) {
          setServerAnnouncement(result.announcement)
          setAnnouncementError('')
        } else setAnnouncementError(result.error)
      } finally { checking = false }
    }
    void refreshAnnouncement()
    const timer = window.setInterval(refreshAnnouncement, 30000)
    document.addEventListener('visibilitychange', refreshAnnouncement)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshAnnouncement)
    }
  }, [classId, item?.serverBacked, announcementRefresh])

  useEffect(() => {
    if (!item?.serverBacked) return undefined
    let active = true
    let checking = false
    const unsubscribe = subscribeToClassResourceChanges(() => {
      if (active) setResourceRevision((value) => value + 1)
    })
    async function refreshResources() {
      if (document.hidden || checking) return
      checking = true
      try {
        const result = await hydrateClassResources(classId)
        if (active) setResourceState({
          classId, loading: false, verified: Boolean(result.ok),
          error: result.ok ? '' : result.error || 'Could not verify class materials.',
        })
      } finally { checking = false }
    }
    setResourceState({ classId, loading: true, verified: false, error: '' })
    void refreshResources()
    const timer = window.setInterval(refreshResources, 45000)
    document.addEventListener('visibilitychange', refreshResources)
    return () => {
      active = false
      unsubscribe()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshResources)
    }
  }, [classId, item?.serverBacked, resourceRefresh])

  // A direct mount or a late directory update must never produce an empty
  // screen. The route guard is the authority; this is a defensive fallback.
  if (!item) {
    const state = directory.status === 'loading' || directory.status === 'idle'
      ? 'loading' : directory.status === 'error' ? 'unavailable' : 'missing'
    return <StudentClassAccessMessage state={state} error={directory.error}
      onRetry={() => { void refreshClassroomDirectory() }} />
  }

  const announcement = item.serverBacked
    ? (serverAnnouncement?.classId === item.id ? serverAnnouncement : null)
    : (item.announcement ? { text: item.announcement } : null)
  const isLive = roomState?.status === 'live' && Boolean(roomState?.liveSessionId) &&
    (!item.serverBacked || (liveStatus.classId === item.id && liveStatus.verified))
  const teachingMode = roomState?.teachingMode || 'online'
  const classroom = isClassroomTeaching(teachingMode)
  const teachingModeMeta = getTeachingMode(teachingMode)
  const resourcesVerified = !item.serverBacked ||
    (resourceState.classId === item.id && resourceState.verified && !resourceState.error)
  const resources = resourcesVerified ? getStudentVisibleResources(item.id) : []
  const memoriesVerified = !item.serverBacked ||
    (memoryState.classId === item.id && memoryState.accountId === getAuthSession()?.userId && memoryState.verified && !memoryState.error)
  const memories = (memoriesVerified ? (item.serverBacked ? memoryState.items : getClassMemories(item.id)) : []).filter(
    (memory) => memoryMomentCount(memory) > 0,
  )
  const savedPosition = readStudyProgress(item.id)
  const inProgressMemory = memories.find((memory) => memory.id === savedPosition?.sessionId)
  const featuredMemory = inProgressMemory || memories[0] || null
  const momentCount = featuredMemory ? memoryMomentCount(featuredMemory) : 0
  const resumeIndex = featuredMemory
    ? resumeMomentIndex(savedPosition, featuredMemory.id, momentCount) : 0
  const classPath = '/student/classes/' + item.id
  const hasSchedule = !isLive && hasUpcomingStudentClass(item.nextLabel)

  return (
    <WorkspaceShell mode="study" label="Class overview">
      <main className="app-page-enter ui-container-standard ui-page">
        <Link to="/student/classes"
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] text-[12px] font-medium text-[#526077] hover:text-brand">
          <ArrowLeft size={15} aria-hidden="true" /> All classes
        </Link>

        <header className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#667085]">{item.subject}</p>
            <h1 className="mt-0.5 text-[25px] font-semibold leading-tight tracking-[-0.035em] text-ink sm:text-[29px]">
              {item.title}
            </h1>
            <p className="mt-0.5 text-[12px] text-[#667085]">With {item.teacher}</p>
          </div>
          <nav aria-label="Class learning navigation" className="flex flex-wrap items-center gap-2">
            <Link to={classPath + '/notebook'}
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-[9px] border border-line bg-white px-3.5 text-[12.5px] font-semibold text-[#40516A] hover:bg-subtle">
              <NotebookTabs size={16} aria-hidden="true" /> Notes by date
            </Link>
            <Link to={classPath + '/resources'}
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-[9px] border border-line bg-white px-3.5 text-[12.5px] font-semibold text-[#40516A] hover:bg-subtle">
              <FileText size={16} aria-hidden="true" /> All materials
            </Link>
          </nav>
        </header>


        {hasSchedule ? (
          <p className="mt-3 inline-flex items-center gap-2 rounded-[8px] bg-white px-2.5 py-1.5 text-[12px] text-[#526077]">
            <Clock3 size={14} className="text-brand" aria-hidden="true" />
            <span className="font-semibold">Next class</span>
            <span aria-hidden="true">·</span>
            <span>{item.nextLabel}</span>
          </p>
        ) : null}

        {item.serverBacked && !memoriesVerified ? (
          <div role={memoryState.error ? 'alert' : 'status'}
            className="mt-4 rounded-[12px] border border-line bg-white px-4 py-3 ui-body-sm text-muted">
            {memoryState.error
              ? 'Saved lessons could not be verified: ' + memoryState.error
              : 'Checking your latest saved Class Memory…'}
            {memoryState.error ? (
              <button type="button" onClick={() => setMemoryRetry((count) => count + 1)}
                className="focus-ring ml-2 font-semibold text-brand underline">Retry lessons</button>
            ) : null}
          </div>
        ) : null}
        {item.serverBacked && liveStatus.error ? (
          <p role="alert" className="mt-3 ui-body-sm text-muted">
            Live teaching status is unavailable. Reopen Follow Class to check when you're connected.
          </p>
        ) : null}

        {(isLive || featuredMemory) ? (
          <section aria-label="Your class activity"
            className={'mt-4 grid gap-3 ' + (isLive && featuredMemory ? 'lg:grid-cols-2' : '')}>
            {isLive ? (
              <div aria-label="Class in progress"
                className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[12px] border border-success/30 bg-white px-4 py-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-success-soft text-success">
                    <Radio size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-success-strong">
                      {teachingModeMeta.label} in progress
                    </p>
                    <p className="truncate text-[13px] font-semibold text-ink"
                      title={roomState?.resource?.name || item.liveTopic || item.subject}>
                      {roomState?.resource?.name || item.liveTopic || item.subject}
                    </p>
                  </div>
                </div>
                <Link to={classPath + '/join'}
                  className="focus-ring inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-success px-3 text-[12px] font-semibold text-white hover:bg-success-strong">
                  {classroom ? 'Follow class' : 'Join class'} <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            ) : null}

            {featuredMemory ? (
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[12px] border border-brand/20 bg-white px-4 py-3.5"
                aria-labelledby="continue-lesson-title">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand">
                    <BookOpen size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-brand">
                      {inProgressMemory ? 'Continue learning' : 'Last saved lesson'}
                    </p>
                    <h2 id="continue-lesson-title" className="truncate text-[13px] font-semibold text-ink"
                      title={getReadableMemoryTitle(featuredMemory, item.subject)}>
                      {getReadableMemoryTitle(featuredMemory, item.subject)}
                    </h2>
                    <p className="text-[11px] text-muted">
                      {inProgressMemory
                        ? 'Moment ' + (resumeIndex + 1) + ' of ' + momentCount + ' · saved on this device'
                        : momentCount + ' teaching moments'}
                    </p>
                  </div>
                </div>
                <Link to={resumeMemoryPath(item.id, featuredMemory, savedPosition)}
                  className="focus-ring inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-brand px-3 text-[12px] font-semibold text-white hover:bg-brand-strong">
                  {inProgressMemory ? 'Resume lesson' : 'Review lesson'}
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            ) : null}
          </section>
        ) : null}

        {resourceState.error ? (
          <div role="alert" className="mt-4 rounded-lg border border-danger/20 bg-danger-soft p-3 text-[12px] text-danger">
            Could not refresh class materials: {resourceState.error}{' '}
            <button type="button" onClick={() => setResourceRefresh((value) => value + 1)}
              className="focus-ring font-semibold underline">Retry</button>
          </div>
        ) : null}
        {(resources.length > 0 || resourceState.loading || announcement || announcementError) ? (
        <div className={'mt-3 grid items-start gap-3 ' +
          (announcement ? 'xl:grid-cols-[minmax(0,1fr)_minmax(260px,320px)]' : '')}>
          {(resources.length > 0 || resourceState.loading) ? (
          <section aria-labelledby="class-materials-title"
            className="min-w-0 overflow-hidden rounded-[13px] border border-line bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              <div>
                <h2 id="class-materials-title" className="text-[15px] font-semibold text-ink">
                  Learning materials
                </h2>
                <p className="mt-0.5 text-[11.5px] text-[#667085]">
                  {resources.length ? 'Open a file and study at your own pace' : resourceState.loading ? 'Checking shared files…' : resourceState.error ? 'Unable to verify shared files' : 'Shared files will appear here'}
                </p>
              </div>
              {resources.length ? (
                <Link to={classPath + '/resources'}
                  className="focus-ring inline-flex min-h-8 items-center gap-1 rounded-[7px] px-2 text-[12px] font-semibold text-brand hover:bg-brand-soft">
                  View all <ArrowRight size={14} aria-hidden="true" />
                </Link>
              ) : null}
            </div>

            {resources.length ? (
              <div className="divide-y divide-line">
                {resources.slice(0, 5).map((resource) => {
                  const Icon = resourceIcon(resource)
                  return (
                    <Link key={resource.id} to={'/student/resources/' + resource.id}
                      className="app-row-interactive focus-ring group flex min-h-[54px] items-center gap-3 px-4 py-2.5 hover:bg-subtle/60 sm:px-5">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand">
                        <Icon size={17} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-ink group-hover:text-brand"
                          title={resource.name}>
                          {readableStudentMaterialName(resource.name)}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-[#667085]">
                          {[resource.meta, resource.status].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {resource.access === 'downloadable'
                        ? <Download size={16} className="shrink-0 text-[#667085]" aria-label="Download available" />
                        : <ArrowRight size={16} className="shrink-0 text-[#667085]" aria-hidden="true" />}
                    </Link>
                  )
                })}
              </div>
            ) : (
              <div className="px-4 py-7 text-[12.5px] text-[#667085] sm:px-5">
                {resourceState.loading
                  ? 'Checking the latest materials shared by your teacher…'
                  : resourceState.error
                    ? 'Could not verify shared class materials. Retry above.'
                    : 'Your teacher has not shared any materials with this class yet.'}
              </div>
            )}
          </section>
          ) : null}

          {announcementError ? (
            <div role="alert" className="rounded-lg border border-danger/20 bg-danger-soft p-3 text-[12px] text-danger">
              {announcementError}{' '}
              <button type="button" onClick={() => setAnnouncementRefresh((x) => x + 1)} className="focus-ring font-semibold underline">Retry</button>
            </div>
          ) : null}
          {announcement ? (
            <aside aria-label="Class announcement"
              className="rounded-[13px] border border-line bg-white p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <Bell size={17} className="text-[#B45309]" aria-hidden="true" />
                <h2 className="text-[14px] font-semibold text-ink">From your teacher</h2>
              </div>
              <p className="mt-3 break-words text-[12.5px] leading-6 text-[#526077]">{announcement.text}</p>
              {announcement.author || announcement.posted ? (
                <p className="mt-2 text-[11px] text-muted">
                  {[announcement.author, announcement.posted].filter(Boolean).join(' · ')}
                </p>
              ) : null}
            </aside>
          ) : null}
        </div>
        ) : null}
      </main>
    </WorkspaceShell>
  )
}
