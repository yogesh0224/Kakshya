import ScheduledMaterials from '../components/ScheduledMaterials'
import './WorkspaceHome.css'
import '../styles/InstitutionPage.css'
import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import DailyBoardPin from '../components/DailyBoardPin'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, Camera, ChevronRight,
  FolderOpen, Loader2, RefreshCw, X,
} from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { getInstitutionTeacherWorkspace } from '../lib/institutionApi'
import {
  resolveManualShiftCode, loadInterruptedBoardLessons, finalizeInterruptedBoardLesson, nepalDate, nepalTime,
} from '../lib/classroomAccessApi'

import { verifiedTeacherAgenda, teacherAgendaStatus, teachingWindowLabel, verifiedBoardRecoveryReceipt } from '../lib/teacherWorkspaceState'
import { classroomOpeningScanDestination } from '../lib/classroomApprovalQr'
import { validOpeningCode, classroomCredentialError } from '../lib/classroomPairingCode'

// Keep existing tab URLs valid without duplicating the main app navigation.
const validTabs = ['home', 'classes', 'library', 'settings']

function ScanQr() {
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
        if (running) { setProblem('Camera scanning is unavailable. Use your phone camera or enter the code.'); setWorking(false) }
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
              if (running && result.length) setScanNotice('This is not a valid opening QR for this site.')
            } catch { /* Unsupported frame: continue scanning. */ }
            busy = false
          }
          if (running) frame = window.requestAnimationFrame(scan)
        }
        frame = window.requestAnimationFrame(scan)
      } catch {
        stream?.getTracks().forEach((track) => track.stop())
        if (running) { setProblem('Camera unavailable. Enter the opening code instead.'); setWorking(false) }
      }
    }
    void start()
    return () => {
      running = false
      window.cancelAnimationFrame(frame)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [navigate])

  return <div className="mt-4">
    {working && <p role="status" className="flex items-center gap-2 py-3 text-sm text-muted"><Loader2 size={16} className="animate-spin"/> Starting camera…</p>}
    {problem ? <p role="status" className="rounded-lg bg-subtle p-3 text-sm text-muted">{problem}</p> : null}
    {!problem && scanNotice && <p role="status" className="mb-2 text-sm text-muted">{scanNotice}</p>}
    {!problem && <video ref={videoRef} playsInline muted autoPlay
      aria-label="Camera view for classroom QR scanning"
      className="max-h-[320px] w-full rounded-lg bg-black object-contain"/>}
    {!problem && !working && <p className="mt-2 text-center text-xs text-muted">Point your camera at the board QR.</p>}
  </div>
}

function TeacherClassList({ classes, preparation = false, compact = false }) {
  if (!classes.length) return <p className="px-4 py-5 text-[13px] text-muted">No classes assigned yet.</p>
  if (compact) return <ul className="teacher-list divide-y divide-line">
    {classes.map(entry => entry.scheduled_only ?
      <li key={entry.id}><span>{entry.name}</span><ScheduledMaterials entry={entry}/></li> :
      <li key={entry.id}>
      <Link to={'/classes/' + encodeURIComponent(entry.id)} className="focus-ring flex min-w-0 items-center gap-2 rounded text-ink hover:text-brand">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold">{entry.name}</p>
          {entry.subject && <p className="mt-0.5 break-words text-[13px] text-muted">{entry.subject}</p>}
        </div>
        <ChevronRight size={15} className="shrink-0 text-muted" aria-hidden="true"/>
      </Link>
      <Link to={'/classes/' + encodeURIComponent(entry.id) + '/resources'}
        aria-label={'Prepare materials for ' + entry.name}
        className="focus-ring inline-flex min-h-10 items-center rounded-lg px-2 text-[13px] font-semibold text-brand hover:bg-brand-soft">
        Materials
      </Link>
    </li>)}
  </ul>
  return <div className="divide-y divide-line">
    {classes.map((entry) => entry.scheduled_only ?
      <div key={entry.id} className="flex items-center justify-between py-3"><span>{entry.name}</span><ScheduledMaterials entry={entry}/></div> :
      <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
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
    approvalDialog.current?.showModal()
    setScanner(true)
  }
  const [manualCode, setManualCode] = useState('')
  const [manualError, setManualError] = useState('')
  const [manualBusy, setManualBusy] = useState(false)
  const [interruptedLessons, setInterruptedLessons] = useState([])
  const [recoveryError, setRecoveryError] = useState('')
  const [recoveryBusy, setRecoveryBusy] = useState('')
  const [recoveryNotice, setRecoveryNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const authEpoch = useRef(0)
  const [authRevision, setAuthRevision] = useState(0)
  const [localDate, setLocalDate] = useState(nepalDate)
  const manualVersion = useRef(0)
  const manualLock = useRef(false)
  const recoveryLock = useRef(false)
  const currentScope = () => getAuthSession()?.userId || ''
  const isCurrent = (epoch, account) => epoch === authEpoch.current && account === currentScope()

  useLayoutEffect(() => () => {
    authEpoch.current += 1; manualVersion.current += 1
  }, [])

  useLayoutEffect(() => subscribeToAuthChanges(() => {
    // A shared device can sign out or switch accounts without unmounting
    // this route. Neither the old PIN nor its class roster may remain visible.
    authEpoch.current += 1
    manualVersion.current += 1
    manualLock.current = false; recoveryLock.current = false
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
    const checkDate = () => setLocalDate(nepalDate())
    const hide = () => {
      if (document.visibilityState === 'hidden') {
        manualVersion.current += 1; manualLock.current = false
        setManualBusy(false); setScanner(false)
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
    setManualBusy(false); setScanner(false)
    approvalDialog.current?.close()
  }, [activeTab, localDate])

  const showTab = (id) => {
    if (recoveryLock.current || manualLock.current) return
    setScanner(false)
    setManualCode(''); setManualError('')
    setParams({ tab: id }, { replace: true })
  }

  async function submitManualCode(event) {
    event.preventDefault()
    if (manualLock.current || manualBusy || !validOpeningCode(manualCode)) return
    manualLock.current = true
    const ticket = ++manualVersion.current
    setScanner(false); setManualBusy(true); setManualError('')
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
    if (!await confirmAction(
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

  const homeVisible = data && data.local_date === localDate && localDate === nepalDate() && activeTab === 'home'
  return <WorkspaceShell mode="home" hideClassShortcuts label="Teaching workspace">
    <div className="institution-page app-page-enter ui-container-standard ui-page pb-10">
      <header className="flex flex-wrap items-center justify-between gap-3" aria-label="Institution workspace header">
        <h1 className="min-w-0 flex-[1_1_280px] break-words ui-page-title text-ink">{data?.display_name || 'My institution'}</h1>
        <div className="flex min-w-0 flex-wrap items-center gap-2" aria-label="Classroom actions">
          {homeVisible && <>
            <Link className="text-sm font-semibold text-brand" to="/institution-routine">My routine</Link>
            <DailyBoardPin label="Daily PIN" compact/>
            <button ref={approvalTrigger} type="button" aria-haspopup="dialog" disabled={manualBusy || Boolean(recoveryBusy)} onClick={openApproval}
              className="focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50">
              <Camera size={16} aria-hidden="true"/> Scan QR
            </button>
          </>}
          <button type="button" aria-label="Refresh institution workspace" title="Refresh"
            disabled={manualBusy || Boolean(recoveryBusy)} onClick={() => { approvalDialog.current?.close(); setScanner(false); setRevision((x) => x + 1) }}
            className="ui-icon-button focus-ring shrink-0 rounded-control border border-line bg-white text-muted hover:text-brand">
            <RefreshCw size={17} aria-hidden="true"/>
          </button>
        </div>
      </header>

      {activeTab !== 'home' && <button type="button" onClick={() => showTab('home')}
        className="focus-ring mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg text-[13px] font-semibold text-brand hover:underline">
        <ArrowRight size={16} className="rotate-180" aria-hidden="true"/> Back to institution
      </button>}

      {loading && <p role="status" className="mt-6 flex items-center gap-2 text-[13px] text-muted"><Loader2 size={18} className="animate-spin"/> Loading your classes…</p>}
      {error && <div role="alert" className="mt-6 rounded-xl border border-danger/30 bg-danger-soft p-4 text-[13px] text-danger-strong">{error}</div>}

      {homeVisible && <div className="mt-4 space-y-4">
        <div className={data.agenda.length ? 'teacher-layout' : 'teacher-layout teacher-free-day'}>
          <section className="teacher-agenda min-w-0 overflow-hidden rounded-xl border border-line bg-white" aria-labelledby="teacher-daily-agenda">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
              <div>
                <h2 id="teacher-daily-agenda" className="ui-section-title text-ink">Today’s lessons</h2>
                <p className="mt-1 text-xs text-muted">{new Date(localDate + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kathmandu' })} · Nepal time</p>
              </div>

            </div>
            {!data.agenda.length ? (
              <p className="px-5 py-3 text-sm text-muted">No lessons scheduled today</p>
            ) : <>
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
                  const assignedClass = data.classes.find(item => item.id === period.classroom_id)
                  const className = assignedClass?.name
                  return <li key={period.id} className="grid grid-cols-[78px_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-4 py-3.5 sm:grid-cols-[100px_minmax(0,1fr)_minmax(100px,auto)] sm:gap-4 sm:px-5">
                    <div className="tabular-nums">
                      <p className="text-sm font-semibold text-ink">{nepalTime(period.effective_start_at)}</p>
                      <p className="mt-0.5 text-xs text-muted">to {nepalTime(period.effective_end_at)}</p>
                      {hasTimeChange && <p className="mt-1 text-xs text-muted">Originally {nepalTime(period.scheduled_start_at)} – {nepalTime(period.scheduled_end_at)}</p>}
                    </div>
                    <div className="min-w-0">
                      {assignedClass?.scheduled_only ? <strong>{period.subject}</strong> :
                        <Link to={'/classes/' + encodeURIComponent(period.classroom_id)} className="focus-ring break-words text-sm font-semibold text-ink hover:text-brand">{period.subject}</Link>}
                      <p className="mt-0.5 break-words text-xs text-muted">{className}</p>
                      <p className="mt-1 break-words text-xs text-muted">{period.room_source === 'unknown' ? 'Room not confirmed' : (period.room_source === 'bound' ? 'Board: ' : 'Room: ') + period.room_name}</p>
                      {period.room_source === 'unknown' && <span className="sr-only">Check with coordinator</span>}
                    </div>
                    <div className="col-start-2 sm:col-auto sm:text-right">
                      <span className={'inline-block rounded-md px-2 py-1 text-xs font-medium leading-4 ' + (isTeaching || isCompleted ? 'bg-success-soft text-success-strong' : attention ? 'bg-attention-soft text-attention-strong' : 'bg-subtle text-muted')} title={status}>
                        {status === 'Scheduled · not yet recorded' ? 'Pending opening' : status === 'Scheduled · recorded' ? 'Scheduled' : status}
                      </span>
                    </div>
                  </li>
                })}
              </ul>
            </>}

          </section>

          <section className="min-w-0 overflow-hidden rounded-xl border border-line bg-white" aria-labelledby="teacher-home-classes">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3.5">
              <h2 id="teacher-home-classes" className="ui-section-title text-ink">My classes <span className="ml-1 text-xs font-normal text-muted">{data.classes.length}</span></h2>
              <div className="flex flex-wrap items-center gap-3">
                <Link to="/library" className="focus-ring inline-flex min-h-10 items-center gap-2 rounded text-[13px] font-semibold text-brand"><FolderOpen size={15} aria-hidden="true"/> My Library</Link>
                {data.classes.length > 4 && <button type="button" onClick={() => showTab('classes')} className="focus-ring rounded px-2 py-1 text-xs font-semibold text-brand">View all</button>}
              </div>
            </div>
            <TeacherClassList classes={data.classes.slice(0, 4)} compact/>
          </section>
        </div>

        {(interruptedLessons.length > 0 || recoveryError || recoveryNotice) &&
          <section className="rounded-xl border border-line bg-white p-4 sm:p-5" aria-label="Interrupted teaching recovery">
            <h2 className="text-[17px] font-semibold text-ink">Recover interrupted teaching</h2>
            <p className="mt-2 text-[13px] text-muted">Save the last synced lesson checkpoint. Unsaved work cannot be restored.</p>
            {recoveryError && <FeedbackToast message={recoveryError} tone="error" onDismiss={() => setRecoveryError('')} />}
            {recoveryNotice && <FeedbackToast message={recoveryNotice} onDismiss={() => setRecoveryNotice('')} />}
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


        <details className="teacher-board">
          <summary className="focus-ring cursor-pointer rounded-lg py-3 text-sm font-semibold text-muted"><ChevronRight size={16} aria-hidden="true"/> Board details</summary>
          <section className="border-t border-line px-4 py-3">
            <h3 className="text-sm font-semibold text-ink">Classroom opening records{data.shifts?.length > 0 ? ' (' + data.shifts.length + ')' : ''}</h3>
            {data.shifts?.length > 0 ? <div className="mt-3 divide-y divide-line">
              {data.shifts.map(window => <div key={window.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                <div className="min-w-0"><p className="text-sm font-medium text-ink">{data.classes.find(item => item.id === window.classroom_id)?.name || 'Class'}</p><p className="text-xs text-muted">{window.label}</p></div>
                <div className="text-right text-xs text-muted"><p>{nepalTime(window.opens_at)} – {nepalTime(window.closes_at)}</p><p>{teachingWindowLabel(window.status)}</p></div>
              </div>)}
            </div> : <p className="mt-2 text-xs text-muted">No opening records today. Scheduled lessons may still be awaiting preparation.</p>}
          </section>
          <section className="border-t border-line px-4 py-3 text-sm text-muted">
            <h3 className="font-semibold text-ink">What can the board access?</h3>
            <p className="mt-2">Only class-shared materials are available on the board. Present-only files are available during your authorized lesson; shared files are also available to students. Your personal Library and teacher-private files stay locked.</p>
          </section>
        </details>

        <dialog ref={approvalDialog} aria-label="Classroom approval" onCancel={clearApproval} onClose={() => { clearApproval(); approvalTrigger.current?.focus() }}
          className="m-auto max-h-[90dvh] w-[min(92vw,440px)] overflow-y-auto rounded-2xl border border-line bg-white p-5 text-ink shadow-app backdrop:bg-black/40 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="approval-title" className="text-lg font-semibold text-ink">{scanner ? 'Scan QR' : 'Enter opening code'}</h2>
            <button type="button" aria-label="Close approval" onClick={() => approvalDialog.current?.close()} className="focus-ring rounded-lg p-2 text-muted hover:bg-subtle"><X size={20}/></button>
          </div>
          {scanner && <ScanQr/>}
          {!scanner && <form onSubmit={submitManualCode} className="mt-4">
            <label htmlFor="manual-classroom-open-code" className="block text-[13px] font-semibold text-ink">Board opening code</label>
            <input id="manual-classroom-open-code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
              className="focus-ring mt-2 min-h-12 w-full rounded-xl border border-line bg-white px-3 font-mono text-[17px] uppercase tracking-widest text-ink"
              placeholder="XXXX-XXXX-XXXX" disabled={manualBusy} value={manualCode}
              onChange={(event) => { setManualCode(event.target.value.toUpperCase()); setManualError('') }}/>
            {(manualError || classroomCredentialError(manualCode, 'opening')) && <p role="alert" className="mt-2 text-[12px] text-danger-strong">{manualError || classroomCredentialError(manualCode, 'opening')}</p>}
            <button type="submit" disabled={manualBusy || !validOpeningCode(manualCode)}
              className="focus-ring mt-3 w-full min-h-11 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white disabled:opacity-50">
              {manualBusy ? 'Checking code…' : 'Review opening'}
            </button>
          </form>}
          <button type="button" disabled={manualBusy} onClick={() => { setManualCode(''); setManualError(''); setScanner((value) => !value) }}
            className="focus-ring mt-4 block w-full rounded-lg border border-line px-3 py-2.5 text-sm font-semibold text-brand hover:bg-brand-soft">
            {scanner ? 'Enter code instead' : 'Scan QR instead'}
          </button>
          <p className="mt-3 text-center text-xs text-muted">Approve, then enter your PIN on the board.</p>

        </dialog>
      </div>}

      {data && activeTab === 'classes' && <section className="mt-5 rounded-xl border border-line bg-white p-5">
        <h2 className="ui-section-title text-ink">My classes</h2>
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
