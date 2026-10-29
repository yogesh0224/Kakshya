import { ArrowLeft, Check, Radio, RefreshCw } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { getStudentClass } from '../data/studentExperience'
import StudentClassAccessMessage from '../components/StudentClassAccessMessage'
import { getLiveRoomState, isLiveRoomStateEqual, subscribeToLiveRoomState } from '../lib/localLiveRoom'
import { getTeachingMode, isClassroomTeaching } from '../lib/teachingSessionMode'
import { hydrateActiveLiveRoom } from '../lib/teachingApi'
import { refreshClassroomDirectory } from '../lib/classroomStartup'
import { useClassroomDirectory } from '../lib/useClassroomDirectory'

export default function StudentLiveJoinPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const directory = useClassroomDirectory()
  const item = getStudentClass(classId)
  const [roomState, setRoomState] = useState(() => getLiveRoomState(classId))
  const [status, setStatus] = useState({
    classId: '', phase: item?.serverBacked ? 'checking' : 'waiting',
    liveSessionId: '', error: '',
  })
  const [joining, setJoining] = useState(false)
  const [refreshCount, setRefreshCount] = useState(0)
  const joiningRef = useRef(false)

  useEffect(() => {
    setRoomState(getLiveRoomState(classId))
    return subscribeToLiveRoomState(classId, (next) => {
      setRoomState((previous) => isLiveRoomStateEqual(previous, next) ? previous : next)
    })
  }, [classId])

  useEffect(() => {
    if (!item?.serverBacked) return undefined
    let active = true
    let checking = false
    setStatus({ classId, phase: 'checking', liveSessionId: '', error: '' })

    async function refreshLive() {
      if (document.hidden || checking) return
      checking = true
      try {
        const result = await hydrateActiveLiveRoom(classId)
        if (!active) return
        if (result.forbidden) {
          setStatus({ classId, phase: 'denied', liveSessionId: '', error: result.error })
          // The membership guard will reconcile the refreshed class directory.
          void refreshClassroomDirectory()
        } else if (result.ok && result.session?.id) {
          setStatus({ classId, phase: 'live', liveSessionId: result.session.id, error: '' })
        } else if (result.ok || result.notFound) {
          setStatus((previous) => ({
            classId, phase: previous.classId === classId && ['live', 'ended'].includes(previous.phase)
              ? 'ended' : 'waiting',
            liveSessionId: '', error: '',
          }))
        } else {
          setStatus({ classId, phase: 'unavailable', liveSessionId: '', error: result.error || 'Could not check your teacher’s session.' })
        }
      } finally { checking = false }
    }

    void refreshLive()
    const timer = window.setInterval(refreshLive, 12000)
    document.addEventListener('visibilitychange', refreshLive)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshLive)
    }
  }, [classId, item?.serverBacked, refreshCount])

  const demoLive = !item?.serverBacked && roomState?.status === 'live' && Boolean(roomState.liveSessionId)
  const confirmedLive = Boolean(item?.serverBacked
    ? status.classId === classId && status.phase === 'live' && status.liveSessionId
    : demoLive)
  const teachingMode = confirmedLive ? roomState?.teachingMode || 'classroom' : 'classroom'
  const classroom = isClassroomTeaching(teachingMode)
  const mode = getTeachingMode(teachingMode)

  async function followClass() {
    if (!confirmedLive || joiningRef.current || !item) return
    joiningRef.current = true
    setJoining(true)
    try {
      // Recheck at click time. A cached "Live" state must never be enough to
      // open a session that already ended or lost permission.
      let liveSessionId = roomState?.liveSessionId
      let resolvedMode = teachingMode
      if (item.serverBacked) {
        const result = await hydrateActiveLiveRoom(classId)
        if (result.forbidden) {
          setStatus({ classId, phase: 'denied', liveSessionId: '', error: result.error })
          void refreshClassroomDirectory()
          return
        }
        if (!result.ok || !result.session?.id) {
          setStatus({
            classId, phase: result.ok || result.notFound ? 'ended' : 'unavailable',
            liveSessionId: '', error: result.ok || result.notFound ? '' :
              result.error || 'Could not verify that teaching is still live.',
          })
          return
        }
        liveSessionId = result.session.id
        resolvedMode = result.session.teachingMode || 'classroom'
      }
      if (!liveSessionId) return
      navigate('/student/classes/' + item.id + '/live', {
        state: {
          teachingMode: resolvedMode, liveSessionId,
          // Following teacher slides/ink never asks for a camera or mic.
          microphone: false, camera: false,
        },
      })
    } finally {
      joiningRef.current = false
      setJoining(false)
    }
  }

  if (!item) {
    const state = directory.status === 'loading' || directory.status === 'idle'
      ? 'loading' : directory.status === 'error' ? 'unavailable' : 'missing'
    return <StudentClassAccessMessage state={state} error={directory.error}
      onRetry={() => { void refreshClassroomDirectory() }} />
  }

  const waiting = item.serverBacked ? status.phase === 'waiting' : !confirmedLive
  const ended = item.serverBacked && status.phase === 'ended'
  const checking = item.serverBacked && status.phase === 'checking'
  const unavailable = item.serverBacked && ['denied', 'unavailable'].includes(status.phase)

  return (
    <div className="min-h-screen bg-[#F4F7FB] px-4 py-5 sm:py-8">
      <div className="app-page-enter mx-auto max-w-[520px]">
        <div className="flex items-center justify-between">
          <Link to={'/student/classes/' + item.id}
            className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-meta font-medium text-muted hover:text-brand">
            <ArrowLeft size={15} aria-hidden="true" /> Back to class
          </Link>
          <span className="ui-meta font-semibold text-brand">Kakshya</span>
        </div>
        <section className="mt-5 rounded-panel border border-line bg-surface p-4 shadow-panel sm:p-5">
          <div className="text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-soft text-brand">
              <Radio size={21} aria-hidden="true" />
            </span>
            <p role="status" className="mt-3 ui-meta font-semibold uppercase tracking-[0.05em] text-muted">
              {confirmedLive ? 'Teacher is live' : checking ? 'Checking teaching status'
                : ended ? 'Teaching session finished' : unavailable ? 'Status unavailable' : 'Waiting for teacher'}
            </p>
            <h1 className="mt-1 break-words text-[22px] font-semibold tracking-[-0.03em] text-ink">{item.title}</h1>
            <p className="mt-1 ui-meta text-muted">{item.teacher} · {item.subject}</p>
          </div>

          {confirmedLive ? (
            <>
              <div className="mt-5 rounded-row border border-brand/20 bg-brand-soft/55 p-4">
                <p className="ui-label text-ink">{classroom ? 'Follow the teaching desk' : mode.label + ' · follow teaching'}</p>
                <p className="mt-1 ui-meta leading-5 text-muted">
                  See your teacher’s current slide, page or whiteboard. No microphone or camera is needed to follow class.
                </p>
              </div>
              <button type="button" disabled={joining}
                aria-busy={joining}
                onClick={() => { void followClass() }}
                className="ui-control ui-control-lg ui-button ui-priority-action focus-ring mt-4 w-full disabled:opacity-60">
                {joining ? 'Checking session…' : 'Follow class'}
              </button>
              <p className="mt-3 text-center ui-meta leading-5 text-muted">
                Following is optional. Your saved Class Memory remains in the notebook after the lesson ends.
              </p>
            </>
          ) : (
            <div className="mt-5 rounded-row border border-brand/20 bg-brand-soft p-4 text-center">
              <Check size={19} className="mx-auto text-brand" aria-hidden="true" />
              <p className="mt-2 ui-meta font-semibold text-ink">
                {checking ? 'Checking your class' : ended ? 'This live session has ended'
                  : unavailable ? 'Unable to verify classroom access' : 'You’re in the right place'}
              </p>
              <p className="mt-1 ui-meta leading-5 text-muted">
                {unavailable
                  ? status.phase === 'denied'
                    ? 'Your classroom permission was denied. Return to classes or contact your teacher.'
                    : status.error || 'Could not reach the teaching service. You are not connected.'
                  : ended ? 'Return to the class notebook to review what your teacher saved.'
                    : checking ? 'Contacting the teaching service…'
                      : 'Your teacher has not started a session. This page checks again while the tab is open.'}
              </p>
              {unavailable || ended ? (
                <button type="button" onClick={() => setRefreshCount((count) => count + 1)}
                  className="ui-control ui-control-md ui-button focus-ring mt-3 bg-white text-brand">
                  <RefreshCw size={15} aria-hidden="true" /> Retry checking session
                </button>
              ) : null}
              {ended ? (
                <Link to={'/student/classes/' + item.id + '/notebook'}
                  className="focus-ring mt-3 inline-flex min-h-10 items-center gap-2 text-[12px] font-semibold text-brand hover:underline">
                  View saved lessons
                </Link>
              ) : null}
            </div>
          )}
        </section>
        <p className="mt-3 text-center ui-meta leading-5 text-muted">
          In-person Follow Class is a read-only view of the teacher’s teaching materials.
          It never requires camera or microphone permissions.
        </p>
      </div>
    </div>
  )
}
