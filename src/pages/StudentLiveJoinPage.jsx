import { ArrowLeft, Clock, Lock, Radio, RefreshCw, WifiOff, CheckCircle2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import BrandMark from '../components/BrandMark'
import '../styles/StudentLiveJoin.css'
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

  const demoLive = !item?.serverBacked && roomState?.classId === classId && roomState?.status === 'live' && Boolean(roomState.liveSessionId)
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

  const classPath = '/student/classes/' + item.id
  const classInfo = [
    item.subject !== item.title && !['Class', 'No subject selected'].includes(item.subject) && item.subject,
    item.teacher !== 'Teacher' && item.teacher,
  ].filter(Boolean).join(' · ')
  const phase = item.serverBacked
    ? status.classId === classId ? status.phase : 'checking'
    : confirmedLive ? 'live' : roomState?.classId === classId && roomState.status === 'ended' ? 'ended' : 'waiting'
  const states = {
    checking: { icon: RefreshCw, label: 'Checking session…' },
    waiting: { icon: Clock, label: 'Waiting for teacher' },
    live: { icon: Radio, label: classroom ? 'Teacher is live' : mode.label + ' · Live' },
    ended: { icon: CheckCircle2, label: 'Teaching session finished' },
    denied: { icon: Lock, label: 'Class access denied' },
    unavailable: { icon: WifiOff, label: 'Session unavailable' },
  }
  const { icon: StatusIcon, label } = states[phase]

  return (
    <main className="student-live-entry">
      <div className="entry-shell">
        <Link to="/app" aria-label="Kakshya home" className="entry-brand"><BrandMark /></Link>
        <section aria-labelledby="entry-class" className="entry-panel">
          <h1 id="entry-class">{item.title}</h1>
          {classInfo && <p className="entry-meta">{classInfo}</p>}

          <div role="status" aria-atomic="true">
            <div key={phase} className="entry-status" data-state={phase}>
              <StatusIcon size={18} aria-hidden="true" />
              <span>{label}</span>
            </div>
            {phase === 'unavailable' && status.error && <p className="entry-detail">{status.error}</p>}
          </div>

          {confirmedLive && (
            <>
              <button type="button" disabled={joining} aria-busy={joining}
                onClick={followClass} className="entry-primary">
                {joining ? 'Checking session…' : mode.studentAction}
              </button>
              {classroom && <p className="entry-detail">Camera and microphone stay off.</p>}
            </>
          )}
          {phase === 'ended' && (
            <Link to={classPath + '/notebook'} className="entry-primary">View saved lessons</Link>
          )}
          {phase === 'denied' && <Link to="/classes?view=learning" className="entry-primary">My classes</Link>}
          {item.serverBacked && ['ended', 'unavailable', 'denied'].includes(phase) && (
            <button type="button" className={phase === 'unavailable' ? 'entry-primary' : 'entry-retry'}
              onClick={() => setRefreshCount(count => count + 1)}>
              <RefreshCw size={16} aria-hidden="true" /> Retry checking session
            </button>
          )}
        </section>
        <Link to={classPath} className="entry-back">
          <ArrowLeft size={16} aria-hidden="true" /> Back to class
        </Link>
      </div>
    </main>
  )
}
