import {
  Check,
  Mic,
  Radio,
  Video,
  Wifi,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useState } from 'react'
import { getStudentClass } from '../data/studentExperience'
import { getPreferences } from '../lib/localSettings'

function DeviceToggle({ icon: Icon, title, enabled, onToggle, optional = false }) {
  return (
    <div className="flex min-h-[62px] items-center gap-3 border-b border-line py-2.5 last:border-b-0">
      <span className={
        'grid h-9 w-9 shrink-0 place-items-center rounded-control ' +
        (enabled ? 'bg-success-soft text-success' : 'bg-[#F2F4F7] text-muted')
      }>
        <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[11.5px] text-muted">{optional ? 'Optional for this class' : enabled ? 'Ready' : 'Off'}</p>
      </div>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={enabled}
        className={'focus-ring relative h-7 w-12 rounded-full transition-colors ' + (enabled ? 'bg-success' : 'bg-[#D0D5DD]')}
      >
        <span className={'absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ' + (enabled ? 'left-6' : 'left-1')} />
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
  const isLive = item.state === 'live'

  function joinClass() {
    if (!isLive || joining) return
    setJoining(true)
    window.setTimeout(() => {
      navigate('/student/classes/' + item.id + '/live', {
        state: { microphone, camera },
      })
    }, 500)
  }

  return (
    <div className="min-h-screen bg-[#F4F7FB] px-4 py-5 sm:py-8">
      <div className="app-page-enter mx-auto max-w-[520px]">
        <div className="flex items-center justify-between">
          <Link to={'/student/classes/' + item.id} className="focus-ring rounded-[7px] text-[13px] font-medium text-muted hover:text-brand">
            ← Back to class
          </Link>
          <span className="text-[13px] font-semibold text-brand">Kakshya</span>
        </div>

        <section className="mt-5 rounded-panel border border-line bg-surface p-4 shadow-panel sm:p-5">
          <div className="text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-soft text-brand">
              <Radio size={21} strokeWidth={1.9} aria-hidden="true" />
            </span>
            <p className="mt-3 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">
              {isLive ? 'Live class' : 'Waiting for teacher'}
            </p>
            <h1 className="mt-1 text-[22px] font-semibold tracking-[-0.03em] text-ink">{item.title}</h1>
            <p className="mt-1 text-[11.5px] text-muted">{item.teacher} · {item.subject}</p>
          </div>

          {isLive ? (
            <>
              <div className="mt-5 rounded-row border border-line bg-[#FCFDFE] px-4">
                <DeviceToggle icon={Mic} title="Microphone" enabled={microphone} onToggle={() => setMicrophone((value) => !value)} />
                <DeviceToggle icon={Video} title="Camera" enabled={camera} onToggle={() => setCamera((value) => !value)} optional />
              </div>

              <div className="mt-3 flex items-center gap-2 rounded-control bg-success-soft px-3 py-2.5 text-[11.5px] text-success-strong">
                <Wifi size={14} strokeWidth={1.8} aria-hidden="true" />
                Connection looks good
              </div>

              <button
                type="button"
                onClick={joinClass}
                className="focus-ring mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-success text-[13px] font-semibold text-white shadow-start hover:bg-success-strong"
              >
                {joining ? 'Joining…' : 'Join class'}
              </button>
            </>
          ) : (
            <div className="mt-5 rounded-row border border-brand/20 bg-brand-soft p-4 text-center">
              <Check size={19} strokeWidth={1.9} className="mx-auto text-brand" aria-hidden="true" />
              <p className="mt-2 text-[13px] font-semibold text-ink">You’re in the right place</p>
              <p className="mt-1 text-[11.5px] leading-[15px] text-muted">
                This class has not started yet. Keep this page open and join when your teacher begins the session.
              </p>
            </div>
          )}
        </section>

        <p className="mt-3 text-center text-[11.5px] leading-[14px] text-muted">
          Camera is optional. Kakshya prioritizes the teaching material and audio on weaker connections.
        </p>
      </div>
    </div>
  )
}

export default StudentLiveJoinPage
