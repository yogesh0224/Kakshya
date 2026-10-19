import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Clock3,
  Download,
  FileText,
  NotebookTabs,
  Radio,
  Sparkles,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getStudentClass } from '../data/studentExperience'
import { getClassMemories, getLatestClassMemory, getMemoryArtifactCount, getMemoryTraceItems, getReadableMemoryTitle, subscribeToClassMemories } from '../lib/localSessions'
import { readStudyProgress, resumeMemoryPath } from '../lib/studentStudyProgress'
import { getLiveRoomState, isLiveRoomStateEqual, subscribeToLiveRoomState } from '../lib/localLiveRoom'
import { getTeachingMode, isClassroomTeaching } from '../lib/teachingSessionMode'
import { hydrateActiveLiveRoom, hydrateClassMemories } from '../lib/teachingApi'

function StudentClassPage() {
  const { classId } = useParams()
  const item = getStudentClass(classId)
  const [roomState, setRoomState] = useState(() => getLiveRoomState(classId))
  const [, setMemoryRevision] = useState(0)

  useEffect(() => {
    setRoomState(getLiveRoomState(classId))
    return subscribeToLiveRoomState(classId, (next) => {
      setRoomState((prev) => (isLiveRoomStateEqual(prev, next) ? prev : next))
    })
  }, [classId])

  useEffect(() => {
    if (!item?.serverBacked) return undefined

    hydrateActiveLiveRoom(classId)
    const timer = window.setInterval(() => hydrateActiveLiveRoom(classId), 3000)
    return () => window.clearInterval(timer)
  }, [classId, item?.serverBacked])

  useEffect(() => {
    if (!item?.serverBacked) return undefined
    let active = true
    const unsubscribe = subscribeToClassMemories(() => {
      if (active) setMemoryRevision((value) => value + 1)
    })
    hydrateClassMemories(classId)
    const timer = window.setInterval(() => hydrateClassMemories(classId), 8000)
    return () => {
      active = false
      unsubscribe()
      window.clearInterval(timer)
    }
  }, [classId, item?.serverBacked])

  const isLive = roomState?.status === 'live' && Boolean(roomState?.liveSessionId)
  const teachingMode = roomState?.teachingMode || 'online'
  const classroom = isClassroomTeaching(teachingMode)
  const teachingModeMeta = getTeachingMode(teachingMode)
  const resources = item.resources.filter((resource) => resource.access !== 'present-only')
  const latestMemory = getLatestClassMemory(item.id)
  const savedPosition = readStudyProgress(item.id)
  const inProgressMemory = getClassMemories(item.id).find(
    (memory) => memory.id === savedPosition?.sessionId && getMemoryTraceItems(memory).length > 0,
  )
  const featuredMemory = inProgressMemory || latestMemory

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <Link
          to="/student/classes"
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
        >
          <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          <span>Your classes</span>
        </Link>

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-muted">{item.subject}</p>
            <h1 className="mt-1 ui-page-title text-ink">{item.title}</h1>
            <p className="mt-1 ui-body-sm text-muted">With {item.teacher}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to={'/student/classes/' + item.id + '/resources'}
              className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle"
            >
              <FileText size={15.5} strokeWidth={1.8} />
              Materials
            </Link>

            {isLive ? (
              <Link
                to={'/student/classes/' + item.id + '/join'}
                className="ui-control ui-control-md ui-button ui-priority-action ui-priority-action--live focus-ring"
              >
                <Radio size={15.5} strokeWidth={1.9} />
                {classroom ? 'Follow class' : 'Join class'}
              </Link>
            ) : null}
          </div>
        </div>

        <section className={
          'app-panel-interactive mt-5 overflow-hidden rounded-panel border shadow-panel ' +
          (isLive ? 'border-success/30 bg-success-soft/30' : 'border-line bg-surface')
        }>
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              {isLive
                ? <Radio size={16} strokeWidth={1.9} className="text-success" />
                : <Clock3 size={16} strokeWidth={1.8} className="text-brand" />}
              <p className="ui-label text-ink">{isLive ? teachingModeMeta.label + ' now' : 'Next session'}</p>
            </div>
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 ui-meta font-semibold text-success-strong">
                <span className="live-follow-dot h-1.5 w-1.5 rounded-full bg-success" />
                In progress
              </span>
            ) : null}
          </div>

          <div className="p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
            <div>
              <p className="text-[16px] font-semibold tracking-[-0.015em] text-ink">
                {isLive ? (roomState?.resource?.name || item.liveTopic || item.subject) : item.nextTopic || item.nextLabel}
              </p>
              <p className="mt-1 ui-body-sm text-muted">
                {isLive
                  ? classroom
                    ? 'Follow the current teaching material if you want. The Class Memory will be saved automatically.'
                    : item.liveStarted || 'Teaching session in progress'
                  : item.nextLabel}
              </p>
            </div>

            {isLive ? (
              <Link
                to={'/student/classes/' + item.id + '/join'}
                className="ui-control ui-control-md ui-button ui-priority-action ui-priority-action--live focus-ring mt-3 sm:mt-0"
              >
                <Radio size={15.5} strokeWidth={1.9} />
                {classroom ? 'Follow now' : 'Join now'}
              </Link>
            ) : null}
          </div>
        </section>

        {featuredMemory ? (
          <section className="app-panel-interactive mt-4 overflow-hidden rounded-panel border border-brand/20 bg-brand-soft/30 shadow-panel">
            <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-white text-brand shadow-sm">
                  <Sparkles size={19} strokeWidth={1.8} />
                </span>
                <div className="min-w-0">
                  <p className="ui-label text-brand">{inProgressMemory ? 'Continue learning' : 'Your latest class memory'}</p>
                  <h2 className="mt-1 truncate text-[16px] font-semibold tracking-[-0.015em] text-ink">
                    {getReadableMemoryTitle(featuredMemory, item.subject)}
                  </h2>
                  <p className="mt-1 ui-body-sm text-[#42516A]">
                    {inProgressMemory ? 'Moment ' + (savedPosition.momentIndex + 1) + ' of ' + getMemoryTraceItems(featuredMemory).length + ' · pick up on this device'
                      : getMemoryArtifactCount(featuredMemory) + ' teaching artifacts · original materials and teacher writing'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 sm:shrink-0">
                <Link
                  to={'/student/classes/' + item.id + '/notebook'}
                  className="ui-control ui-control-md ui-button focus-ring bg-white text-brand hover:bg-subtle"
                >
                  <NotebookTabs size={15.5} strokeWidth={1.8} />
                  Class notebook
                </Link>
                <Link
                  to={resumeMemoryPath(item.id, featuredMemory, savedPosition)}
                  className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
                >
                  {inProgressMemory ? 'Resume lesson' : 'Study last class'}
                  <ArrowRight size={15.5} strokeWidth={1.8} />
                </Link>
              </div>
            </div>
          </section>
        ) : null}

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)] lg:items-start">
          <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
            <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-line px-4">
              <div>
                <h2 className="ui-panel-title text-ink">Recent materials</h2>
                <p className="mt-0.5 ui-meta text-muted">Shared for this class</p>
              </div>
              <Link
                to={'/student/classes/' + item.id + '/resources'}
                className="focus-ring rounded-[7px] ui-label text-brand hover:underline"
              >
                View all
              </Link>
            </div>

            {resources.length ? (
              <div className="divide-y divide-line">
                {resources.slice(0, 4).map((resource) => (
                  <Link
                    key={resource.id}
                    to={'/student/resources/' + resource.id}
                    className="app-row-interactive focus-ring group flex items-center gap-3 px-4 py-3.5 hover:bg-subtle/60"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
                      <FileText size={17} strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-ink group-hover:text-brand">
                        {resource.name}
                      </span>
                      <span className="mt-0.5 block truncate ui-meta text-muted">
                        {resource.meta} · {resource.status}
                      </span>
                    </span>
                    {resource.access === 'downloadable'
                      ? <Download size={15} strokeWidth={1.8} className="shrink-0 text-muted" />
                      : <ArrowRight size={15} strokeWidth={1.8} className="shrink-0 text-muted" />}
                  </Link>
                ))}
              </div>
            ) : (
              <div className="px-4 py-8 text-center">
                <p className="ui-label text-ink">No shared materials yet</p>
                <p className="mt-1 ui-meta text-muted">They’ll appear here when your teacher shares them.</p>
              </div>
            )}
          </section>

          {item.announcement ? (
            <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-attention-soft text-attention">
                  <Bell size={16} strokeWidth={1.8} />
                </span>
                <div>
                  <h2 className="ui-panel-title text-ink">Announcement</h2>
                  <p className="mt-0.5 ui-meta text-muted">Latest from your teacher</p>
                </div>
              </div>
              <p className="mt-3 ui-body-sm text-[#42516A]">{item.announcement}</p>
            </section>
          ) : null}
        </div>
      </main>
    </WorkspaceShell>
  )
}

export default StudentClassPage
