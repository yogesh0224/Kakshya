import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, BookOpen, Building2, Camera, CalendarDays, CheckCircle2,
  FolderOpen, Loader2, LockKeyhole, RefreshCw, Settings, ShieldCheck, X,
} from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import { getInstitutionTeacherWorkspace, issueMyInstitutionPin, revealMyInstitutionPin } from '../lib/institutionApi'
import {
  resolveManualShiftCode, loadInterruptedBoardLessons, finalizeInterruptedBoardLesson,
} from '../lib/classroomAccessApi'

const tabs = [
  { id: 'home', label: 'Home', icon: Building2 },
  { id: 'classes', label: 'My classes', icon: BookOpen },
  { id: 'library', label: 'Library', icon: FolderOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
]

function validActivationUrl(text) {
  try {
    const url = new URL(text)
    const token = url.searchParams.get('challenge')
    return url.origin === window.location.origin
      && url.pathname === '/classroom/activate'
      && typeof token === 'string' && token.length >= 32 && token.length <= 256
      ? '/classroom/activate?challenge=' + encodeURIComponent(token)
      : ''
  } catch {
    return ''
  }
}

function ScanQr({ onClose }) {
  const videoRef = useRef(null)
  const navigate = useNavigate()
  const [problem, setProblem] = useState('')
  const [working, setWorking] = useState(true)
  useEffect(() => {
    let running = true
    let stream = null
    let frame = 0
    let busy = false
    async function start() {
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
        if (running) { setProblem('Use your phone camera to scan the QR on the board.'); setWorking(false) }
        return
      }
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: 'environment' },
        })
        if (!running) { stream.getTracks().forEach((track) => track.stop()); return }
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        setWorking(false)
        async function scan() {
          if (!running) return
          if (!busy && videoRef.current?.readyState >= 2) {
            busy = true
            try {
              const result = await detector.detect(videoRef.current)
              for (const item of result) {
                const destination = validActivationUrl(item.rawValue || '')
                if (destination && running) {
                  running = false
                  stream?.getTracks().forEach((track) => track.stop())
                  navigate(destination)
                  return
                }
              }
            } catch { /* Unsupported frame: continue scanning. */ }
            busy = false
          }
          if (running) frame = window.requestAnimationFrame(scan)
        }
        frame = window.requestAnimationFrame(scan)
      } catch {
        stream?.getTracks().forEach((track) => track.stop())
        if (running) { setProblem('Camera unavailable. Scan the board QR using your phone camera.'); setWorking(false) }
      }
    }
    void start()
    return () => {
      running = false
      window.cancelAnimationFrame(frame)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [navigate])

  return <div className="mt-4 rounded-xl border border-line bg-subtle p-4">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-[15px] font-semibold text-ink">Scan classroom QR</h3>
      <button type="button" onClick={onClose} aria-label="Close scanner"
        className="focus-ring grid h-11 w-11 place-items-center rounded-lg border border-line bg-white"><X size={18}/></button>
    </div>
    {working && <p role="status" className="mt-3 flex gap-2 text-[13px] text-muted"><Loader2 size={16} className="animate-spin"/> Starting camera…</p>}
    {problem ? <p role="status" className="mt-3 text-[13px] text-muted">{problem}</p> : null}
    {!problem && <video ref={videoRef} playsInline muted autoPlay
      aria-label="Camera view for classroom QR scanning"
      className="mt-3 max-h-[320px] w-full rounded-lg bg-black object-contain"/>}
    <p className="mt-2 text-[12px] text-muted">Approve only when the class and room match the board.</p>
  </div>
}

function TeacherClassList({ classes }) {
  if (!classes.length) return <p className="text-[13px] text-muted">No active classes are assigned to you here.</p>
  return <div className="divide-y divide-line">
    {classes.map((entry) => <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-[14px] font-semibold text-ink">{entry.name}</p>
        <p className="mt-1 text-[12px] text-muted">
          {[entry.subject, (entry.rooms || []).map((room) => room.name).join(', ')].filter(Boolean).join(' · ') || 'Classroom'}
        </p>
      </div>
      <Link to={'/classes/' + encodeURIComponent(entry.id)}
        className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 text-[13px] font-semibold text-brand">
        Open class <ArrowRight size={16}/>
      </Link>
    </div>)}
  </div>
}

export default function InstitutionTeacherWorkspacePage() {
  const { orgId } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const activeTab = tabs.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'home'
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [scanner, setScanner] = useState(false)
  const [manualCode, setManualCode] = useState('')
  const [manualError, setManualError] = useState('')
  const [manualBusy, setManualBusy] = useState(false)
  const [interruptedLessons, setInterruptedLessons] = useState([])
  const [recoveryError, setRecoveryError] = useState('')
  const [recoveryBusy, setRecoveryBusy] = useState('')
  const [recoveryNotice, setRecoveryNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const [privatePin, setPrivatePin] = useState('')
  const pinRequestVersion = useRef(0)
  const [pinBusy, setPinBusy] = useState(false)
  const [pinError, setPinError] = useState('')
  const [pinIssued, setPinIssued] = useState(false)
  useEffect(() => {
    let alive = true
    setLoading(true); setData(null); setError('')
    void getInstitutionTeacherWorkspace(orgId).then((result) => {
      if (!alive) return
      setLoading(false)
      if (result.ok) {
        setData(result.data)
        setPinIssued(result.data.pin_status === 'issued')
      }
      else setError(result.error || 'Cannot load your institution workspace.')
    })
    return () => { alive = false }
  }, [orgId, revision])

  useEffect(() => {
    let alive = true
    setRecoveryError('')
    setRecoveryNotice('')
    setInterruptedLessons([])
    void loadInterruptedBoardLessons().then((result) => {
      if (!alive) return
      if (!result.ok) {
        setRecoveryError(result.error || 'Could not check interrupted classroom lessons.')
        return
      }
      setInterruptedLessons((result.data?.lessons || []).filter(
        (item) => item.institution_id === orgId,
      ))
    })
    return () => { alive = false }
  }, [orgId, revision])

  useEffect(() => {
    pinRequestVersion.current += 1
    setPinBusy(false)
    setPrivatePin('')
    setPinError('')
  }, [orgId, revision])

  useEffect(() => {
    if (!privatePin) return undefined
    const timeout = window.setTimeout(() => setPrivatePin(''), 30000)
    return () => window.clearTimeout(timeout)
  }, [privatePin])

  const showTab = (id) => {
    setScanner(false)
    setManualCode(''); setManualError('')
    pinRequestVersion.current += 1
    setPinBusy(false)
    setPrivatePin('')
    setParams({ tab: id }, { replace: true })
  }

  async function submitManualCode(event) {
    event.preventDefault()
    if (manualBusy || manualCode.replace(/[^2-9A-HJ-NP-Z]/gi, '').length !== 12) return
    setManualBusy(true); setManualError('')
    const result = await resolveManualShiftCode(manualCode)
    setManualBusy(false)
    if (!result.ok) {
      setManualError(result.error || 'Opening code invalid or expired. Request a fresh code on the board.')
      return
    }
    setManualCode('')
    navigate('/classroom/activate?challenge=' + encodeURIComponent(result.data.challenge))
  }

  async function recoverInterruptedLesson(lesson) {
    if (recoveryBusy || !lesson.recoverable) return
    if (!window.confirm(
      'Commit the last saved checkpoint for ' + lesson.class_name +
      '? Unsaved ink that never reached the server cannot be recovered.',
    )) return
    setRecoveryBusy(lesson.session_id)
    setRecoveryError(''); setRecoveryNotice('')
    const result = await finalizeInterruptedBoardLesson(lesson.session_id)
    setRecoveryBusy('')
    if (!result.ok) {
      setRecoveryError(result.error || 'The interrupted lesson could not be finalized.')
      return
    }
    setInterruptedLessons((current) => current.filter((item) =>
      item.session_id !== lesson.session_id))
    setRecoveryNotice('Last acknowledged classroom checkpoint saved to Class Memory.')
  }

  async function requestPrivatePin({ replace = false } = {}) {
    if (pinBusy) return
    if (replace && !window.confirm(
      'Replace today’s PIN? Your old code will stop working immediately on every room board.',
    )) return
    const ticket = ++pinRequestVersion.current
    setPinBusy(true); setPinError(''); setPrivatePin('')
    const result = await issueMyInstitutionPin(orgId, replace)
    if (ticket !== pinRequestVersion.current) return
    setPinBusy(false)
    if (!result.ok) {
      setPinError(result.error || 'Could not generate your PIN.')
      return
    }
    setPinIssued(true)
    setPrivatePin(result.data.pin)
  }

  async function viewPrivatePin() {
    if (pinBusy || !pinIssued) return
    const ticket = ++pinRequestVersion.current
    setPinBusy(true); setPinError(''); setPrivatePin('')
    const result = await revealMyInstitutionPin(orgId)
    if (ticket !== pinRequestVersion.current) return
    setPinBusy(false)
    if (!result.ok) {
      setPinError(result.error || 'Could not show your PIN. You can explicitly replace it.')
      return
    }
    setPrivatePin(result.data.pin)
  }

  return <WorkspaceShell mode="study" label={data?.display_name || 'Institution teaching'}>
    <main className="app-page-enter ui-container-standard ui-page pb-14">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[12px] font-medium text-brand"><Building2 size={16}/> Institution workspace</p>
          <h1 className="mt-2 text-[27px] font-semibold tracking-tight text-ink">{data?.display_name || 'My institution'}</h1>
        </div>
        <button type="button" aria-label="Refresh institution workspace"
          onClick={() => setRevision((x) => x + 1)}
          className="focus-ring flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 text-[13px] font-semibold text-ink"><RefreshCw size={16}/> Refresh</button>
      </header>

      <nav aria-label="Institution teacher sections" className="mt-6 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button"
          onClick={() => showTab(id)} aria-current={id === activeTab ? 'page' : undefined}
          className={'focus-ring flex min-h-12 shrink-0 items-center gap-2 border-b-2 px-4 text-[14px] font-semibold ' +
            (id === activeTab ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink')}>
          <Icon size={17}/>{label}
        </button>)}
      </nav>

      {loading && <p role="status" className="mt-6 flex items-center gap-2 text-[13px] text-muted"><Loader2 size={18} className="animate-spin"/> Loading your classes…</p>}
      {error && <div role="alert" className="mt-6 rounded-xl border border-danger/30 bg-danger-soft p-4 text-[13px] text-danger-strong">{error}</div>}

      {data && activeTab === 'home' && <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-white p-5">
          <div className="flex items-center gap-3"><LockKeyhole size={20} className="text-brand"/>
            <h2 className="text-[17px] font-semibold text-ink">My PIN for today</h2>
          </div>
          <p className="mt-2 text-[13px] text-muted">Generate a PIN once each morning. Use the same code for your assigned classes, rooms and shifts today. You do not need a new code before every lesson.</p>
          {privatePin ? <div className="mt-4">
            <p className="text-[13px] font-medium text-ink">Today’s PIN</p>
            <p className="mt-2 select-all rounded-xl border border-brand/20 bg-brand-soft px-4 py-3 text-center font-mono text-[26px] font-bold tracking-[0.3em] text-ink">{privatePin}</p>
            <button type="button" onClick={() => setPrivatePin('')} className="focus-ring mt-3 inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-[14px] font-semibold text-brand">Hide PIN</button>
          </div> : <>
            <p className="mt-3 text-[14px] text-muted">{pinIssued
              ? 'Your PIN is ready for today. You can view the same PIN if you forget it.'
              : 'Generate your personal classroom PIN for today.'}</p>
            <button type="button" disabled={pinBusy}
              onClick={() => pinIssued ? viewPrivatePin() : requestPrivatePin()}
              className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-[14px] font-semibold text-white disabled:opacity-50">
              <LockKeyhole size={17}/>{pinBusy ? 'Checking…' : pinIssued ? 'View today’s PIN' : 'Get my PIN'}
            </button>
          </>}
          {pinIssued && <details className="mt-4 rounded-lg border border-line p-3">
            <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-muted">PIN lost or seen by someone else?</summary>
            <p className="mt-2 text-[12px] text-muted">Replace only when necessary. Your current PIN will be revoked across all rooms and shifts; teachers who remember the old code will have to use the replacement.</p>
            <button type="button" disabled={pinBusy} onClick={() => requestPrivatePin({ replace: true })}
              className="focus-ring mt-3 min-h-10 rounded-xl border border-line px-4 text-[13px] font-semibold text-danger-strong disabled:opacity-50">
              Replace PIN
            </button>
          </details>}
          {pinError && <p role="alert" className="mt-3 text-[13px] text-danger-strong">{pinError}</p>}
          <p className="mt-3 text-[12px] text-muted">{privatePin ? 'This code hides after 30 seconds.' : 'Only your materials explicitly shared with the class for presentation are accessible on the smartboard. Your personal Library and teacher-private files stay locked.'}</p>
        </section>
        <section className="rounded-xl border border-line bg-white p-5">
          <div className="flex items-center gap-3"><Camera size={20} className="text-brand"/>
            <h2 className="text-[17px] font-semibold text-ink">When a class is launched · Approve opening</h2></div>
          <p className="mt-2 text-[13px] text-muted">When a coordinator launches a class, any assigned teacher can approve its opening QR or manual code. After approval, the teacher taking the lesson enters their own daily PIN on the smartboard.</p>
          <button type="button" onClick={() => setScanner((s) => !s)}
            className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-[14px] font-semibold text-white">
            <Camera size={17}/> {scanner ? 'Close scanner' : 'Scan board QR'}
          </button>
          {scanner && <ScanQr onClose={() => setScanner(false)}/>}
          <form onSubmit={submitManualCode} className="mt-4 border-t border-line pt-4">
            <label htmlFor="manual-classroom-open-code" className="block text-[13px] font-semibold text-ink">Enter temporary board opening or transfer code</label>
            <input id="manual-classroom-open-code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
              className="focus-ring mt-2 min-h-12 w-full rounded-xl border border-line bg-white px-3 font-mono text-[17px] uppercase tracking-widest text-ink"
              placeholder="XXXX-XXXX-XXXX" maxLength={14} value={manualCode}
              onChange={(event) => { setManualCode(event.target.value.toUpperCase().replace(/[^2-9A-HJ-NP-Z-]/g, '').slice(0, 14)); setManualError('') }}/>
            {manualError && <p role="alert" className="mt-2 text-[12px] text-danger-strong">{manualError}</p>}
            <button type="submit" disabled={manualBusy || manualCode.replace(/[^2-9A-HJ-NP-Z]/g, '').length !== 12}
              className="focus-ring mt-3 min-h-11 rounded-xl bg-brand px-5 text-[13px] font-semibold text-white disabled:opacity-50">
              {manualBusy ? 'Checking code…' : 'Review classroom opening'}
            </button>
            <p className="mt-2 text-[11px] text-muted">The code expires with the board QR. Your daily teaching PIN is different.</p>
          </form>
        </section>
        {(interruptedLessons.length > 0 || recoveryError || recoveryNotice) &&
          <section className="rounded-xl border border-line bg-white p-5 lg:col-span-2" aria-label="Interrupted teaching recovery">
            <h2 className="text-[17px] font-semibold text-ink">Recover interrupted teaching</h2>
            <p className="mt-2 text-[13px] text-muted">If a board disconnected or a shift ended before handoff, finalize the last saved Class Memory checkpoint from your personal account. Unsaved strokes are not recovered.</p>
            {recoveryError && <p role="alert" className="mt-3 text-[13px] text-danger">{recoveryError}</p>}
            {recoveryNotice && <p role="status" className="mt-3 text-[13px] text-success-strong">{recoveryNotice}</p>}
            {interruptedLessons.map((lesson) => <div key={lesson.session_id}
              className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-subtle px-4 py-3">
              <div>
                <p className="text-[14px] font-semibold text-ink">{lesson.class_name}</p>
                <p className="text-[12px] text-muted">{lesson.recoverable
                  ? 'Board session ended — last server checkpoint can be finalized'
                  : 'Board still active — finish and hand over there first'}</p>
              </div>
              <button type="button" disabled={!lesson.recoverable || Boolean(recoveryBusy)}
                onClick={() => recoverInterruptedLesson(lesson)}
                className="focus-ring min-h-11 rounded-xl border border-line bg-white px-4 text-[13px] font-semibold text-brand disabled:opacity-50">
                {recoveryBusy === lesson.session_id ? 'Saving…' : 'Save recovered lesson'}
              </button>
            </div>)}
          </section>}
        <section className="rounded-xl border border-line bg-white p-5 lg:col-span-2">
          <h2 className="text-[17px] font-semibold text-ink">My assigned classes</h2>
          <div className="mt-2"><TeacherClassList classes={data.classes}/></div>
        </section>
        <section className="rounded-xl border border-line bg-white p-5 lg:col-span-2">
          <div className="flex items-center gap-2"><CalendarDays size={18} className="text-brand"/>
            <h2 className="text-[17px] font-semibold text-ink">Today's teaching windows</h2></div>
          {data.shifts?.length ? <div className="mt-3 divide-y divide-line">
            {data.shifts.map((window) => <div key={window.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="text-[14px] font-medium text-ink">
                {data.classes.find((item) => item.id === window.classroom_id)?.name || 'Class'} · {window.label}
              </span>
              <span className="text-[12px] text-muted">{window.status === 'active' ? 'Shift open' : 'Scheduled'}</span>
            </div>)}
          </div> : <p className="mt-2 text-[13px] text-muted">No teaching window set for today. Your coordinator can set one teaching day or several shifts.</p>}
        </section>
      </div>}

      {data && activeTab === 'classes' && <section className="mt-5 rounded-xl border border-line bg-white p-5">
        <h2 className="text-[17px] font-semibold text-ink">My classes</h2>
        <div className="mt-2"><TeacherClassList classes={data.classes}/></div>
      </section>}

      {data && activeTab === 'library' && <section className="mt-5 rounded-xl border border-line bg-white p-5">
        <div className="flex items-center gap-3"><FolderOpen size={20} className="text-brand"/>
          <h2 className="text-[17px] font-semibold text-ink">Preparation library</h2></div>
        <p className="mt-3 text-[13px] text-muted">Prepare materials on your own device. Shared room boards are view-only and cannot upload or edit files.</p>
        <Link to="/library" className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-[13px] font-semibold text-brand">
          Open my preparation library <ArrowRight size={16}/>
        </Link>
      </section>}

      {data && activeTab === 'settings' && <section className="mt-5 rounded-xl border border-line bg-white p-5">
        <h2 className="text-[17px] font-semibold text-ink">Institution account</h2>
        <p className="mt-2 text-[13px] text-muted">You're teaching at {data.display_name}. Your personal Kakshya account remains separate.</p>
        <Link to="/settings/profile" className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-[13px] font-semibold text-brand">
          Account settings <ArrowRight size={16}/>
        </Link>
      </section>}
    </main>
  </WorkspaceShell>
}
