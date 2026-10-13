import {
  ArrowLeft,
  Check,
  Mic,
  Radio,
  Video,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { getStudentClass } from '../data/studentExperience'
import { getPreferences } from '../lib/localSettings'
import { getLiveRoomState, isLiveRoomStateEqual, subscribeToLiveRoomState } from '../lib/localLiveRoom'
import { getTeachingMode, isClassroomTeaching } from '../lib/teachingSessionMode'
import { hydrateActiveLiveRoom } from '../lib/teachingApi'

function DeviceToggle({ icon: Icon, title, enabled, onToggle, optional = false }) {
  return (
    <div className="flex min-h-[68px] items-center gap-3 border-b border-line py-2.5 last:border-b-0">
      <span className={
        'grid h-9 w-9 shrink-0 place-items-center rounded-control ' +
        (enabled ? 'bg-success-soft text-success' : 'bg-[#F2F4F7] text-muted')
      }>
        <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="ui-label text-ink">{title}</p>
        <p className="mt-0.5 ui-meta text-muted">{optional ? 'Optional for this class' : enabled ? 'Ready' : 'Off'}</p>
      </div>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={enabled}
        className={'focus-ring relative h-10 w-14 rounded-full transition-colors ' + (enabled ? 'bg-success' : 'bg-[#D0D5DD]')}
      >
        <span className={'absolute top-2 h-6 w-6 rounded-full bg-white shadow-sm transition-transform ' + (enabled ? 'left-7' : 'left-1')} />
        <span className="sr-only">{enabled ? 'Turn off ' : 'Turn on '}{title}</span>
      </button>
    </div>
  )
}

function StudentLiveJoinPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const item = getStudentClass(classId)
  const liveDefaults = getPreferences('account').live
  const [microphone, setMicrophone] = useState(liveDefaults.microphoneOn)
  const [camera, setCamera] = useState(liveDefaults.cameraOn)
  const [joining, setJoining] = useState(false)
  const [roomState, setRoomState] = useState(() => getLiveRoomState(classId))

  useEffect(() => {
    setRoomState(getLiveRoomState(classId))
    return subscribeToLiveRoomState(classId, (next) => {
      setRoomState((prev) => (isLiveRoomStateEqual(prev, next) ? prev : next))
    })
  }, [classId])

  useEffect(() => {
    if (!item?.serverBacked) return undefined

    hydrateActiveLiveRoom(classId)
    const timer = window.setInterval(() => hydrateActiveLiveRoom(classId), 2500)
    return () => window.clearInterval(timer)
  }, [classId, item?.serverBacked])

  const isLive = roomState?.status === 'live' && Boolean(roomState?.liveSessionId)
  const teachingMode = roomState?.teachingMode || 'online'
  const classroom = isClassroomTeaching(teachingMode)
  const mode = getTeachingMode(teachingMode)

  function joinClass() {
    if (!isLive || joining) return
    setJoining(true)
    window.setTimeout(() => {
      navigate('/student/classes/' + item.id + '/live', {
        state: {
          teachingMode,
          microphone: classroom ? false : microphone,
          camera: classroom ? false : camera,
          liveSessionId: roomState.liveSessionId,
        },
      })
    }, 300)
  }

  return (
    <div className="min-h-screen bg-[#F4F7FB] px-4 py-5 sm:py-8">
      <div className="app-page-enter mx-auto max-w-[520px]">
        <div className="flex items-center justify-between">
          <Link to={'/student/classes/' + item.id} className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-meta font-medium text-muted hover:text-brand">
            <ArrowLeft size={15} strokeWidth={1.8} aria-hidden="true" />
            <span>Back to class</span>
          </Link>
          <span className="ui-meta font-semibold text-brand">Kakshya</span>
        </div>

        <section className="mt-5 rounded-panel border border-line bg-surface p-4 shadow-panel sm:p-5">
          <div className="text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-soft text-brand">
              <Radio size={21} strokeWidth={1.9} aria-hidden="true" />
            </span>
            <p className="mt-3 ui-meta font-semibold uppercase tracking-[0.05em] text-muted">
              {isLive ? mode.label + ' session' : 'Waiting for teacher'}
            </p>
            <h1 className="mt-1 text-[22px] font-semibold tracking-[-0.03em] text-ink">{item.title}</h1>
            <p className="mt-1 ui-meta text-muted">{item.teacher} · {item.subject}</p>
          </div>

          {isLive ? (
            classroom ? (
              <>
                <div className="mt-5 rounded-row border border-brand/20 bg-brand-soft/55 p-4">
                  <p className="ui-label text-ink">Follow the teaching desk</p>
                  <p className="mt-1 ui-meta leading-5 text-muted">
                    See the same slide, page, or whiteboard your teacher is using in the classroom. No microphone or camera is needed.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={joinClass}
                  className="ui-control ui-control-lg ui-button ui-priority-action focus-ring mt-4 w-full"
                >
                  {joining ? 'Opening…' : 'Follow class'}
                </button>

                <p className="mt-3 text-center ui-meta leading-5 text-muted">
                  Following is optional. Because you are enrolled, the finished Class Memory will still appear in your Class Notebook.
                </p>
              </>
            ) : (
              <>
                <div className="mt-5 rounded-row border border-line bg-[#FCFDFE] px-4">
                  <DeviceToggle icon={Mic} title="Microphone" enabled={microphone} onToggle={() => setMicrophone((value) => !value)} />
                  <DeviceToggle icon={Video} title="Camera" enabled={camera} onToggle={() => setCamera((value) => !value)} optional />
                </div>

                <button
                  type="button"
                  onClick={joinClass}
                  className="ui-control ui-control-lg ui-button ui-priority-action ui-priority-action--live focus-ring mt-4 w-full"
                >
                  {joining ? 'Joining…' : mode.studentAction}
                </button>
              </>
            )
          ) : (
            <div className="mt-5 rounded-row border border-brand/20 bg-brand-soft p-4 text-center">
              <Check size={19} strokeWidth={1.9} className="mx-auto text-brand" aria-hidden="true" />
              <p className="mt-2 ui-meta font-semibold text-ink">You’re in the right place</p>
              <p className="mt-1 ui-meta leading-[15px] text-muted">
                This teaching session has not started yet. Keep this page open and follow when your teacher begins.
              </p>
            </div>
          )}
        </section>

        {!classroom ? (
          <p className="mt-3 text-center ui-meta leading-[14px] text-muted">
            Camera is optional. Kakshya prioritizes the teaching material and audio on weaker connections.
          </p>
        ) : null}
      </div>
    </div>
  )
}

export default StudentLiveJoinPage
