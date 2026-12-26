import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Clock3,
  Link2,
  FileImage,
  FileText,
  NotebookTabs,
  Presentation,
  Radio,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import './WorkspaceHome.css'
import '../styles/StudentClass.css'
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
  if (resource.type === 'link') return Link2
  return FileText
}

export default function StudentClassPage() {
  const { classId } = useParams()
  const directory = useClassroomDirectory()
  const item = getStudentClass(classId)
  const accountId = getAuthSession()?.userId
  const [roomState, setRoomState] = useState(() => getLiveRoomState(classId))
  const [liveRetry, setLiveRetry] = useState(0)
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
  }, [classId, item?.serverBacked, liveRetry])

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
  const classPath = '/student/classes/' + item.id
  const hasSchedule = !isLive && hasUpcomingStudentClass(item.nextLabel)

  const classInfo = [
    item.subject !== item.title && !['Class', 'No subject selected'].includes(item.subject) && item.subject,
    item.teacher !== 'Teacher' && item.teacher,
  ].filter(Boolean).join(' · ')
  const lessonDate = featuredMemory?.endedAt ? new Date(featuredMemory.endedAt) : null
  const momentCount = featuredMemory ? memoryMomentCount(featuredMemory) : 0
  const currentMoment = resumeMomentIndex(savedPosition, featuredMemory?.id, momentCount)
  const showMaterials = resources.length > 0 || resourceState.loading

  return (
    <WorkspaceShell mode="home" label="Class overview" hideClassShortcuts>
      <div className="student-overview ui-container-standard ui-page">
        <Link to="/student/classes" className="student-back">
          <ArrowLeft size={16} aria-hidden="true" /> All classes
        </Link>
        <header className="student-heading">
          <div className="min-w-0">
            <h1 className="ui-page-title">{item.title}</h1>
            {classInfo && <p className="mt-1 text-sm text-muted">{classInfo}</p>}
          </div>
          <nav aria-label="Class learning navigation">
            <Link to={classPath + '/notebook'} className="student-action">
              <NotebookTabs size={16} aria-hidden="true" /> Class notebook
            </Link>
            <Link to={classPath + '/resources'} className="student-action">
              <FileText size={16} aria-hidden="true" /> All materials
            </Link>
          </nav>
        </header>

        {hasSchedule ? (
          <p className="student-schedule">
            <Clock3 size={15} aria-hidden="true" />
            <strong>Next class</strong>
            <span>{item.nextLabel.replace(/^next class\s*[·:–-]?\s*/i, '')}</span>
          </p>
        ) : null}

        {item.serverBacked && liveStatus.classId === item.id && liveStatus.error ? (
          <div role="alert" className="student-notice">
            Live status unavailable
            <button type="button" onClick={() => setLiveRetry(value => value + 1)}>Retry live status</button>
          </div>
        ) : null}

        {(isLive || featuredMemory) ? (
          <section aria-label="Your class activity" className="student-activity">
            {isLive ? (
              <section aria-label="Class in progress" className="student-panel student-session">
                <div>
                  <p className="student-live text-success-strong">
                    <Radio size={16} aria-hidden="true" /> {teachingModeMeta.label} in progress
                  </p>
                  <h2>{roomState?.resource?.name || item.liveTopic || item.subject || item.title}</h2>
                </div>
                <Link to={classPath + '/join'} className="student-action student-primary">
                  {classroom ? 'Follow class' : 'Join class'} <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </section>
            ) : null}
            {featuredMemory ? (
              <section aria-labelledby="continue-lesson-title" className="student-panel student-session">
                <div>
                  <p className="student-lesson-meta">
                    {inProgressMemory ? 'Continue learning' : 'Last saved lesson'}
                    {lessonDate && Number.isFinite(lessonDate.getTime()) && (
                      <time dateTime={lessonDate.toISOString()}>
                        {lessonDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                      </time>
                    )}
                  </p>
                  <h2 id="continue-lesson-title">{getReadableMemoryTitle(featuredMemory, item.subject)}</h2>
                  {inProgressMemory && (
                    <p className="mt-1 text-[13px] text-muted">
                      Moment {currentMoment + 1} of {momentCount}
                      <span className="sr-only"> · Position saved on this device</span>
                    </p>
                  )}
                </div>
                <Link to={resumeMemoryPath(item.id, featuredMemory, savedPosition)}
                  className={isLive ? 'student-action' : 'student-action student-primary'}>
                  {inProgressMemory ? 'Resume lesson' : 'Review lesson'}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </section>
            ) : null}
          </section>
        ) : null}

        {item.serverBacked && !memoriesVerified ? (
          <div role={memoryState.error ? 'alert' : 'status'} className="student-notice">
            {memoryState.error || 'Checking saved lessons…'}
            {memoryState.error && (
              <button type="button" onClick={() => setMemoryRetry(count => count + 1)}>Retry lessons</button>
            )}
          </div>
        ) : null}
        {resourceState.error && (
          <div role="alert" className="student-notice">
            <span><span className="sr-only">Could not refresh class materials: </span>{resourceState.error}</span>
            <button type="button" onClick={() => setResourceRefresh(value => value + 1)}>Retry materials</button>
          </div>
        )}

        {(showMaterials || announcement || announcementError) && (
          <div className={'student-content ' + (showMaterials && announcement ? 'xl:grid-cols-[minmax(0,1fr)_minmax(260px,320px)]' : '')}>
            {showMaterials && (
              <section aria-labelledby="class-materials-title" className="student-panel student-materials">
                <header>
                  <h2 id="class-materials-title">Learning materials</h2>
                  {resources.length > 0 && <span>{resources.length > 5 ? '5 of ' : ''}{resources.length}</span>}
                </header>
                {resources.length ? resources.slice(0, 5).map(resource => {
                  const Icon = resourceIcon(resource)
                  const meta = [
                    resource.meta || resource.type?.toUpperCase(),
                    resource.status !== 'Shared by teacher' && resource.status,
                    resource.access === 'downloadable' && 'Download available',
                  ].filter(Boolean)
                  return (
                    <Link key={resource.id} to={'/student/resources/' + resource.id}
                      className="student-material min-h-[54px]">
                      <Icon size={19} aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="student-file" title={resource.name}>{readableStudentMaterialName(resource.name)}</span>
                        {meta.length > 0 && <span className="student-file-meta">{[...new Set(meta)].join(' · ')}</span>}
                      </span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </Link>
                  )
                }) : <p role="status" className="px-5 py-4 text-sm text-muted">Checking shared files…</p>}
              </section>
            )}
            {(announcement || announcementError) && (
              <aside aria-label="Class announcement" className="student-panel student-announcement">
                <h2>From your teacher</h2>
                {announcement && (
                  <>
                    <p className="mt-3 break-words whitespace-pre-wrap text-sm leading-6">{announcement.text}</p>
                    {(announcement.author || announcement.posted) && (
                      <p className="mt-3 text-[13px] text-muted">
                        {[announcement.author, announcement.posted].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </>
                )}
                {announcementError && (
                  <div role="alert" className="student-notice">
                    {announcementError}
                    <button type="button" onClick={() => setAnnouncementRefresh(value => value + 1)}>Retry announcement</button>
                  </div>
                )}
              </aside>
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  )
}
