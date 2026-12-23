import DailyBoardPin from '../components/DailyBoardPin'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, Camera, CalendarDays, ChevronRight, BookOpen, Monitor,
  FolderOpen, Loader2, LockKeyhole, RefreshCw, X,
} from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { getInstitutionTeacherWorkspace, issueMyInstitutionPin, revealMyInstitutionPin } from '../lib/institutionApi'
import {
  resolveManualShiftCode, loadInterruptedBoardLessons, finalizeInterruptedBoardLesson, nepalDate, nepalTime,
} from '../lib/classroomAccessApi'

import { verifiedTeacherAgenda, teacherAgendaStatus, verifiedDailyPin, teachingWindowLabel, verifiedBoardRecoveryReceipt } from '../lib/teacherWorkspaceState'
import { classroomOpeningScanDestination } from '../lib/classroomApprovalQr'
import { validOpeningCode, classroomCredentialError } from '../lib/classroomPairingCode'

// Keep existing tab URLs valid without duplicating the main app navigation.
const validTabs = ['home', 'classes', 'library', 'settings']

function ScanQr({ onClose }) {
  const videoRef = useRef(null)
  const navigate = useNavigate()
  const [problem, setProblem] = useState('')
  const [scanNotice, setScanNotice] = useState('')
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
                const destination = classroomOpeningScanDestination(item.rawValue || '', window.location.origin)
                if (destination && running) {
                  running = false
                  stream?.getTracks().forEach((track) => track.stop())
                  navigate(destination)
                  return
                }
              }
              if (running && result.length) setScanNotice('This is not a valid opening QR for this site. Check the board address or use the manual opening code.')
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
    {!problem && scanNotice && <p role="status" className="mt-3 text-[13px] text-muted">{scanNotice}</p>}
    {!problem && <video ref={videoRef} playsInline muted autoPlay
      aria-label="Camera view for classroom QR scanning"
      className="mt-3 max-h-[320px] w-full rounded-lg bg-black object-contain"/>}
    <p className="mt-2 text-[12px] text-muted">Approve only when the class and room match the board.</p>
  </div>
}

function TeacherClassList({ classes, preparation = false, compact = false }) {
  if (!classes.length) return <p className="px-4 py-5 text-[13px] text-muted">No classes assigned yet.</p>
  if (compact) return <ul className="divide-y divide-line">
    {classes.map(entry => <li key={entry.id} className="px-4 py-3">
      <Link to={'/classes/' + encodeURIComponent(entry.id)} className="focus-ring flex items-center gap-3 text-ink hover:text-brand">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><BookOpen size={17} aria-hidden="true"/></span>
        <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{entry.name}</p>{entry.subject && <p className="mt-0.5 text-xs text-muted">{entry.subject}</p>}</div>
        <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden="true"/>
      </Link>
      <Link to={'/classes/' + encodeURIComponent(entry.id) + '/resources'} className="focus-ring ml-12 mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"><FolderOpen size={14} aria-hidden="true"/> Prepare materials</Link>
    </li>)}
  </ul>
  return <div className="divide-y divide-line">
    {classes.map((entry) => <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-ink">{entry.name}</p>
        <p className="mt-1 text-[12px] text-muted">
          {[entry.subject, (entry.rooms || []).map((room) => room.name).join(', ')].filter(Boolean).join(' · ') || 'Classroom'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link to={'/classes/' + encodeURIComponent(entry.id) + '/resources'}
          className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-white px-3 text-[13px] font-semibold text-brand hover:bg-brand-soft">
          <FolderOpen size={16}/> Prepare materials
        </Link>
        {!preparation && <Link to={'/classes/' + encodeURIComponent(entry.id)}
          className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-[13px] font-semibold text-brand hover:bg-brand-soft">
          Open class <ArrowRight size={16}/>
        </Link>}
      </div>
    </div>)}
  </div>
}

export default function InstitutionTeacherWorkspacePage() {
  const { orgId } = useParams()
  return <TeacherWorkspace key={orgId} orgId={orgId}/>
}

function TeacherWorkspace({ orgId }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const activeTab = validTabs.includes(params.get('tab')) ? params.get('tab') : 'home'
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [scanner, setScanner] = useState(false)
  const approvalDialog = useRef(null)
  const approvalTrigger = useRef(null)

  function clearApproval() {
    manualVersion.current += 1
    manualLock.current = false
    setManualBusy(false)
    setManualCode('')
    setManualError('')
    setScanner(false)
  }
  function openApproval() {
    clearApproval()
    setPrivatePin('')
    pinDisclosureVersion.current += 1
    approvalDialog.current?.showModal()
  }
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
  const authEpoch = useRef(0)
  const [authRevision, setAuthRevision] = useState(0)
  const [localDate, setLocalDate] = useState(nepalDate)
  const manualVersion = useRef(0)
  const manualLock = useRef(false)
  const pinLock = useRef(false)
  const pinDisclosureVersion = useRef(0)
  const recoveryLock = useRef(false)
  const currentScope = () => getAuthSession()?.userId || ''
  const isCurrent = (epoch, account) => epoch === authEpoch.current && account === currentScope()

  useLayoutEffect(() => () => {
    authEpoch.current += 1; pinRequestVersion.current += 1; manualVersion.current += 1
  }, [])

  useLayoutEffect(() => subscribeToAuthChanges(() => {
    // A shared device can sign out or switch accounts without unmounting
    // this route. Neither the old PIN nor its class roster may remain visible.
    authEpoch.current += 1
    pinRequestVersion.current += 1; manualVersion.current += 1
    pinLock.current = false; manualLock.current = false; recoveryLock.current = false
    setPrivatePin('')
    setPinIssued(false)
    setPinBusy(false)
    setData(null)
    setError('')
    approvalDialog.current?.close()
    setScanner(false)
    setManualCode('')
    setManualError('')
    setManualBusy(false)
    setInterruptedLessons([])
    setRecoveryError('')
    setRecoveryNotice('')
    setRecoveryBusy('')
    setAuthRevision((value) => value + 1)
  }), [])

  useEffect(() => {
    let alive = true
    const startedEpoch = authEpoch.current, account = currentScope()
    setLoading(true); setData(null); setError('')
    void getInstitutionTeacherWorkspace(orgId).then((result) => {
      if (!alive || !isCurrent(startedEpoch, account)) return
      setLoading(false)
      if (result.ok && verifiedTeacherAgenda(result.data, orgId, localDate, account) && localDate === nepalDate()) {
        setData(result.data)
        setPinIssued(result.data.pin_status === 'issued')
      }
      else setError(result.error || 'Could not verify your institution workspace and daily timetable. Refresh and check your account.')
    })
    return () => { alive = false }
  }, [orgId, revision, authRevision, localDate])

  useEffect(() => {
    let alive = true
    const startedEpoch = authEpoch.current, account = currentScope()
    setRecoveryError('')
    setRecoveryNotice('')
    setInterruptedLessons([])
    void loadInterruptedBoardLessons().then((result) => {
      if (!alive || !isCurrent(startedEpoch, account)) return
      if (!result.ok || !Array.isArray(result.data?.lessons)) {
        setRecoveryError(result.error || 'Could not check interrupted classroom lessons.')
        return
      }
      setInterruptedLessons((result.data?.lessons || []).filter(
        (item) => item.institution_id === orgId,
      ))
    })
    return () => { alive = false }
  }, [orgId, revision, authRevision])

  useEffect(() => {
    pinDisclosureVersion.current += 1
    setPrivatePin('')
    setPinError('')
  }, [orgId, revision, authRevision, localDate])

  useEffect(() => {
    if (!privatePin) return undefined
    const timeout = window.setTimeout(() => setPrivatePin(''), 30000)
    return () => window.clearTimeout(timeout)
  }, [privatePin])

  useEffect(() => {
    const checkDate = () => setLocalDate(nepalDate())
    const hide = () => {
      if (document.visibilityState === 'hidden') {
        pinDisclosureVersion.current += 1
        manualVersion.current += 1; manualLock.current = false
        setPrivatePin(''); setManualBusy(false); setScanner(false)
        approvalDialog.current?.close()
      }
      checkDate()
    }
    const timer = window.setInterval(checkDate, 15000)
    window.addEventListener('focus', checkDate)
    document.addEventListener('visibilitychange', hide)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', checkDate); document.removeEventListener('visibilitychange', hide) }
  }, [])

  useLayoutEffect(() => {
    manualVersion.current += 1; manualLock.current = false
    pinDisclosureVersion.current += 1
    setManualBusy(false); setPrivatePin(''); setScanner(false)
    approvalDialog.current?.close()
  }, [activeTab, localDate])

  const showTab = (id) => {
    if (recoveryLock.current || pinLock.current || manualLock.current) return
    setScanner(false)
    setManualCode(''); setManualError('')
    pinDisclosureVersion.current += 1
    setPrivatePin('')
    setParams({ tab: id }, { replace: true })
  }

  async function submitManualCode(event) {
    event.preventDefault()
    if (manualLock.current || pinLock.current || manualBusy || !validOpeningCode(manualCode)) return
    manualLock.current = true
    const ticket = ++manualVersion.current
    setScanner(false); setPrivatePin(''); setManualBusy(true); setManualError('')
    const startedEpoch = authEpoch.current, account = currentScope()
    const result = await resolveManualShiftCode(manualCode)
    if (!isCurrent(startedEpoch, account) || ticket !== manualVersion.current) return
    manualLock.current = false
    setManualBusy(false)
    if (!result.ok || typeof result.data?.challenge !== 'string' || result.data.challenge.length < 32 || result.data.challenge.length > 256) {
      setManualError(result.error || 'Opening code invalid or expired. Request a fresh code on the board.')
      return
    }
    setManualCode('')
    navigate('/classroom/activate?challenge=' + encodeURIComponent(result.data.challenge))
  }

  async function recoverInterruptedLesson(lesson) {
    if (recoveryLock.current || recoveryBusy || !lesson.recoverable) return
    if (!window.confirm(
      'Commit the last saved checkpoint for ' + lesson.class_name +
      '? Unsaved ink that never reached the server cannot be recovered.',
    )) return
    recoveryLock.current = true
    setRecoveryBusy(lesson.session_id)
    setRecoveryError(''); setRecoveryNotice('')
    const startedEpoch = authEpoch.current, account = currentScope()
    const result = await finalizeInterruptedBoardLesson(lesson.session_id)
    if (!isCurrent(startedEpoch, account)) return
    recoveryLock.current = false
    setRecoveryBusy('')
    if (!result.ok || !verifiedBoardRecoveryReceipt(result.data, lesson.session_id)) {
      setRecoveryError(result.error || 'The recovery save was not confirmed. Retry this lesson to check its Class Memory.')
      return
    }
    setInterruptedLessons((current) => current.filter((item) =>
      item.session_id !== lesson.session_id))
    setRecoveryNotice(result.data.already_finalized
      ? 'This lesson already has a committed Class Memory. No additional lesson was created.'
      : 'Last acknowledged classroom checkpoint saved to Class Memory.')
  }

  async function requestPrivatePin({ replace = false } = {}) {
    if (pinLock.current || pinBusy || manualLock.current || localDate !== nepalDate()) return
    if (replace && !window.confirm(
      'Replace today’s PIN? Your old code will stop working immediately on every room board.',
    )) return
    pinLock.current = true
    const ticket = ++pinRequestVersion.current
    const account = currentScope(), epoch = authEpoch.current
    const disclosure = pinDisclosureVersion.current
    setScanner(false); setPinBusy(true); setPinError(''); setPrivatePin('')
    const result = await issueMyInstitutionPin(orgId, replace)
    if (ticket !== pinRequestVersion.current || !isCurrent(epoch, account)) return
    pinLock.current = false
    setPinBusy(false)
    if (!result.ok) {
      setPinError(result.error || 'Could not generate your PIN.')
      // A failed write may have succeeded on the server. Refresh before another attempt.
      if (result.status === 409 && !replace) setPinIssued(true)
      return
    }
    const pin = verifiedDailyPin(result.data, nepalDate())
    if (!pin || localDate !== nepalDate() || result.data.teacher_id !== account) { setPinError('PIN could not be verified for today. Refresh your workspace.'); return }
    setPinIssued(true)
    if (disclosure === pinDisclosureVersion.current && document.visibilityState !== 'hidden') setPrivatePin(pin)
  }

  async function viewPrivatePin() {
    if (pinLock.current || pinBusy || manualLock.current || !pinIssued || localDate !== nepalDate()) return
    pinLock.current = true
    const ticket = ++pinRequestVersion.current
    const account = currentScope(), epoch = authEpoch.current
    const disclosure = pinDisclosureVersion.current
    setScanner(false); setPinBusy(true); setPinError(''); setPrivatePin('')
    const result = await revealMyInstitutionPin(orgId)
    if (ticket !== pinRequestVersion.current || !isCurrent(epoch, account)) return
    pinLock.current = false
    setPinBusy(false)
    if (!result.ok) {
      setPinError(result.error || 'Could not show your PIN. You can explicitly replace it.')
      return
    }
    const pin = verifiedDailyPin(result.data, nepalDate())
    if (!pin || localDate !== nepalDate()) { setPinError('PIN could not be verified for today. Refresh your workspace.'); return }
    if (disclosure === pinDisclosureVersion.current && document.visibilityState !== 'hidden') setPrivatePin(pin)
  }

  return <WorkspaceShell mode="study" label="Teaching workspace">
    <div className="app-page-enter ui-container-standard ui-page pb-10">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-muted">Teaching workspace</p>
          <h1 className="mt-1 text-[24px] font-semibold tracking-tight break-words text-ink sm:text-[28px]">{data?.display_name || 'My institution'}</h1>
        </div>
        <button type="button" aria-label="Refresh institution workspace" title="Refresh"
          disabled={manualBusy || pinBusy || Boolean(recoveryBusy)} onClick={() => { setPrivatePin(''); approvalDialog.current?.close(); setScanner(false); setRevision((x) => x + 1) }}
          className="ui-icon-button focus-ring shrink-0 rounded-control border border-line bg-white text-muted hover:text-brand">
          <RefreshCw size={17} aria-hidden="true"/>
        </button>
      </header>

      {activeTab !== 'home' && <button type="button" onClick={() => showTab('home')}
        className="focus-ring mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg text-[13px] font-semibold text-brand hover:underline">
        <ArrowRight size={16} className="rotate-180" aria-hidden="true"/> Back to institution
      </button>}

      {loading && <p role="status" className="mt-6 flex items-center gap-2 text-[13px] text-muted"><Loader2 size={18} className="animate-spin"/> Loading your classes…</p>}
      {error && <div role="alert" className="mt-6 rounded-xl border border-danger/30 bg-danger-soft p-4 text-[13px] text-danger-strong">{error}</div>}

      {data && data.local_date === localDate && localDate === nepalDate() && activeTab === 'home' && <div className="mt-5 space-y-4">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 sm:px-5" aria-label="Classroom access">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><Monitor size={20} aria-hidden="true"/></span>
            <div>
              <h2 className="text-sm font-semibold text-ink">Classroom access</h2>
              <p className="mt-0.5 text-xs text-muted">Board access requires separate approval for a new opening.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
            <DailyBoardPin label="Daily board PIN"/>
            <button ref={approvalTrigger} type="button" aria-haspopup="dialog" disabled={pinBusy || manualBusy || Boolean(recoveryBusy)} onClick={openApproval}
              className="focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50">
              <Camera size={16} aria-hidden="true"/> Approve a classroom
            </button>
          </div>
        </section>

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
          <section className="min-w-0 overflow-hidden rounded-xl border border-line bg-white" aria-labelledby="teacher-daily-agenda">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
              <div>
                <h2 id="teacher-daily-agenda" className="text-[17px] font-semibold text-ink">Today’s lessons</h2>
                <p className="mt-1 text-xs text-muted">{new Date(localDate + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kathmandu' })} · Nepal time</p>
              </div>
              <span className="rounded-md bg-subtle px-2.5 py-1.5 text-xs font-medium text-muted">{data.agenda.length} {data.agenda.length === 1 ? 'lesson' : 'lessons'}</span>
            </div>
            {!data.agenda.length ? <div className="flex items-center gap-3 px-5 py-8">
              <CalendarDays size={22} className="shrink-0 text-muted" aria-hidden="true"/>
              <div><p className="text-sm font-semibold text-ink">No lessons scheduled today</p><p className="mt-1 text-xs text-muted">Prepare resources for your assigned classes.</p></div>
            </div> : <>
              <div className="hidden grid-cols-[100px_minmax(0,1fr)_minmax(100px,auto)] gap-4 border-b border-line bg-subtle/60 px-5 py-2 text-xs font-medium text-muted sm:grid">
                <span>Time</span><span>Lesson & room</span><span className="text-right">Status</span>
              </div>
              <ul className="divide-y divide-line">
                {data.agenda.map(period => {
                  const status = teacherAgendaStatus(period)
                  const isTeaching = status === 'Teaching in progress'
                  const isCompleted = status === 'Completed'
                  const attention = status === 'Recovery required' || status === 'Finishing'
                  const hasTimeChange = Date.parse(period.effective_start_at) !== Date.parse(period.scheduled_start_at) || Date.parse(period.effective_end_at) !== Date.parse(period.scheduled_end_at)
                  const className = data.classes.find(item => item.id === period.classroom_id)?.name
                  return <li key={period.id} className="grid grid-cols-[78px_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-4 py-3.5 sm:grid-cols-[100px_minmax(0,1fr)_minmax(100px,auto)] sm:gap-4 sm:px-5">
                    <div className="tabular-nums">
                      <p className="text-sm font-semibold text-ink">{nepalTime(period.effective_start_at)}</p>
                      <p className="mt-0.5 text-xs text-muted">to {nepalTime(period.effective_end_at)}</p>
                      {hasTimeChange && <p className="mt-1 text-xs text-muted">Originally {nepalTime(period.scheduled_start_at)} – {nepalTime(period.scheduled_end_at)}</p>}
                    </div>
                    <div className="min-w-0">
                      <Link to={'/classes/' + encodeURIComponent(period.classroom_id)} className="focus-ring break-words text-sm font-semibold text-ink hover:text-brand">{period.subject}</Link>
                      <p className="mt-0.5 break-words text-xs text-muted">{className}</p>
                      <p className="mt-1 break-words text-xs text-muted">{period.room_source === 'unknown' ? 'Room not confirmed' : (period.room_source === 'bound' ? 'Board: ' : 'Room: ') + period.room_name}</p>
                      {period.room_source === 'unknown' && <span className="sr-only">Check with coordinator</span>}
                    </div>
                    <div className="col-start-2 sm:col-auto sm:text-right">
                      <span className={'inline-block rounded-md px-2 py-1 text-xs font-medium leading-4 ' + (isTeaching || isCompleted ? 'bg-success-soft text-success-strong' : attention ? 'bg-attention-soft text-attention-strong' : 'bg-subtle text-muted')} title={status}>
                        {status === 'Scheduled · not yet recorded' ? 'Scheduled · pending opening' : status === 'Scheduled · recorded' ? 'Scheduled' : status}
                      </span>
                    </div>
                  </li>
                })}
              </ul>
            </>}

          </section>

          <section className="min-w-0 overflow-hidden rounded-xl border border-line bg-white" aria-labelledby="teacher-home-classes">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3.5">
              <h2 id="teacher-home-classes" className="text-[17px] font-semibold text-ink">My classes <span className="ml-1 text-xs font-normal text-muted">{data.classes.length}</span></h2>
              {data.classes.length > 4 && <button type="button" onClick={() => showTab('classes')} className="focus-ring rounded px-2 py-1 text-xs font-semibold text-brand">View all</button>}
            </div>
            <TeacherClassList classes={data.classes.slice(0, 4)} compact/>
            <div className="border-t border-line px-4 py-3"><Link to="/library" className="focus-ring inline-flex items-center gap-2 text-xs font-semibold text-brand"><FolderOpen size={15} aria-hidden="true"/> My Library <ArrowRight size={14} aria-hidden="true"/></Link></div>
          </section>
        </div>

        {(interruptedLessons.length > 0 || recoveryError || recoveryNotice) &&
          <section className="rounded-xl border border-line bg-white p-4 sm:p-5" aria-label="Interrupted teaching recovery">
            <h2 className="text-[17px] font-semibold text-ink">Recover interrupted teaching</h2>
            <p className="mt-2 text-[13px] text-muted">Save the last synced lesson checkpoint. Unsaved work cannot be restored.</p>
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


        <details className="overflow-hidden rounded-xl border border-line bg-white" onToggle={event => {
          if (!event.currentTarget.open) { setPrivatePin(''); pinDisclosureVersion.current += 1 }
        }}>
          <summary className="focus-ring cursor-pointer px-4 py-3 text-sm font-medium text-muted">Board settings & opening records</summary>
          <details className="border-t border-line px-4 py-3">
            <summary className="focus-ring cursor-pointer text-sm font-medium text-muted">Classroom opening records{data.shifts?.length > 0 ? ' (' + data.shifts.length + ')' : ''}</summary>
            {data.shifts?.length > 0 ? <div className="mt-3 divide-y divide-line">
              {data.shifts.map(window => <div key={window.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                <div className="min-w-0"><p className="text-sm font-medium text-ink">{data.classes.find(item => item.id === window.classroom_id)?.name || 'Class'}</p><p className="text-xs text-muted">{window.label}</p></div>
                <div className="text-right text-xs text-muted"><p>{nepalTime(window.opens_at)} – {nepalTime(window.closes_at)}</p><p>{teachingWindowLabel(window.status)}</p></div>
              </div>)}
            </div> : <p className="mt-2 text-xs text-muted">No opening records today. Scheduled lessons may still be awaiting preparation.</p>}
          </details>
          <details className="border-t border-line px-4 py-3" onToggle={event => { if (!event.currentTarget.open) { setPrivatePin(''); pinDisclosureVersion.current += 1 } }}><summary className="focus-ring cursor-pointer text-sm font-medium text-muted">Institution-only PIN (legacy)</summary>
          <p className="mt-2 text-[13px] text-muted">Use your private four-digit PIN on a paired classroom board. Valid on {localDate} in Nepal.</p>
          {privatePin ? <div className="mt-4">
            <p className="mt-2 select-all rounded-xl border border-brand/20 bg-brand-soft px-4 py-3 text-center font-mono text-[26px] font-bold tracking-[0.3em] text-ink">{privatePin}</p>
            <button type="button" onClick={() => setPrivatePin('')} className="focus-ring mt-3 inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-[14px] font-semibold text-brand">Hide PIN</button>
          </div> : <>
            <button type="button" disabled={pinBusy}
              onClick={() => pinIssued ? viewPrivatePin() : requestPrivatePin()}
              className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-[14px] font-semibold text-white disabled:opacity-50">
              <LockKeyhole size={17}/>{pinBusy ? 'Checking…' : pinIssued ? 'View today’s PIN' : 'Get my PIN'}
            </button>
          </>}
          {pinIssued && <details className="mt-4 rounded-lg border border-line p-3">
            <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-muted">PIN lost or seen by someone else?</summary>
            <p className="mt-2 text-[12px] text-muted">Replacing revokes your old PIN on every board.</p>
            <button type="button" disabled={pinBusy} onClick={() => requestPrivatePin({ replace: true })}
              className="focus-ring mt-3 min-h-10 rounded-xl border border-line px-4 text-[13px] font-semibold text-danger-strong disabled:opacity-50">
              Replace PIN
            </button>
          </details>}
          {pinError && <p role="alert" className="mt-3 text-[13px] text-danger-strong">{pinError}</p>}
          {privatePin && <p className="mt-2 text-[12px] text-muted">Hides after 30 seconds.</p>}
          </details>
          <details className="border-t border-line px-4 py-3 text-sm text-muted">
            <summary className="focus-ring cursor-pointer font-medium hover:text-ink">What can the board access?</summary>
            <p className="mt-2">Only class-shared materials are available on the board. Present-only files are available during your authorized lesson; shared files are also available to students. Your personal Library and teacher-private files stay locked.</p>
          </details>
        </details>

        <dialog ref={approvalDialog} aria-labelledby="approval-title" onCancel={clearApproval} onClose={() => { clearApproval(); approvalTrigger.current?.focus() }}
          className="m-auto max-h-[90dvh] w-[min(92vw,440px)] overflow-y-auto rounded-2xl border border-line bg-white p-5 text-ink shadow-app backdrop:bg-black/40 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="approval-title" className="text-lg font-semibold text-ink">Approve a classroom</h2>
            <button type="button" aria-label="Close approval" onClick={() => approvalDialog.current?.close()} className="focus-ring rounded-lg p-2 text-muted hover:bg-subtle"><X size={20}/></button>
          </div>
          <p className="mt-2 text-sm text-muted">Scan the QR displayed on your institution board or enter its opening code.</p>
          <button type="button" disabled={manualBusy || pinBusy} onClick={() => { setPrivatePin(''); setScanner((s) => !s) }}
            className="focus-ring mt-4 flex w-full min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-subtle">
            <Camera size={17}/> {scanner ? 'Close scanner' : 'Scan board QR'}
          </button>
          {scanner && <ScanQr onClose={() => setScanner(false)}/>}
          {!scanner && <form onSubmit={submitManualCode} className="mt-4 border-t border-line pt-4">
            <label htmlFor="manual-classroom-open-code" className="block text-[13px] font-semibold text-ink">Board opening code</label>
            <input id="manual-classroom-open-code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
              className="focus-ring mt-2 min-h-12 w-full rounded-xl border border-line bg-white px-3 font-mono text-[17px] uppercase tracking-widest text-ink"
              placeholder="XXXX-XXXX-XXXX" disabled={manualBusy || pinBusy} value={manualCode}
              onChange={(event) => { setManualCode(event.target.value.toUpperCase()); setManualError('') }}/>
            {(manualError || classroomCredentialError(manualCode, 'opening')) && <p role="alert" className="mt-2 text-[12px] text-danger-strong">{manualError || classroomCredentialError(manualCode, 'opening')}</p>}
            <button type="submit" disabled={manualBusy || pinBusy || !validOpeningCode(manualCode)}
              className="focus-ring mt-3 min-h-11 rounded-xl bg-brand px-5 text-[13px] font-semibold text-white disabled:opacity-50">
              {manualBusy ? 'Checking code…' : 'Review opening'}
            </button>
          </form>}
          <p className="mt-3 text-xs text-muted">Use your daily PIN on the board after approval.</p>

        </dialog>
      </div>}

      {data && activeTab === 'classes' && <section className="mt-5 rounded-xl border border-line bg-white p-5">
        <h2 className="text-[17px] font-semibold text-ink">My classes</h2>
        <div className="mt-2"><TeacherClassList classes={data.classes}/></div>
      </section>}

      {data && activeTab === 'library' && <section className="mt-5 rounded-xl border border-line bg-white p-5">
        <div className="flex items-center gap-3"><FolderOpen size={20} className="text-brand"/>
          <h2 className="text-[17px] font-semibold text-ink">Preparation library</h2></div>
        <p className="mt-3 text-[13px] text-muted">Prepare materials for an assigned class, or organize reusable files in your personal Library. Boards are view-only.</p>
        <div className="mt-4 rounded-xl border border-line p-4">
          <h3 className="font-semibold text-ink">Prepare a class</h3>
          <p className="mt-1 text-[12px] text-muted">Attach your own files and choose Present during class or Share with students to make them available on the board during your authorized turn.</p>
          <TeacherClassList classes={data.classes} preparation/>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-4">
          <div><h3 className="font-semibold text-ink">My Library</h3>
            <p className="mt-1 text-[12px] text-muted">Keep reusable originals private until you attach them to a class.</p></div>
          <Link to="/library" className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-[13px] font-semibold text-brand">
            Open Library <ArrowRight size={16}/>
          </Link>
        </div>
      </section>}

      {data && activeTab === 'settings' && <section className="mt-5 rounded-xl border border-line bg-white p-5">
        <h2 className="text-[17px] font-semibold text-ink">Institution account</h2>
        <p className="mt-2 text-[13px] text-muted">Manage your personal Kakshya account here.</p>
        <Link to="/settings/profile" className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-[13px] font-semibold text-brand">
          Account settings <ArrowRight size={16}/>
        </Link>
      </section>}
    </div>
  </WorkspaceShell>
}
