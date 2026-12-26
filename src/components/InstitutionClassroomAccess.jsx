import FeedbackToast from './FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { classroomSection, classroomDestination } from '../lib/institutionSection'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import TimetableWorkspace from './TimetableWorkspace'
import { verifyTeacherReadiness, teacherReadinessDirectory } from '../lib/teacherReadiness'
import { classifyCoordinatorDayPlan, verifiedCoordinatorDayPlan, coordinatorRepairSection, manualOpeningTarget, verifiedManualOpeningReceipt } from '../lib/coordinatorDayPlan'
import { firstClassRoomStep } from '../lib/institutionFirstClass'
import { resolveShiftLaunchRoom } from '../lib/classroomLaunchRoom'
import { verifiedBoardApprovalReceipt } from '../lib/boardPairApproval'
import { validBoardConnectionCode, classroomCredentialError } from '../lib/classroomPairingCode'
import { getAuthRevision, getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import {
  ArrowRight, CalendarDays, Check, Copy, KeyRound, LockKeyhole,
  MonitorUp, Plus, RefreshCw, X, Loader2, AlertCircle, UsersRound, ChevronDown,
} from 'lucide-react'
import {
  loadClassShifts, prepareImmediateClass,
  approveBoardConnection, loadRoomDevices, createRoomDevice, issueRoomPairCode, revokeRoomDevice,
  editRoomDevice, removeRoomDevice, restoreRoomDevice, launchRoomShift,
  previewInstitutionDay, launchInstitutionDay,
  updateRoomClasses, loadTeacherPinReadiness,
  nepalDate, nepalTime,
} from '../lib/classroomAccessApi'

const input = 'focus-ring min-h-11 w-full rounded-xl border border-[#DDE5F0] bg-white px-3.5 text-[14px] font-medium text-ink placeholder:text-[#9CA8B8] focus:border-brand'
const button = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#155EEF] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#0E4DCF] disabled:cursor-not-allowed disabled:opacity-50'
const outline = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[14px] font-semibold text-[#344054] transition-colors hover:bg-[#F5F8FE] disabled:cursor-not-allowed disabled:opacity-50'
const roomPresenceLabel = (room) => {
  if (!room.paired) return 'Needs pairing'
  if (room.connection_status === 'online') return 'Paired · Online'
  if (room.connection_status === 'offline') return 'Paired · Offline'
  return 'Paired · connection unknown'
}
const roomLabel = (name) => {
  const value = String(name || '').trim()
  return /^\d/.test(value) ? 'Room ' + value : value || 'Room'
}

function Field({ label, children, help }) {
  return <label className="block min-w-0">
    <span className="mb-1.5 block text-[13px] font-semibold text-[#475467]">{label}</span>
    {children}
    {help && <span className="mt-1 block text-[11px] leading-relaxed text-muted">{help}</span>}
  </label>
}

function RoomDialog({ title, onClose, children }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement
    const overflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    dialog.querySelector('input')?.focus()
    return () => {
      if (dialog.open) dialog.close()
      document.body.style.overflow = overflow
      if (previous?.isConnected && !previous.disabled) previous.focus()
      else document.getElementById('board-section-title')?.focus()
    }
  }, [])
  return <dialog ref={ref} aria-labelledby="room-dialog-title" aria-modal="true"
    onCancel={(event) => { event.preventDefault(); onClose() }}
    className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-[580px] overflow-y-auto rounded-2xl border border-line bg-white p-5 text-ink shadow-xl backdrop:bg-[#0D1730]/50 sm:p-6">
    <header className="mb-4 flex items-start justify-between gap-3">
      <h3 id="room-dialog-title" className="text-[20px] font-bold tracking-tight">{title}</h3>
      <button type="button" aria-label="Close room form" className={outline + ' !min-h-9 !px-2'} onClick={onClose}><X size={17}/></button>
    </header>
    {children}
  </dialog>
}

function RoomClassChoices({ classes, ids, setIds, disabled }) {
  const [query, setQuery] = useState('')
  const matches = classes.filter((klass) => klass.name.toLowerCase().includes(query.trim().toLowerCase()))
  return <fieldset disabled={disabled} className="mt-4 min-w-0">
    <legend className="text-[13px] font-semibold text-ink">Classes allowed in this room</legend>
    <p className="mt-1 text-[12px] leading-5 text-muted">Select the academic classes that use this physical room. Teaching times are set separately in Schedule.</p>
    {classes.length > 5 && <input aria-label="Find a class" type="search" className={input + ' mt-2'} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a class"/>}
    <p role="status" className="mt-2 text-[12px] font-medium text-muted">{ids.length} selected</p>
    <div className="mt-2 max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line">
      {matches.map((klass) => <label key={klass.id} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-[13px]">
        <input type="checkbox" checked={ids.includes(klass.id)} onChange={(event) => setIds((old) => event.target.checked
          ? [...old, klass.id] : old.filter((id) => id !== klass.id))}/>
        <span className="min-w-0 break-words">{klass.name}</span>
      </label>)}
      {!matches.length && <p className="p-3 text-[12px] text-muted">{classes.length ? 'No matching classes.' : 'Create an academic class before adding a teaching room.'}</p>}
    </div>
  </fieldset>
}

function SecretDialog({ secret, onClose }) {
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  useEffect(() => {
    if (!secret) return undefined
    setCopied(false); setCopyFailed(false)
    const previous = document.activeElement
    const dialog = dialogRef.current
    const overflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    function onKeyDown(event) {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusable = [...dialogRef.current.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')]
      if (!focusable.length) return
      if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable[focusable.length - 1].focus() }
      else if (!event.shiftKey && document.activeElement === focusable[focusable.length - 1]) { event.preventDefault(); focusable[0].focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (dialog.open) dialog.close()
      document.body.style.overflow = overflow
      if (previous?.isConnected && !previous.disabled) previous.focus()
      else document.getElementById('board-section-title')?.focus()
    }
  }, [Boolean(secret)])
  if (!secret) return null
  const pairing = secret.type === 'room'
  const sharedPin = secret.type === 'shared-pin'
  async function copy() {
    try {
      await navigator.clipboard.writeText(secret.value)
      setCopied(true); setCopyFailed(false)
    } catch { setCopied(false); setCopyFailed(true) }
  }
  return <dialog ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="issued-secret-title"
    onCancel={(event) => { event.preventDefault(); onClose() }}
    className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-[490px] overflow-y-auto rounded-2xl border border-line bg-white p-6 text-ink shadow-xl backdrop:bg-[#0A1530]/65 sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand">{pairing ? <MonitorUp size={20}/> : <KeyRound size={20}/>}</div>
        <button ref={closeRef} type="button" className="focus-ring rounded-lg p-2 text-muted hover:bg-subtle" aria-label="Close secret" onClick={onClose}><X size={19}/></button>
      </div>
      <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.12em] text-brand">{pairing ? 'ROOM BOARD SETUP' : sharedPin ? 'TEACHING PIN' : 'CLASS ACCOUNT'}</p>
      <h2 id="issued-secret-title" className="mt-1 text-[21px] font-bold tracking-tight text-ink">
        {pairing ? 'Setup code for ' + roomLabel(secret.name) : sharedPin ? 'Today’s teaching PIN' : 'Class account details'}
      </h2>
      <p className="mt-2 text-[13px] leading-6 text-muted">
        {pairing ? 'On the classroom computer or smartboard, open the board screen and enter this setup code — not the 4-digit teaching PIN.' : sharedPin ? 'For assigned teachers after a shift opens. Keep it private.' : 'Keep this password private.'}
      </p>
      {pairing && <ol className="mt-4 space-y-2 text-[13px] leading-5 text-ink">
        <li>1. Open <strong>{window.location.origin}/classroom</strong> on the room device, in its own browser profile.</li>
        <li>2. Enter the setup code below and confirm on the board.</li>
        <li>3. Return here and refresh rooms to check pairing status.</li>
      </ol>}
      {!pairing && <p className="mt-4 text-[12px] text-muted">{sharedPin ? 'Teaching date: ' : 'Login ID: '}{secret.name}</p>}
      <div className="mt-4 rounded-xl border border-[#CFE0FE] bg-brand-soft px-4 py-5 text-center">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#60718C]">{pairing ? 'ROOM SETUP CODE · ONE USE' : sharedPin ? '4-DIGIT TEACHING PIN' : 'PASSWORD'}</p>
        <p className={'mt-2 select-all break-all font-mono font-bold text-ink ' + (sharedPin ? 'text-[28px] tracking-[0.25em]' : 'text-[15px] tracking-[0.05em] sm:text-[17px]')}>{secret.value}</p>
      </div>
      <p className="mt-4 text-[12px] leading-5 text-[#67572B]">
        {pairing ? 'Expires in 10 minutes. Pairing remains valid after setup, but does not guarantee the board is currently online.' : sharedPin ? 'Shown once. Rotate it if someone else has seen it.' : 'Shown once. Store it securely.'}
      </p>
      {copyFailed && <FeedbackToast tone="error" message="Could not copy the code." onDismiss={() => setCopyFailed(false)} />}
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className={outline + ' flex-1'} onClick={copy}>{copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? 'Copied' : pairing ? 'Copy setup code' : sharedPin ? 'Copy PIN' : 'Copy password'}</button>
        <button type="button" className={button + ' flex-1'} onClick={onClose}>Done</button>
      </div>
  </dialog>
}

export default function InstitutionClassroomAccess({ orgId, classes = [], teacherAssignment, firstSetup = null, initialClassId = '', initialOpenSetup = false, onOpenClasses, onOpenPeople, onRegisterExitGuard }) {
  const [scheduleParams, setScheduleParams] = useSearchParams()
  // Restore the class encoded in a direct timetable link on the first render,
  // instead of fetching an unrelated class and resetting the loading gate.
  const classId = scheduleParams.get('ttClass') || initialClassId
  const scheduleView = scheduleParams.get('ttView')
  const fullSchedulePage = ['weekly', 'date'].includes(scheduleView)
  const scheduleExitGuardRef = useRef(null)
  const roomExitGuardRef = useRef(null)
  const registerScheduleExitGuard = useCallback((guard) => { scheduleExitGuardRef.current = guard }, [])
  useLayoutEffect(() => {
    const guard = async () => await roomExitGuardRef.current?.() !== false && await scheduleExitGuardRef.current?.() !== false
    guard.needsConfirmation = () => Boolean(roomExitGuardRef.current?.needsConfirmation?.() || scheduleExitGuardRef.current?.needsConfirmation?.())
    onRegisterExitGuard?.(guard)
    return () => onRegisterExitGuard?.(null)
  }, [onRegisterExitGuard])
  const selected = classes.find((item) => item.id === classId) || classes[0] || null
  const [shifts, setShifts] = useState([])
  const [shiftId, setShiftId] = useState('')
  const [busy, setBusy] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [availability, setAvailability] = useState('loading')
  const [loadedKey, setLoadedKey] = useState('')
  const loadVersionRef = useRef(0)
  const [secret, setSecret] = useState(null)
  const [roomDevices, setRoomDevices] = useState([])
  const [roomsLoading, setRoomsLoading] = useState(true)
  const [roomsReady, setRoomsReady] = useState(false)
  const [roomsReadError, setRoomsReadError] = useState('')
  const roomsReadVersion = useRef(0)
  const roomsReadPending = useRef(false)
  const roomsPresenceCheckedAt = useRef(0)
  const roomsOrgRef = useRef('')
  const roomActionRef = useRef(false)
  const [roomFilter, setRoomFilter] = useState('all')
  const [roomError, setRoomError] = useState('')
  const [roomFormOpen, setRoomFormOpen] = useState(false)
  const [connectRoom, setConnectRoom] = useState(null)
  const [connectCode, setConnectCode] = useState('')
  const [connectApproved, setConnectApproved] = useState(false)
  const [connectUncertain, setConnectUncertain] = useState(false)
  const connectionScope = useRef(null)
  const connectionVersion = useRef(0)
  useLayoutEffect(() => {
    const clear = () => {
      connectionVersion.current += 1; connectionScope.current = null
      setConnectRoom(null); setConnectCode(''); setConnectApproved(false); setConnectUncertain(false)
    }
    clear()
    const unsubscribe = subscribeToAuthChanges(clear)
    return () => { connectionVersion.current += 1; connectionScope.current = null; unsubscribe() }
  }, [orgId])
  const [editingRoomId, setEditingRoomId] = useState('')
  const [editingRoomName, setEditingRoomName] = useState('')
  const [roomSearch, setRoomSearch] = useState('')
  const [launchRooms, setLaunchRooms] = useState({})
  const [editingClassIds, setEditingClassIds] = useState([])
  const [roomName, setRoomName] = useState('')
  const [roomClassIds, setRoomClassIds] = useState([])
  const [teacherPinReadiness, setTeacherPinReadiness] = useState({ key: '', localDate: '', assignedCount: 0, rows: [], ineligible: [], loading: true, error: '' })
  const teacherReadVersion = useRef(0)
  const [pinDate, setPinDate] = useState(nepalDate)
  const [teacherSearch, setTeacherSearch] = useState('')
  const [teacherFilter, setTeacherFilter] = useState('all')
  const setupSection = classroomSection(scheduleParams)
  const coordinatorMode = setupSection === 'today' ? 'today' : 'manage'
  const roomsWorkspace = coordinatorMode === 'manage' && setupSection === 'rooms'
  const teacherWorkspace = coordinatorMode === 'manage' && setupSection === 'teachers'
  const [classToolsOpen, setClassToolsOpen] = useState(Boolean(initialOpenSetup))
  const [dayPlan, setDayPlan] = useState({ ready: [], skipped: [], loading: true, error: '' })
  const dayReadVersion = useRef(0)
  const dayLaunchLock = useRef(false)
  const dayScope = useRef(null)
  useLayoutEffect(() => {
    const clear = () => { dayScope.current = null; dayReadVersion.current += 1; setDayPlan({ ready: [], skipped: [], loading: false, error: 'Refresh classroom status.' }); setDayLaunchReceipt(null); setDayLaunchError('') }
    const unsubscribe = subscribeToAuthChanges(clear)
    return () => { dayScope.current = null; dayReadVersion.current += 1; unsubscribe() }
  }, [orgId])
  const [quickDraft, setQuickDraft] = useState(null)
  const [quickError, setQuickError] = useState('')
  const [quickReceipt, setQuickReceipt] = useState(null)
  const quickScope = useRef(null)
  useLayoutEffect(() => {
    const clear = () => { quickScope.current = null; setQuickDraft(null); setQuickReceipt(null); setQuickError('') }
    clear()
    const unsubscribe = subscribeToAuthChanges(clear)
    return () => { quickScope.current = null; unsubscribe() }
  }, [orgId])
  const [dayLaunchError, setDayLaunchError] = useState('')
  const [dayLaunchReceipt, setDayLaunchReceipt] = useState(null)
  const [setupFocus, setSetupFocus] = useState('')
  const workspaceNavRef = useRef(null)
  const previousWorkspaceRef = useRef('')
  const [date, setDate] = useState(nepalDate)
  const [timetableOpenToken, setTimetableOpenToken] = useState(0)
  const visibleSchoolDate = coordinatorMode === 'today' ? pinDate : date
  const dayShifts = shifts.filter((item) => item.local_date === visibleSchoolDate)
  const runnableDayShifts = dayShifts.filter((item) => item.status !== 'cancelled')
  const roomDirectoryVerified = roomsReady && !roomsLoading && !roomsReadError && roomsOrgRef.current === orgId
  const classRooms = roomDirectoryVerified ? roomDevices.filter((room) =>
    room.enabled && room.classes?.some((klass) => klass.id === selected?.id)) : []
  const quickClass = classes.find(klass => klass.id === quickDraft?.classId)
  const quickRooms = roomDirectoryVerified ? roomDevices.filter(room => room.enabled && room.classes?.some(klass => klass.id === quickClass?.id)) : []
  const quickRoom = quickRooms.find(room => room.id === quickDraft?.roomId)
  const pairedClassRooms = classRooms.filter((room) => room.paired)
  const activeRooms = roomDevices.filter((room) => room.enabled)
  const connectedRooms = activeRooms.filter((room) => room.paired)
  const onlineRooms = connectedRooms.filter((room) => room.connection_status === 'online')
  const roomsToPair = activeRooms.filter((room) => !room.paired)
  const currentShift = dayShifts.find((item) => item.id === shiftId) || dayShifts[0] || null
  const teachers = selected?.teachers || []
  const requestedKey = selected && orgId ? orgId + '/' + selected.id : ''
  const teacherReadinessKnown = Boolean(requestedKey) && teacherPinReadiness.key === requestedKey
    && teacherPinReadiness.localDate === pinDate && pinDate === nepalDate()
    && !teacherPinReadiness.loading && !teacherPinReadiness.error
  const teacherDirectory = teacherReadinessKnown
    ? teacherReadinessDirectory(teacherPinReadiness, teachers) : null
  const teacherLaunchAllowed = teacherReadinessKnown && teacherPinReadiness.rows.length > 0
  const rosterKey = teachers.map((teacher) => String(teacher.id)).sort().join(',')
  const visibleTeachers = (teacherDirectory?.rows || []).filter((teacher) =>
    (teacherFilter === 'all' || teacher.status === teacherFilter)
      && teacher.name.toLowerCase().includes(teacherSearch.trim().toLowerCase()))
  const ready = availability === 'ready' && loadedKey === requestedKey
  const scheduleReadAllowed = Boolean(selected) && coordinatorMode === 'manage'
    && setupSection === 'schedule'
    && !['disabled', 'forbidden', 'unauthorized'].includes(availability)
  useEffect(() => {
    const version = ++loadVersionRef.current
    if (!selected?.id || !orgId) {
      setShifts([]); setShiftId(''); setLoadedKey(''); setAvailability('ready'); return undefined
    }
    setLoading(true); setLoadedKey(''); setAvailability('loading'); setError(''); setShifts([]); setShiftId('')
    loadClassShifts(orgId, selected.id).then((result) => {
      if (version !== loadVersionRef.current) return
      setLoading(false)
      setAvailability(result.ok ? 'ready' : result.kind || 'error')
      if (!result.ok) { setLoadedKey(''); setError(result.error); return }
      setLoadedKey(orgId + '/' + selected.id)
      const next = result.data?.shifts || []
      setShifts(next)
      setShiftId(next.find((s) => s.local_date === visibleSchoolDate)?.id || next[0]?.id || '')
    }).catch(() => {
      if (version !== loadVersionRef.current) return
      setLoading(false)
      setAvailability('error')
      setLoadedKey('')
      setError('Could not load classroom records. Please retry.')
    })
    return () => { loadVersionRef.current += 1 }
  }, [orgId, selected?.id, pinDate])

  useLayoutEffect(() => {
    roomsOrgRef.current = orgId
    roomsPresenceCheckedAt.current = 0
    setRoomDevices([]); setRoomsReady(false); setRoomsReadError('')
    setRoomsLoading(Boolean(orgId))
    if (!orgId) return undefined
    void refreshRooms()
    const expirePresence = () => {
      if (Date.now() - roomsPresenceCheckedAt.current <= 45000) return
      setRoomDevices((rows) => rows.some((room) => room.paired &&
        ['online', 'offline'].includes(room.connection_status))
        ? rows.map((room) => room.paired ? { ...room, connection_status: 'unknown' } : room)
        : rows)
    }
    const poll = () => {
      if (document.visibilityState === 'hidden') return
      expirePresence()
      if (roomsReadPending.current || roomActionRef.current) return
      void refreshRooms({ silent: true })
    }
    const timer = window.setInterval(poll, 30000)
    const expiryTimer = window.setInterval(expirePresence, 5000)
    document.addEventListener('visibilitychange', poll)
    return () => {
      roomsOrgRef.current = ''
      roomsReadVersion.current += 1
      roomsReadPending.current = false
      window.clearInterval(timer)
      window.clearInterval(expiryTimer)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [orgId])

  useEffect(() => {
    const updateDate = () => setPinDate(nepalDate())
    const timer = window.setInterval(updateDate, 30000)
    window.addEventListener('focus', updateDate)
    document.addEventListener('visibilitychange', updateDate)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', updateDate); document.removeEventListener('visibilitychange', updateDate) }
  }, [])

  // Readiness belongs to the selected class, not to its shift-fetch lifecycle.
  // Layout cleanup invalidates the old class before the new screen can act.
  useLayoutEffect(() => {
    setTeacherSearch(''); setTeacherFilter('all')
    if (!requestedKey) return undefined
    void refreshTeacherPins()
    return () => { teacherReadVersion.current += 1 }
  }, [requestedKey, pinDate, rosterKey, teacherWorkspace])

  async function refreshDayPlan() {
    if (!orgId) return
    const version = ++dayReadVersion.current
    const authRevision = getAuthRevision()
    dayScope.current = null
    const expectedDate = nepalDate()
    setDayPlan({ ready: [], skipped: [], loading: true, error: '' })
    try {
      const result = await previewInstitutionDay(orgId)
      if (version !== dayReadVersion.current || getAuthRevision() !== authRevision) return
      if (expectedDate !== nepalDate()) { setPinDate(nepalDate()); return }
      const verified = result.ok && verifiedCoordinatorDayPlan(result.data, expectedDate)
      if (verified) dayScope.current = { orgId, authRevision, version }
      setDayPlan(verified || { ready: [], skipped: [], loading: false,
        error: result.error || 'Could not verify today’s classroom status. Refresh to try again.' })
    } catch {
      if (version === dayReadVersion.current) setDayPlan({ ready: [], skipped: [], loading: false,
        error: 'Could not load today’s classroom status. Check your connection.' })
    }
  }

  useEffect(() => {
    if (!orgId || coordinatorMode !== 'today') return undefined
    setDayLaunchReceipt(null); setDayLaunchError('')
    void refreshDayPlan()
    const refreshOnFocus = () => { if (!dayLaunchLock.current && document.visibilityState !== 'hidden') void refreshDayPlan() }
    window.addEventListener('focus', refreshOnFocus)
    document.addEventListener('visibilitychange', refreshOnFocus)
    return () => {
      dayReadVersion.current += 1
      window.removeEventListener('focus', refreshOnFocus)
      document.removeEventListener('visibilitychange', refreshOnFocus)
    }
  }, [orgId, coordinatorMode, pinDate])

  function openQuickClass(klass = selected, preferredRoomId = null) {
    if (!klass || busy || !roomDirectoryVerified) return
    const rooms = roomDevices.filter(room => room.enabled && room.classes?.some(item => item.id === klass.id))
    const room = rooms.find(item => item.id === preferredRoomId) || rooms.find(item => item.paired) || rooms[0]
    const teacher = klass.teachers?.length === 1 ? klass.teachers[0] : null
    quickScope.current = { orgId, authRevision: getAuthRevision() }
    setQuickError('')
    setQuickReceipt(null)
    setQuickDraft({ classId: klass.id, roomId: room?.id || '', teacherId: teacher?.id || '', subject: typeof klass.subject === 'string' ? klass.subject.slice(0, 80) : '', duration: 45 })
  }
  async function submitQuickClass(event) {
    event.preventDefault()
    const scope = quickScope.current
    if (!scope || scope.orgId !== orgId || scope.authRevision !== getAuthRevision() || busy || dayLaunchLock.current ||
        !quickRoom?.paired || !quickDraft?.teacherId || !quickDraft.subject.trim()) return
    dayLaunchLock.current = true
    setBusy('day-quick'); setQuickError('')
    const current = () => quickScope.current === scope && scope.authRevision === getAuthRevision()
    try {
      const result = await prepareImmediateClass(orgId, quickRoom.id, quickDraft.classId, {
        teacher_id: quickDraft.teacherId, subject: quickDraft.subject.trim(), duration: Number(quickDraft.duration),
        expected_date: nepalDate(),
      }, scope.authRevision)
      if (!current()) return
      if (!result.ok) { setQuickError(result.error || 'Could not prepare the class.'); return }
      if (result.data?.launch_ready !== true || result.data?.room_id !== quickRoom.id ||
          result.data?.class_id !== quickDraft.classId || result.data?.local_date !== nepalDate() || !result.data?.shift_id) {
        setQuickError('Opening not verified. Close and refresh Today before retrying.'); return
      }
      setQuickReceipt(result.data); setQuickDraft(null)
      await refreshDayPlan()
    } catch {
      if (current()) setQuickError('Opening not verified. Close and refresh Today before retrying.')
    } finally {
      dayLaunchLock.current = false
      setBusy('')
    }
  }

  async function prepareTodayOpening(item) {
    const scope = dayScope.current
    const expectedDate = nepalDate()
    const target = manualOpeningTarget(dayPlan, item, expectedDate)
    if (!orgId || busy || dayLaunchLock.current || roomActionRef.current || !target ||
        pinDate !== expectedDate || scope?.orgId !== orgId ||
        scope.authRevision !== getAuthRevision() || scope.version !== dayReadVersion.current) return
    if (!await confirmAction('Prepare ' + item.class_name + ' on ' + item.room_name +
      '? Teaching will not start until the teacher is authorized.')) return
    dayLaunchLock.current = true
    setBusy('day-single'); setDayLaunchError(''); setDayLaunchReceipt(null)
    const current = () => dayScope.current === scope && getAuthRevision() === scope.authRevision &&
      dayReadVersion.current === scope.version
    try {
      const result = await launchRoomShift(orgId, item.room_id, item.shift_id, target, scope.authRevision)
      if (!current()) return
      if (expectedDate !== nepalDate()) { setPinDate(nepalDate()); return }
      if (!result.ok || !verifiedManualOpeningReceipt(result.data, item, target)) {
        setDayLaunchError('Preparation was not verified. Refresh status before retrying.')
      } else {
        setDayLaunchReceipt({ local_date: expectedDate, launched: [result.data], skipped: [] })
      }
      await refreshDayPlan()
    } catch {
      if (current()) {
        setDayLaunchError('Preparation was not verified. Refresh status before retrying.')
        await refreshDayPlan()
      }
    } finally {
      dayLaunchLock.current = false
      setBusy('')
    }
  }

  async function launchAllToday() {
    if (!orgId || busy || dayLaunchLock.current || pinDate !== nepalDate() || dayPlan.loading || dayPlan.error || dayPlan.localDate !== nepalDate()) return
    const expectedDate = pinDate
    const pending = classifyCoordinatorDayPlan(dayPlan).needsLaunch
    if (!pending.length) return
    if (!await confirmAction(
      'Prepare ' + pending.length + ' scheduled class shift' + (pending.length === 1 ? '' : 's') +
      ' across the institution today? This will NOT start teacher lessons or give access to teacher files.',
    )) return
    dayLaunchLock.current = true
    setBusy('day-launch'); setDayLaunchError(''); setNotice(''); setDayLaunchReceipt(null)
    try {
      const result = await launchInstitutionDay(orgId, expectedDate)
      if (expectedDate !== nepalDate()) { setPinDate(nepalDate()); return }
      if (!result.ok) { setDayLaunchError(result.error || 'Could not prepare classrooms.'); return }
      const data = result.data || {}
      if (data.local_date !== expectedDate || !Array.isArray(data.launched) || !Array.isArray(data.skipped) ||
          data.launched.some(item => !pending.some(target => target.shift_id === item.shift_id && target.room_id === item.room_id))) {
        setDayLaunchError('Could not verify the launch result. Refresh status before retrying.'); return
      }
      setDayLaunchReceipt(data)
      await Promise.all([refreshDayPlan(), refresh()])
    } catch {
      setDayLaunchError('Could not verify the launch result. Refresh status before retrying.')
    } finally {
      dayLaunchLock.current = false
      setBusy('')
    }
  }

  async function refreshTeacherPins() {
    if (!selected?.id || !orgId) return
    const key = orgId + '/' + selected.id
    const expectedDate = nepalDate()
    if (expectedDate !== pinDate) setPinDate(expectedDate)
    const version = ++teacherReadVersion.current
    const empty = { key, localDate: expectedDate, assignedCount: 0, rows: [], ineligible: [] }
    setTeacherPinReadiness({ ...empty, loading: true, error: '' })
    try {
      const result = await loadTeacherPinReadiness(orgId, selected.id)
      if (version !== teacherReadVersion.current) return
      const verified = result.ok && verifyTeacherReadiness(result.data, expectedDate)
      if (expectedDate !== nepalDate()) { setPinDate(nepalDate()); return }
      setTeacherPinReadiness(verified
        ? { key, ...verified, loading: false, error: '' }
        : { ...empty, loading: false, error: result.error || 'Could not verify teacher access. Refresh to try again.' })
    } catch {
      if (version === teacherReadVersion.current) setTeacherPinReadiness({
        ...empty, loading: false, error: 'Could not check teacher access. Check your connection and retry.',
      })
    }
  }

  async function refreshRooms({ silent = false } = {}) {
    if (!orgId || roomsOrgRef.current !== orgId) return
    if (silent && roomsReadPending.current) return
    const version = ++roomsReadVersion.current
    roomsReadPending.current = true
    if (!silent) { setRoomsLoading(true); setRoomsReadError('') }
    try {
      const result = await loadRoomDevices(orgId)
      if (version !== roomsReadVersion.current) return
      if (result.ok && Array.isArray(result.data?.rooms)) {
        roomsPresenceCheckedAt.current = Date.now()
        setRoomDevices(result.data.rooms)
        setRoomsReady(true); setRoomsReadError('')
      } else {
        setRoomsReady(false)
        setRoomDevices([])
        setRoomsReadError(result.error || 'Could not load rooms. Try again.')
      }
    } catch {
      if (version !== roomsReadVersion.current) return
      setRoomsReady(false); setRoomDevices([])
      setRoomsReadError('Could not load rooms. Check your connection and retry.')
    } finally {
      if (version === roomsReadVersion.current) {
        roomsReadPending.current = false
        setRoomsLoading(false)
      }
    }
  }

  async function refresh(prefer) {
    if (!selected) return
    const version = ++loadVersionRef.current
    const result = await loadClassShifts(orgId, selected.id)
    if (version !== loadVersionRef.current) return
    if (!result.ok) {
      setAvailability(result.kind || 'error')
      setLoadedKey('')
      setError(result.error)
      return
    }
    const next = result.data?.shifts || []
    setShifts(next)
    setLoadedKey(orgId + '/' + selected.id)
    setShiftId(prefer || currentShift?.id || next[0]?.id || '')
    setError('')
    setAvailability('ready')
  }
  async function act(key, action, success, preferShift) {
    if (busy || roomActionRef.current) return
    roomActionRef.current = true
    setBusy(key); setError(''); setNotice('')
    if (key.startsWith('room')) setRoomError('')
    let result
    try { result = await action() }
    catch { result = { ok: false, error: 'Could not complete the request. Refresh before trying again.' } }
    finally { roomActionRef.current = false; setBusy('') }
    if (!result.ok) {
      if (key.startsWith('room')) setRoomError(result.error)
      else setError(result.error)
      return null
    }
    if (success) setNotice(success)
    if (key === 'shift') await refresh(preferShift?.(result.data))
    return result.data
  }
  async function selectWorkspaceSection(section, targetClass = selected?.id) {
    if (dayLaunchLock.current) return false
    if (section !== 'rooms' && await roomExitGuardRef.current?.() === false) return false
    if (fullSchedulePage && await scheduleExitGuardRef.current?.() === false) return false
    setScheduleParams(previous => classroomDestination(previous, section, targetClass), { replace: true })
    // A launch success is relevant on Today, not while editing a room or schedule.
    setNotice('')
    if (section === 'today') {
      setDate(nepalDate())
      setShiftId('')
      setSetupFocus('')
      return
    }
  }

  async function openSetup(section, { newShift = false } = {}) {
    const selectedSection = section === 'board-section-title' ? 'rooms'
      : section === 'shift-section-title' ? 'schedule' : 'teachers'
    if (await selectWorkspaceSection(selectedSection) === false) return
    setSetupFocus(section)
    if (newShift) setTimetableOpenToken((count) => count + 1)
  }

  useEffect(() => {
    if (coordinatorMode !== 'manage' || !setupFocus) return
    // Navigation targets exist only after switching to the advanced view.
    // This keeps the one-click "Set teaching hours" CTA actionable.
    document.getElementById(setupFocus)?.scrollIntoView({
      behavior: 'smooth', block: 'start',
    })
    setSetupFocus('')
  }, [coordinatorMode, setupSection, setupFocus])

  // Keep the task navigation visible when moving between workspace sections,
  // without overriding the direct scroll to a requested setup form.
  useEffect(() => {
    const destination = coordinatorMode === 'today' ? 'today' : setupSection
    if (!previousWorkspaceRef.current) {
      previousWorkspaceRef.current = destination
      return
    }
    if (previousWorkspaceRef.current === destination) return
    previousWorkspaceRef.current = destination
    if (!setupFocus && workspaceNavRef.current?.getBoundingClientRect().top < 64) workspaceNavRef.current?.scrollIntoView({
      behavior: 'auto', block: 'start',
    })
  }, [coordinatorMode, setupSection, setupFocus])

  // Old class/room links with #shift-section-title remain useful after
  // moving setup forms into separate task-oriented sections.
  useEffect(() => {
    const fragment = window.location.hash.slice(1)
    if (['board-section-title', 'shift-section-title', 'teacher-pins-section'].includes(fragment)) {
      openSetup(fragment)
    }
  }, [])

  async function launchClass(shiftItem) {
    if (!selected || busy || !teacherLaunchAllowed) return
    const room = resolveShiftLaunchRoom(pairedClassRooms, shiftItem, launchRooms[shiftItem.id])
    if (!room) {
      setError(shiftItem.weekly_routine_id
        ? 'The scheduled room is not available for preparation. Check Schedule and Rooms.'
        : pairedClassRooms.length > 0 ? 'Choose the room board explicitly before preparing.' : 'Assign this class to a paired room board before preparing.')
      return
    }
    const launched = await act('shift-launch',
      () => launchRoomShift(orgId, room.id, shiftItem.id))
    if (launched?.launch_ready === true && launched.shift_id === shiftItem.id && launched.room_id === room.id) {
      setShiftId(shiftItem.id)
      setNotice('Classroom prepared for ' + roomLabel(room.name) +
        '. The board will offer the opening or PIN at the appropriate time. Teaching has not started.')
      await refreshDayPlan()
    } else if (launched) {
      setError('Preparation could not be verified. Refresh today’s status before retrying.')
    }
  }

  async function closeRoomForm() {
    if (busy || roomActionRef.current) return false
    const editing = roomDevices.find((room) => room.id === editingRoomId)
    const dirty = roomFormOpen ? Boolean(roomName.trim() || roomClassIds.length)
      : editing && (editingRoomName !== editing.name || JSON.stringify([...editingClassIds].sort()) !== JSON.stringify((editing.classes || []).map((klass) => klass.id).sort()))
    if (dirty && !await confirmAction('Discard unsaved room changes?')) return false
    setRoomFormOpen(false); setRoomName(''); setRoomClassIds([])
    setEditingRoomId(''); setEditingRoomName(''); setEditingClassIds([]); setRoomError('')
    return true
  }
  async function addRoom(event) {
    event.preventDefault()
    if (!roomsReady || roomsLoading || busy || roomActionRef.current) return
    if (!roomName.trim() || roomClassIds.length === 0) {
      setRoomError('Choose a room name and at least one class.')
      return
    }
    const owner = getAuthSession()
    const revision = getAuthRevision()
    const version = connectionVersion.current
    const issued = await act('room', () => createRoomDevice(orgId, roomName.trim(), roomClassIds, 'board'))
    if (!issued || owner?.authSource !== 'django' || getAuthSession()?.userId !== owner.userId ||
        getAuthRevision() !== revision || connectionVersion.current !== version ||
        roomsOrgRef.current !== orgId) return
    if (issued.room?.id) {
      // The newly-created room must use the same scoped approval path as
      // an existing room. Merely setting connectRoom leaves scope null.
      openConnection(issued.room)
    } else if (issued.pairing_code) {
      setSecret({ type: 'room', name: issued.room_name, value: issued.pairing_code })
    }
    setRoomName('')
    setRoomClassIds([])
    setRoomFormOpen(false)
    await refreshRooms()
  }
  function openConnection(room) {
    const session = getAuthSession()
    if (!roomsReady || roomsLoading || roomWritesDisabled || session?.authSource !== 'django' ||
        room.enabled !== true || room.paired !== false || !room.classes?.length) return
    connectionVersion.current += 1
    connectionScope.current = { orgId, roomId: room.id, userId: session.userId, revision: getAuthRevision() }
    setConnectRoom(room); setConnectCode(''); setConnectApproved(false); setConnectUncertain(false); setRoomError('')
  }
  async function closeConnection() {
    if (busy || roomActionRef.current) return false
    if (connectUncertain && !await confirmAction('Have you checked the original physical board and resolved its pending request? Do not generate a replacement code before resolving it.')) return false
    connectionVersion.current += 1; connectionScope.current = null
    setConnectRoom(null); setConnectCode(''); setConnectApproved(false); setConnectUncertain(false); setRoomError('')
    return true
  }
  async function approveConnection(event) {
    event.preventDefault()
    const scope = connectionScope.current
    const ticket = connectionVersion.current
    const isCurrent = () => Boolean(scope && ticket === connectionVersion.current &&
      scope.orgId === orgId && scope.roomId === connectRoom?.id && scope.revision === getAuthRevision() &&
      getAuthSession()?.userId === scope.userId && getAuthSession()?.authSource === 'django')
    const freshRoom = roomDevices.find(room => room.id === connectRoom?.id)
    if (!isCurrent() || connectApproved || connectUncertain || !roomsReady || roomsLoading ||
        freshRoom?.enabled !== true || freshRoom.paired !== false || !freshRoom.classes?.length ||
        !/^[0-9]{6}$/.test(connectCode) || busy || roomActionRef.current) return
    if (!await confirmAction('Approve the board showing this code for ' + roomLabel(freshRoom.name) + '? The board must confirm the room before it connects.')) return
    roomActionRef.current = true
    setBusy('room-connect'); setRoomError('')
    try {
      const result = await approveBoardConnection(orgId, connectRoom.id, connectCode, undefined, scope.revision)
      if (!isCurrent()) return
      if (result.ok && verifiedBoardApprovalReceipt(result.data, scope)) {
        setConnectApproved(true); setConnectCode('')
      } else if (result.ok || result.uncertain) {
        setConnectUncertain(true); setConnectCode('')
        setRoomError('Approval not confirmed. Check the original board before issuing any replacement.')
      } else setRoomError(result.error || 'Approval failed. Check the original board code.')
    } catch {
      if (isCurrent()) {
        setConnectUncertain(true); setConnectCode('')
        setRoomError('Approval not confirmed. Check the original board before issuing any replacement.')
      }
    } finally { roomActionRef.current = false; setBusy('') }
  }
  async function newPairCode(room) {
    if (!roomsReady || roomsLoading || busy || roomActionRef.current) return
    if (room.paired && !await confirmAction('Replace the setup code for ' + roomLabel(room.name) + '? The current board will be unpaired.')) return
    const issued = await act('room-code', () => issueRoomPairCode(orgId, room.id))
    if (!issued) return
    setSecret({ type: 'room', name: issued.room_name, value: issued.pairing_code })
    await refreshRooms()
  }
  async function saveRoomClasses(event, room) {
    event.preventDefault()
    if (!roomsReady || roomsLoading || busy || roomActionRef.current) return
    if (!editingRoomName.trim() || !editingClassIds.length) {
      setRoomError('Enter a room number/name and choose at least one class.')
      return
    }
    const result = await act('room-edit', () => editRoomDevice(
      orgId, room.id, editingRoomName.trim(), editingClassIds,
    ), 'Room updated. The paired board will see the new name and classes after refresh.')
    if (result) {
      setEditingRoomId('')
      setEditingRoomName('')
      setEditingClassIds([])
      await refreshRooms()
    }
  }
  async function removeRoom(room) {
    if (!roomsReady || roomsLoading || busy || roomActionRef.current) return
    if (!await confirmAction(
      'Remove ' + roomLabel(room.name) + '?\n\n' +
      'The paired board will disconnect. Room history and class assignments are kept, and you can restore this room later. This is not a permanent deletion.',
    )) return
    const result = await act('room-remove', () => removeRoomDevice(orgId, room.id),
      'Room removed from the active list. You can restore it from Removed rooms.')
    if (result) {
      if (editingRoomId === room.id) setEditingRoomId('')
      await refreshRooms()
    }
  }
  async function restoreRoom(room) {
    if (!roomsReady || roomsLoading || busy || roomActionRef.current) return
    const result = await act('room-restore', () => restoreRoomDevice(orgId, room.id),
      'Room restored. Generate a fresh setup code to connect the board again.')
    if (result) await refreshRooms()
  }

  async function revokeBoard(room) {
    if (!roomsReady || roomsLoading || busy || roomActionRef.current) return
    if (!await confirmAction('Unpair ' + roomLabel(room.name) + '? Board access stops immediately. Any unfinished lesson stays on the server for its original teacher to recover. Unsaved board-only ink may be lost. The board will need a new setup code to reconnect.')) return
    const result = await act('room-revoke', () => revokeRoomDevice(orgId, room.id),
      'Board access revoked. If a lesson was interrupted, its original teacher can recover the last server checkpoint from their personal workspace.')
    if (result) await refreshRooms()
  }


  const roomWritesDisabled = !roomsReady || roomsLoading || Boolean(busy)
  const visibleRooms = activeRooms.filter((room) => (roomFilter === 'all' || (roomFilter === 'online' ? room.paired && room.connection_status === 'online' : roomFilter === 'paired' ? room.paired : !room.paired)) && (room.name.toLowerCase().includes(roomSearch.trim().toLowerCase()) || room.classes?.some((klass) => klass.name.toLowerCase().includes(roomSearch.trim().toLowerCase()))))
  const editingRoom = activeRooms.find((room) => room.id === editingRoomId)
  const editingRoomDirty = Boolean(editingRoom && (editingRoomName !== editingRoom.name
    || JSON.stringify([...editingClassIds].sort()) !== JSON.stringify((editingRoom.classes || []).map((klass) => klass.id).sort())))

  useLayoutEffect(() => {
    const guard = () => {
      if (dayLaunchLock.current || roomActionRef.current || (busy && busy.startsWith('room')) || secret) return false
      if (connectRoom) return false
      return (!roomFormOpen && !editingRoomId) || closeRoomForm()
    }
    guard.needsConfirmation = () => Boolean(dayLaunchLock.current || connectRoom || roomFormOpen || editingRoomId || secret || (busy && busy.startsWith('room')) || roomActionRef.current)
    roomExitGuardRef.current = guard
    return () => { roomExitGuardRef.current = null }
  }, [roomFormOpen, editingRoomId, roomName, roomClassIds, editingRoomName, editingClassIds, roomDevices, busy, secret, connectRoom])

  const setupSteps = [
    {
      name: 'Assign eligible teachers', ready: teacherLaunchAllowed,
      checking: teacherPinReadiness.key !== requestedKey || teacherPinReadiness.loading || teacherPinReadiness.localDate !== pinDate,
      error: Boolean(teacherPinReadiness.error), retry: refreshTeacherPins,
      action: () => onOpenClasses?.(selected?.id), actionText: 'Manage teachers',
    },
    {
      name: 'Assign a room', ready: classRooms.length > 0,
      checking: roomsLoading, error: Boolean(roomsReadError), retry: refreshRooms,
      action: () => openSetup('board-section-title'), actionText: 'Choose room',
    },
    {
      name: 'Pair its board', ready: pairedClassRooms.length > 0,
      checking: roomsLoading, error: Boolean(roomsReadError), retry: refreshRooms,
      action: () => openSetup('board-section-title'), actionText: 'Set up board',
    },
  ]
  const nextSetupStep = setupSteps.find((step) => !step.ready)
  const setupReadyCount = setupSteps.filter((step) => step.ready).length

  const { needsSetup, needsLaunch, scheduledOrPrepared } = classifyCoordinatorDayPlan(dayPlan)
  const firstRoomStep = firstClassRoomStep(firstSetup, roomDevices,
    roomsReady && !roomsLoading && !roomsReadError && roomsOrgRef.current === orgId)
  const dayVerified = !dayPlan.loading && !dayPlan.error && dayPlan.localDate === nepalDate()
  const showRoomGuide = firstRoomStep && firstRoomStep.next !== 'schedule' && dayVerified && !dayPlan.ready.length && !dayPlan.skipped.length
  const roomGuidance = firstRoomStep && {
    unknown: ['Check room records', 'Room setup could not be verified. Retry the room directory.'],
    room: ['Assign a teaching room', 'Choose a physical room for a class with an eligible teacher.'],
    pair: ['Pair the room board', 'Connect the board in the assigned room.'],
  }[firstRoomStep.next]
  function continueRoomGuide() {
    if (busy || !firstRoomStep) return
    if (firstRoomStep.next === 'unknown') { void refreshRooms(); return }
    selectWorkspaceSection('rooms', firstRoomStep.classId)
  }
  const dayStatusSummary = [
    needsSetup.length > 0 ? needsSetup.length + ' need setup' : '',
    needsLaunch.length > 0 ? needsLaunch.length + ' ready to launch' : '',
    scheduledOrPrepared.length > 0 ? scheduledOrPrepared.length + ' scheduled or prepared' : '',
  ].filter(Boolean).join(' · ')
  const renderDayStatusItem = (item, canLaunch) => (
    <div key={item.shift_id || item.routine_id}
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white p-3">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink">
          {item.class_name} · {item.room_name || 'Room not ready'}
        </p>
        <p className="mt-0.5 text-[12px] text-muted">
          {item.label} · {nepalTime(item.opens_at)}–{nepalTime(item.closes_at)}
        </p>
        {!canLaunch && <p className="mt-1 text-[12px] text-attention-strong">{item.reason}</p>}
      </div>
      {canLaunch
        ? manualOpeningTarget(dayPlan, item, nepalDate())
          ? <button type="button" className={outline} disabled={Boolean(busy) || dayPlan.loading}
              onClick={() => void prepareTodayOpening(item)}
              aria-label={'Prepare ' + item.class_name + ' on ' + item.room_name}>
              <MonitorUp size={16}/> {busy === 'day-single' ? 'Preparing…' : 'Prepare classroom'}
            </button>
          : <span className={'text-[12px] font-semibold ' +
            (item.already_launched ? 'text-success-strong' : 'text-brand')}>
            {item.auto_prepare
              ? item.already_launched ? 'Opening window ready' : 'Automatic at ' + nepalTime(item.auto_ready_at)
              : item.already_launched ? 'Board prepared' : 'Ready to launch'}
          </span>
        : <button type="button" className={outline}
            onClick={async () => {
              const section = coordinatorRepairSection(item)
              if (await selectWorkspaceSection(section, item.class_id) === false) return
              if (section === 'schedule' && !item.routine_id) setClassToolsOpen(true)
            }}>
            Fix setup <ArrowRight size={14}/>
          </button>}
    </div>
  )

  // When the capability check explicitly reports a disabled server, no
  // coordinator tab is actionable. Keep any in-progress dialog mounted.
  if (selected && availability === 'disabled' && !busy && !roomFormOpen && !editingRoomId && !connectRoom && !secret) {
    return <section role="status" className="mt-5 flex flex-wrap items-center gap-4 rounded-panel border border-line bg-white p-5">
      <AlertCircle size={22} className="shrink-0 text-attention-strong" aria-hidden="true"/>
      <div className="min-w-0 flex-[1_1_240px]">
        <h2 className="ui-panel-title">Classroom setup is off</h2>
        <p className="mt-1 text-sm text-muted">Ask your Kakshya administrator to enable classroom access, then check again.</p>
      </div>
      <button type="button" className={outline} onClick={() => {
        void refresh()
        void refreshRooms()
        void refreshTeacherPins()
        void refreshDayPlan()
      }}><RefreshCw size={16}/> Check again</button>
    </section>
  }

  return <section className="mt-4 w-full space-y-4 font-sans" aria-label="Classroom setup">
    {!fullSchedulePage && <nav ref={workspaceNavRef} aria-label="Classroom workspace navigation"
      className="scroll-mt-28 grid grid-cols-2 gap-1 rounded-xl border border-line bg-white p-1 sm:flex sm:flex-wrap sm:w-fit">
      {[
        { id: 'today', title: 'Today', Icon: CalendarDays },
        { id: 'schedule', title: 'Schedule', Icon: CalendarDays },
        { id: 'rooms', title: 'Rooms & boards', Icon: MonitorUp },
        { id: 'teachers', title: 'Teacher access', Icon: UsersRound },
      ].map(({ id, title, Icon }) => {
        const active = id === 'today' ? coordinatorMode === 'today'
          : coordinatorMode === 'manage' && setupSection === id
        return <button key={id} type="button"
          aria-current={active ? 'page' : undefined}
          onClick={() => selectWorkspaceSection(id)}
          className={'focus-ring flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-1 text-xs font-semibold transition-colors sm:gap-2 sm:px-3 sm:text-[13px] ' +
            (active ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-subtle hover:text-ink')}>
          <Icon size={16} aria-hidden="true"/>{title}
        </button>
      })}
    </nav>}

    {teacherWorkspace && selected &&
      <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {classes.length > 1 && <p className="text-[13px] font-medium text-muted">Select class</p>}
        {classes.length > 1
          ? <select aria-label="Select classroom" className={input + ' mt-1 max-w-[320px] text-[16px] font-bold'} value={selected?.id || ''} onChange={(event) => {
            setScheduleParams(previous => classroomDestination(previous, setupSection, event.target.value), { replace: true })
            setLoadedKey(''); setAvailability('loading')
            setNotice(''); setSecret(null)
          }}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          : <h2 className="ui-section-title break-words text-ink">Teachers · {selected.name}</h2>}
        <p className="mt-1 text-[12px] text-muted">{pinDate} · Nepal time</p>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onOpenClasses} className={outline + ' !min-h-10 !px-3 !text-[13px]'}><UsersRound size={15}/> Manage teachers</button>
        {teacherReadinessKnown && <button type="button" className="ui-icon-button focus-ring rounded-control border border-line bg-white text-muted hover:text-brand"
          aria-label="Refresh teacher status" title="Refresh teacher status" onClick={() => void refreshTeacherPins()}
          disabled={teacherPinReadiness.key === requestedKey && teacherPinReadiness.loading}><RefreshCw size={16}/></button>}
      </div>
    </div>}

    {notice && <FeedbackToast message={notice} onDismiss={() => setNotice('')} />}
    {coordinatorMode !== 'today' && !roomsWorkspace && !teacherWorkspace && !scheduleReadAllowed && (loading || (selected && availability === 'loading') || (selected && availability === 'ready' && !ready)) && <p role="status" className="flex items-center gap-2 rounded-panel border border-line bg-white p-5 text-[13px] text-muted">
      <Loader2 size={18} className="animate-spin"/> Loading classroom…
    </p>}
    {coordinatorMode !== 'today' && !roomsWorkspace && !loading && !selected && <div className="rounded-panel border border-line bg-white p-6">
      <p className="font-semibold text-ink">No class selected</p>
      <button type="button" className={button + ' mt-4'} onClick={onOpenClasses}>Create a class <ArrowRight size={15}/></button>
    </div>}
    {coordinatorMode !== 'today' && !roomsWorkspace && !teacherWorkspace && !loading && selected && availability !== 'ready' && availability !== 'loading' && <section role="alert" className="rounded-panel border border-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <AlertCircle size={19} className="shrink-0 text-attention-strong"/>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14px] font-bold text-ink">{availability === 'disabled' ? 'Classroom setup is off' : availability === 'forbidden' ? 'Access restricted' : 'Unable to load classroom'}</h3>
          <p className="mt-0.5 text-[12px] text-muted">{error}</p>
        </div>
        <button type="button" onClick={() => void refresh()} className={outline}><RefreshCw size={15}/> Retry</button>
      </div>
    </section>}

    {((selected && ((!loading && ready) || scheduleReadAllowed)) || (teacherWorkspace && selected) || roomsWorkspace || coordinatorMode === 'today') && <>
      {coordinatorMode === 'today' && <section aria-label="Coordinator daily classroom dashboard" className="rounded-panel border border-line bg-surface p-4 sm:p-5">

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="ui-section-title text-ink">Today’s classes</h2>
            <p aria-label="Daily classroom date" className="mt-1 text-[13px] text-muted">
              {new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'Asia/Kathmandu' }).format(new Date())} · Nepal time
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={outline + ' !min-h-10'} disabled={Boolean(busy) || dayPlan.loading} onClick={() => void refreshDayPlan()}><RefreshCw size={15}/> Refresh status</button>
            <button type="button" className={button} disabled={Boolean(busy) || !classes.length || !roomDirectoryVerified} onClick={() => openQuickClass()}><Plus size={17}/> Start class now</button>
          </div>
        </div>
        {quickReceipt && quickReceipt.local_date === nepalDate() && <div role="status" className="mt-4 rounded-xl border border-line bg-brand-soft p-3 text-sm">
          <p className="font-semibold text-ink">Opening prepared on {quickReceipt.room_name}</p>
          <p className="mt-1 text-muted">{quickReceipt.requires_approval ? 'Teacher: scan the QR shown on the board, then enter your daily PIN.' : 'Teacher: enter your daily PIN on the board.'}</p>
        </div>}
        {quickDraft && <RoomDialog title="Start class now" onClose={() => { if (!busy) setQuickDraft(null) }}>
          <form onSubmit={submitQuickClass}><fieldset disabled={Boolean(busy)} className="space-y-4">
            <p className="text-sm text-muted">A one-time lesson starting now. Your weekly routine stays unchanged.</p>
            <Field label="Class"><select className={input} value={quickDraft.classId} onChange={event => openQuickClass(classes.find(klass => klass.id === event.target.value))} required>
              {classes.map(klass => <option key={klass.id} value={klass.id}>{klass.name}</option>)}
            </select></Field>
            <Field label="Teaching room"><select className={input} value={quickDraft.roomId} onChange={event => setQuickDraft(draft => ({ ...draft, roomId: event.target.value }))} required>
              <option value="">Choose room</option>{quickRooms.map(room => <option key={room.id} value={room.id}>{roomLabel(room.name)}{room.paired ? '' : ' · Not connected'}</option>)}
            </select></Field>
            {!quickRoom?.paired && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand-soft p-3 text-sm">
              <span>{quickRoom ? 'Connect this board first.' : 'Assign this class to a room first.'}</span>
              <button type="button" className={outline} onClick={async () => { setQuickDraft(null); if (await selectWorkspaceSection('rooms', quickClass?.id) !== false && quickRoom) openConnection(quickRoom) }}>Rooms & boards <ArrowRight size={15}/></button>
            </div>}
            <Field label="Teacher"><select className={input} value={quickDraft.teacherId} onChange={event => setQuickDraft(draft => ({...draft, teacherId: event.target.value}))} required>
              <option value="">Choose teacher</option>{(quickClass?.teachers || []).map(teacher => <option key={teacher.id} value={teacher.id}>{teacher.name || teacher.display_name || teacher.username}</option>)}
            </select></Field>
            {!(quickClass?.teachers || []).length && <button type="button" className="text-sm font-semibold text-brand" onClick={() => { setQuickDraft(null); selectWorkspaceSection('teachers', quickClass?.id) }}>Manage assigned teachers</button>}
            <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
              <Field label="Lesson name"><input className={input} required maxLength={80} value={quickDraft.subject} onChange={event => setQuickDraft(draft => ({...draft, subject: event.target.value}))} placeholder="e.g. Mathematics"/></Field>
              <Field label="Duration"><select className={input} value={quickDraft.duration} onChange={event => setQuickDraft(draft => ({...draft, duration: Number(event.target.value)}))}>{[15, 30, 40, 45, 60, 90, 120].map(minutes => <option key={minutes} value={minutes}>{minutes} min</option>)}</select></Field>
            </div>
            {quickError && <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger-strong">{quickError}</p>}
            <button className={button + ' w-full'} disabled={Boolean(busy) || !quickRoom?.paired || !quickDraft.teacherId || !quickDraft.subject.trim()}>{busy === 'day-quick' ? 'Preparing…' : 'Prepare on board'} <ArrowRight size={16}/></button>
          </fieldset></form>
        </RoomDialog>}
        {showRoomGuide && <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-soft p-3" aria-label="First classroom operations guide">
          <div>
          <h4 className="mt-1 text-[15px] font-semibold text-ink">{roomGuidance[0]}</h4>
          <p className="mt-1 text-[13px] text-muted">{roomGuidance[1]}</p></div>
          <button type="button" className={button} disabled={Boolean(busy) || (firstRoomStep.next === 'unknown' && roomsLoading)}
            onClick={continueRoomGuide}>{firstRoomStep.next === 'unknown' ? 'Retry rooms' : 'Open rooms'} <ArrowRight size={15}/></button>
        </section>}
        {<section className="mt-5 border-t border-line pt-4" aria-label="Launch all institution classes today">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h4 className="text-[16px] font-bold text-ink">Upcoming class openings</h4>
              {dayPlan.loading || (!dayPlan.error && !dayVerified) ? <p role="status" className="mt-2 text-[12px] text-muted">Checking all classrooms…</p>
                : dayPlan.error ? <p role="alert" className="mt-2 text-[12px] text-danger-strong">{dayPlan.error}</p>
                : dayPlan.ready.length === 0 && dayPlan.skipped.length === 0
                  ? <div className="mt-2 flex flex-wrap items-center gap-3">
                      <p className="text-[13px] text-muted">No boards need preparation right now.</p>
                      <button type="button" className="focus-ring text-[13px] font-semibold text-brand underline"
                        onClick={() => selectWorkspaceSection('schedule', firstRoomStep?.next === 'schedule' ? firstRoomStep.classId : selected?.id)}>
                        View weekly timetable
                      </button>
                    </div>
                  : <p className="mt-2 text-[13px] font-semibold text-ink">
                      {dayStatusSummary}
                    </p>}
            </div>
            {!dayPlan.loading && !dayPlan.error &&
              dayPlan.localDate === nepalDate() && dayPlan.ready.some((item) => !item.already_launched && !item.auto_prepare) &&
              <button type="button" className={button} disabled={Boolean(busy)}
                onClick={launchAllToday}>
                <MonitorUp size={17}/>{busy === 'day-launch' ? 'Preparing…' : 'Prepare all manual openings'}
              </button>}
          </div>
          {dayVerified &&
            (needsSetup.length + needsLaunch.length + scheduledOrPrepared.length > 0) &&
            <div className="mt-4 space-y-3" aria-label="Today's classroom launch status">
              {needsSetup.length > 0 && (
                <section className="space-y-2" aria-label="Classrooms needing setup">
                  <h5 className="text-[13px] font-semibold text-attention-strong">
                    Needs setup · {needsSetup.length}
                  </h5>
                  {needsSetup.map((item) => renderDayStatusItem(item, false))}
                </section>
              )}
              {needsLaunch.length > 0 && (
                <section className="space-y-2" aria-label="Classrooms ready for manual launch">
                  <h5 className="text-[13px] font-semibold text-ink">
                    Ready for manual launch · {needsLaunch.length}
                  </h5>
                  {needsLaunch.map((item) => renderDayStatusItem(item, true))}
                </section>
              )}
              {scheduledOrPrepared.length > 0 && (
                <details className="group rounded-xl border border-line bg-white">
                  <summary className="focus-ring flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-[13px] font-semibold text-ink">
                    <span>Scheduled or prepared</span>
                    <span className="flex items-center gap-2 text-muted">
                      {scheduledOrPrepared.length} classes
                      <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180"/>
                    </span>
                  </summary>
                  <div className="space-y-2 border-t border-line p-3">
                    {scheduledOrPrepared.map((item) => renderDayStatusItem(item, true))}
                  </div>
                </details>
              )}
              <p className="text-[12px] text-muted">
                Automatic slots show their opening QR 10 minutes before class. Teachers still approve access.
              </p>
            </div>}
          {dayLaunchError && <FeedbackToast message={dayLaunchError} tone="error" onDismiss={() => setDayLaunchError('')} />}
          {dayLaunchReceipt?.local_date === pinDate && pinDate === nepalDate() && <div role="status" className="mt-3 rounded-lg border border-line p-3 text-[13px] text-muted">
            {(dayLaunchReceipt.launched || []).length} prepared · {' '}{(dayLaunchReceipt.skipped || []).length} skipped. Teachers still approve the board.
            {(dayLaunchReceipt.skipped || []).map((item, index) => <p key={item.shift_id || index} className="mt-1">{item.class_name || 'Class'}: {item.reason || 'Check classroom setup'}</p>)}
          </div>}
        </section>}
        {selected ? <div className="mt-4 border-t border-line pt-4">
          <button type="button" className={outline} aria-expanded={classToolsOpen}
            onClick={() => setClassToolsOpen((open) => !open)}>
            {classToolsOpen ? 'Hide class setup' : 'Manage one class'}
            <ArrowRight size={15}/>
          </button>
        </div> : <p className="mt-4 text-[13px] text-muted">Create a class to configure teaching hours. <button type="button" className="font-semibold text-brand underline" onClick={onOpenClasses}>Go to Classes</button></p>}
        {classToolsOpen && selected && <section aria-label="Single class actions" className="mt-4">
          <label className="block text-[12px] font-semibold text-muted">Class
            <select aria-label="Select classroom" className={input + ' mt-1 max-w-[320px]'}
              value={selected?.id || ''} onChange={(event) => {
                setScheduleParams(previous => classroomDestination(previous, setupSection, event.target.value), { replace: true })
                setLoadedKey(''); setAvailability('loading')
                setNotice(''); setSecret(null)
              }}>
              {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        {!ready || loading ? <div className="mt-4 rounded-lg border border-line p-4 text-[13px] text-muted" role={error ? 'alert' : 'status'}>
          {loading || availability === 'loading' ? 'Loading selected class…' : error || 'Classroom details unavailable.'}
          {!loading && <button type="button" className={outline + ' mt-2'} onClick={() => void refresh()}>Retry class details</button>}
        </div> : <>
        {error && <p role="alert" className="mt-3 rounded-lg bg-danger-soft p-3 text-[13px] text-danger-strong">{error}</p>}
        {nextSetupStep && <section aria-label="Classroom setup checklist"
          className="mt-4 rounded-xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[14px] font-bold text-ink">Prepare {selected.name}</h4>
            <span className="text-[12px] font-semibold text-muted">
              {setupReadyCount} of 3 ready
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-subtle p-3">
            <span className="text-[13px] font-semibold text-ink">{nextSetupStep.name}</span>
            {nextSetupStep.checking
              ? <span className="text-[12px] text-muted">Checking…</span>
              : nextSetupStep.error
                ? <button type="button" onClick={() => void nextSetupStep.retry()}
                    className="focus-ring text-[12px] font-semibold text-brand underline">Retry status</button>
                : <button type="button" onClick={nextSetupStep.action}
                    className="focus-ring text-[12px] font-semibold text-brand underline">
                    {nextSetupStep.actionText} <ArrowRight size={14} className="inline"/>
                  </button>}
          </div>
          <details className="mt-3 text-[12px]">
            <summary className="focus-ring cursor-pointer font-semibold text-brand">All setup steps</summary>
            <div className="mt-2 divide-y divide-line">
              {setupSteps.map((step) => <div key={step.name}
                className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-2 text-ink">
                  {step.ready ? <Check size={15} className="text-success-strong"/> :
                    <span aria-hidden="true" className="text-muted">○</span>}
                  {step.name}
                </span>
                {step.ready ? <span className="text-success-strong">Ready</span>
                  : step.checking ? <span className="text-muted">Checking…</span>
                  : step.error ? <button type="button" onClick={() => void step.retry()}
                      className="focus-ring font-semibold text-brand underline">Retry status</button>
                  : <button type="button" onClick={step.action}
                      className="focus-ring font-semibold text-brand underline">{step.actionText}</button>}
              </div>)}
            </div>
          </details>
        </section>}
        {teacherLaunchAllowed && pairedClassRooms.length > 0 &&
          <p role="status" className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-[12px] font-medium text-success-strong">
            <Check size={16}/>
            At least one teacher is eligible and a room board is paired. View Schedule for lesson assignments and times.
          </p>}
        {!runnableDayShifts.length && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-3">
            <p className="text-[13px] text-muted">No materialized class opening for this class today. Check Schedule for weekly lessons.</p>
            <button type="button" className={outline + ' !min-h-10'}
              onClick={() => openSetup('shift-section-title', { newShift: true })}>
              Add a lesson <ArrowRight size={14}/>
            </button>
          </div>
        )}
        <div className="mt-4 space-y-3" aria-label="Today's class launch actions">


          {runnableDayShifts.map((item) => <div key={item.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white p-4">
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold text-ink">{item.label}</p>
              <p className="mt-1 text-[12px] text-muted">{nepalTime(item.opens_at)} – {nepalTime(item.closes_at)}</p>
              <p className="mt-1 text-[12px] font-medium text-muted">
                {item.status === 'planned' ? 'Scheduled · Not yet opened'
                  : item.status === 'active' ? 'Class opened'
                    : item.status === 'closed' ? 'Finished' : item.status}
              </p>
            </div>
            {item.status === 'planned' && <div className="flex flex-wrap items-center gap-2">
              {!item.weekly_routine_id && (pairedClassRooms.length > 1 || (pairedClassRooms.length === 1 && launchRooms[item.id] && !resolveShiftLaunchRoom(pairedClassRooms, item, launchRooms[item.id]))) && <select className={input}
                disabled={Boolean(busy)}
                aria-label={'Daily launch room for ' + item.label}
                value={resolveShiftLaunchRoom(pairedClassRooms, item, launchRooms[item.id])?.id || ''}
                onChange={(event) => setLaunchRooms((previous) => ({
                  ...previous, [item.id]: event.target.value,
                }))}>
                <option value="">Choose room</option>
                {pairedClassRooms.map((room) => <option key={room.id} value={room.id}>
                  {roomLabel(room.name)}
                </option>)}
              </select>}
              {item.weekly_routine_id && !resolveShiftLaunchRoom(pairedClassRooms, item) &&
                <p className="w-full text-[12px] text-attention-strong">Scheduled room unavailable. Check the timetable and connect its board.</p>}
              <button type="button" className={button}
                disabled={Boolean(busy) || !resolveShiftLaunchRoom(pairedClassRooms, item, launchRooms[item.id]) || !teacherLaunchAllowed}
                onClick={() => launchClass(item)}>
                <MonitorUp size={16}/>{busy === 'shift-launch' ? 'Preparing…' :
                  resolveShiftLaunchRoom(pairedClassRooms, item, launchRooms[item.id])
                    ? 'Prepare class on ' + roomLabel(resolveShiftLaunchRoom(pairedClassRooms, item, launchRooms[item.id]).name)
                    : item.weekly_routine_id ? 'Scheduled room unavailable' : 'Choose room to prepare'}
              </button>
            </div>}
          </div>)}
        </div>
        </>}
        </section>}
      </section>}
      {!roomsWorkspace && !teacherWorkspace && coordinatorMode !== 'today' && error && <p role="alert" className="flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft p-3 text-[13px] text-danger-strong"><AlertCircle size={17}/>{error}</p>}
      {coordinatorMode === 'manage' && <>
      {setupSection === 'rooms' && <section aria-labelledby="board-section-title" className="space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="board-section-title" tabIndex={-1} className="ui-section-title text-ink">Teaching rooms</h2>
          <div className="flex items-center gap-2">
          <button type="button" className="ui-icon-button focus-ring rounded-control border border-line text-muted hover:text-brand" aria-label="Refresh rooms" title="Refresh rooms" disabled={roomsLoading || Boolean(busy)} onClick={refreshRooms}><RefreshCw size={15}/></button>
          <button type="button" className={button} disabled={roomWritesDisabled || !classes.length}
            onClick={() => { setRoomName(''); setRoomClassIds([]); setRoomError(''); setRoomFormOpen(true) }}><Plus size={17}/> Add room</button>
          </div>
        </header>
        {!classes.length && <p className="text-[13px] text-muted">Create an academic class before adding rooms. <button type="button" className="font-semibold text-brand underline" onClick={onOpenClasses}>Go to Classes</button></p>}
        <section aria-label="Manage rooms" className="overflow-hidden rounded-xl border border-line bg-white">
          {roomsReady && (activeRooms.length > 1 || roomSearch || roomFilter !== 'all') && <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-3 sm:p-4">
            <div aria-label="Room setup overview" className="grid w-full grid-cols-2 gap-1 sm:flex sm:w-auto sm:flex-wrap">
              {[{ id: 'all', title: 'All rooms', count: activeRooms.length },
                { id: 'unpaired', title: 'Needs pairing', count: roomsToPair.length },
                { id: 'paired', title: 'Paired', count: connectedRooms.length },
                { id: 'online', title: 'Online now', count: onlineRooms.length }].map((filter) =>
                <button key={filter.id} type="button" aria-pressed={roomFilter === filter.id} disabled={!roomsReady || roomsLoading}
                  onClick={() => setRoomFilter(filter.id)}
                  className={'focus-ring min-h-10 rounded-lg px-1 text-xs font-semibold sm:px-3 sm:text-[13px] ' + (roomFilter === filter.id ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-subtle')}>
                  {filter.title}{roomsReady ? ' (' + filter.count + ')' : ''}
                </button>)}
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2 sm:flex-none">
              <label className="min-w-0 flex-1 sm:w-[230px]"><span className="sr-only">Find a room</span>
                <input className={input + ' !min-h-10'} type="search" placeholder="Find room or class" value={roomSearch} onChange={(event) => setRoomSearch(event.target.value)}/>
              </label>
            </div>
          </div>}
          {roomsLoading && <p role="status" className="p-5 text-[13px] text-muted">Loading rooms…</p>}
          {roomsReadError && <div role="alert" className="m-4 rounded-lg bg-danger-soft p-4 text-[13px] text-danger-strong"><p>{roomsReadError}</p><button type="button" className={outline + ' mt-2'} onClick={refreshRooms}>Retry rooms</button></div>}
          {roomError && !roomFormOpen && !editingRoomId && !connectRoom && <p role="alert" className="m-4 rounded-lg bg-danger-soft p-3 text-[13px] text-danger-strong">{roomError}</p>}
          {roomsReady && !roomsLoading && <div className="divide-y divide-line">
            {visibleRooms.map((room) => <article key={room.id} className="flex flex-wrap items-start gap-3 p-4 sm:items-center sm:gap-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><MonitorUp size={21}/></span>
              <div className="min-w-0 flex-1">
                <h4 className="break-words text-[15px] font-bold text-ink">{roomLabel(room.name)}</h4>
                <p className={'mt-1 inline-flex rounded-md px-2 py-1 text-[12px] font-semibold ' + (!room.paired ? 'bg-amber-50 text-amber-800' : room.connection_status === 'online' ? 'bg-emerald-50 text-emerald-800' : 'bg-subtle text-muted')}>{roomPresenceLabel(room)}</p>
                {room.paired && room.re_pair_by && Date.parse(room.re_pair_by) - Date.now() <= 14 * 24 * 60 * 60 * 1000 &&
                  <p className="mt-1 text-[12px] font-semibold text-attention-strong">Re-pair soon · schedule after classes</p>}
              </div>
              <div className="order-3 w-full min-w-0 sm:order-none sm:w-auto sm:flex-1">
                <p className="text-[11px] font-medium text-muted">Assigned classes</p>
                <p className="mt-1 break-words text-[13px] text-ink">{room.classes?.length ? room.classes.map((klass) => klass.name).join(', ') : 'No assigned classes'}</p>
              </div>
              <div className="flex w-full flex-wrap justify-end gap-2 sm:w-auto">
                {room.paired && room.classes?.length > 0 && <button type="button" className={button + ' !min-h-10'} disabled={roomWritesDisabled} onClick={async () => {
                  const klass = classes.find(item => item.id === selected?.id && room.classes.some(assigned => assigned.id === item.id)) || classes.find(item => room.classes.some(assigned => assigned.id === item.id))
                  if (klass && await selectWorkspaceSection('today', klass.id) !== false) openQuickClass(klass, room.id)
                }}>Start class now</button>}
                {!room.paired && <button type="button" className={button + ' !min-h-10'} disabled={roomWritesDisabled} onClick={() => openConnection(room)}><MonitorUp size={15}/> Connect board</button>}
                <button type="button" className={outline + ' !min-h-10'} disabled={roomWritesDisabled}
                  aria-label={'Edit room: ' + roomLabel(room.name)} onClick={() => {
                    setEditingRoomId(room.id); setEditingRoomName(room.name)
                    setEditingClassIds((room.classes || []).map((klass) => klass.id)); setRoomError('')
                  }}>{room.paired ? 'Manage room' : 'Room details'}</button>
              </div>
            </article>)}
            {!activeRooms.length && <div className="p-8 text-center"><h4 className="font-semibold text-ink">No teaching rooms yet</h4><p className="mt-2 text-[13px] text-muted">Add a physical room and choose the classes that use it.</p>
              <button type="button" className="focus-ring mt-3 rounded px-2 py-1 text-[13px] font-semibold text-brand" disabled={Boolean(busy)} onClick={refreshRooms}>Refresh rooms</button>
            </div>}
            {activeRooms.length > 0 && !visibleRooms.length && <p className="p-6 text-center text-[13px] text-muted">No room matches this filter or search.</p>}
          </div>}

        </section>
        {roomsReady && roomDevices.some((room) => !room.enabled) && <details className="rounded-xl border border-line bg-white p-4">
          <summary className="cursor-pointer text-[13px] font-semibold text-muted">Removed rooms ({roomDevices.filter((room) => !room.enabled).length})</summary>
          <p className="mt-2 text-[12px] text-muted">History is kept. Restoring requires a new board setup code.</p>
          {roomDevices.filter((room) => !room.enabled).map((room) => <div key={room.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <p className="break-words text-[13px] font-semibold text-ink">{roomLabel(room.name)}</p>
            <button type="button" className={outline} disabled={roomWritesDisabled} onClick={() => restoreRoom(room)}>Restore room</button>
          </div>)}
        </details>}
        <details className="rounded-xl border border-line bg-white p-4">
          <summary className="cursor-pointer text-[13px] font-semibold text-muted">Help & existing board setups</summary>
          <p className="mt-2 text-[13px] text-muted">Paired does not mean currently online. Online boards still require teacher approval.</p>
          <div className="mt-3 space-y-3 text-[13px] text-muted">
            <p>Open the board screen on the classroom device in its own browser profile. Generate a short connection code and approve it from the room directory.</p>
            <Link to="/classroom" target="_blank" rel="noopener noreferrer" className={outline}>Board screen <ArrowRight size={15}/></Link>
          </div>
        </details>
        {roomFormOpen && <RoomDialog title="Add teaching room" onClose={closeRoomForm}>
          <form aria-label="Add teaching room" onSubmit={addRoom}>
            <p className="mb-4 text-[13px] leading-5 text-muted">Create the physical room first. After saving, you can connect its board now or later.</p>
            <Field label="Room number or name"><input className={input} required maxLength={80} placeholder="e.g. 204 or Science Lab" value={roomName} disabled={Boolean(busy)} onChange={(event) => setRoomName(event.target.value)}/></Field>
            <RoomClassChoices classes={classes} ids={roomClassIds} setIds={setRoomClassIds} disabled={Boolean(busy)}/>
            {roomError && <p role="alert" className="mt-3 rounded-lg bg-danger-soft p-3 text-[13px] text-danger-strong">{roomError}</p>}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" className={outline} disabled={Boolean(busy)} onClick={closeRoomForm}>Cancel</button>
              <button type="submit" className={button} disabled={roomWritesDisabled || !roomName.trim() || !roomClassIds.length}>{busy === 'room' ? 'Creating…' : 'Create room'}</button>
            </div>
          </form>
        </RoomDialog>}
        {connectRoom && <RoomDialog title={'Connect board to ' + roomLabel(connectRoom.name)} onClose={closeConnection}>
          {connectApproved ? <div className="space-y-3">
            <p role="status" className="text-[14px] font-semibold text-ink">Approved. Ask the person at the board to confirm the room name.</p>
            <p className="text-[13px] text-muted">Approval is not pairing yet. Once the board confirms, refresh the room list.</p>
            <button type="button" className={button} onClick={async () => { if (await closeConnection()) void refreshRooms() }}>Done &amp; refresh rooms</button>
          </div> : connectUncertain ? <div className="space-y-3">
             <p role="alert" className="text-[14px] font-semibold text-danger-strong">{roomError}</p>
             <p className="text-[13px] text-muted">Approval is not pairing yet. Inspect the original board for the approved room or wait for its request to expire. If it already connected, verify the room directory before making changes.</p>
             <button type="button" className={outline} onClick={() => void refreshRooms()}>Check room directory</button>
             <p role="status" className="text-[13px] text-muted">{roomsReady && !roomsLoading ? (roomDevices.find(room => room.id === connectRoom.id)?.paired === true ? 'Room is paired. Verify the physical board.' : 'Pairing not confirmed in the room directory.') : 'Room directory not verified.'}</p>
             <button type="button" className={button} onClick={closeConnection}>Close after checking original board</button>
           </div> : <form onSubmit={approveConnection}>
            <p className="text-[13px] leading-5 text-muted">On the classroom device, open Kakshya’s board screen and select Get connection code. Enter the six digits displayed there.</p>
            <label className="mt-4 block text-[13px] font-semibold">Board connection code
              <input className={input + ' mt-1 font-mono text-lg tracking-widest'} inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" required value={connectCode} onChange={(event) => setConnectCode(event.target.value)} disabled={Boolean(busy)} placeholder="000000"/>
            </label>
            {classroomCredentialError(connectCode, 'connection') && <p role="status" className="mt-2 text-[12px] text-danger-strong">{classroomCredentialError(connectCode, 'connection')}</p>}
            {roomError && <p role="alert" className="mt-3 rounded-lg bg-danger-soft p-3 text-[13px] text-danger-strong">{roomError}</p>}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" className={outline} disabled={Boolean(busy)} onClick={closeConnection}>Cancel</button>
              <button type="submit" className={button} disabled={Boolean(busy) || !roomsReady || roomsLoading || !validBoardConnectionCode(connectCode)}>{busy === 'room-connect' ? 'Approving…' : 'Approve connection'}</button>
            </div>
            <details className="mt-5 border-t border-line pt-3">
              <summary className="cursor-pointer text-[13px] text-muted">Troubleshooting: long setup code</summary>
              <button type="button" className={outline + ' mt-2'} disabled={roomWritesDisabled} onClick={async () => { if (await closeConnection()) void newPairCode(connectRoom) }}>Generate long setup code</button>
            </details>
          </form>}
        </RoomDialog>}
        {editingRoom && <RoomDialog title={'Manage ' + roomLabel(editingRoom.name)} onClose={closeRoomForm}>
          <form onSubmit={(event) => saveRoomClasses(event, editingRoom)}>
            <p className="mb-4 text-[13px] text-muted">{roomPresenceLabel(editingRoom)}</p>
            <Field label="Room number or name"><input className={input} required maxLength={80} value={editingRoomName} disabled={Boolean(busy)} onChange={(event) => setEditingRoomName(event.target.value)}/></Field>
            <RoomClassChoices classes={classes} ids={editingClassIds} setIds={setEditingClassIds} disabled={Boolean(busy)}/>
            {roomError && <p role="alert" className="mt-3 rounded-lg bg-danger-soft p-3 text-[13px] text-danger-strong">{roomError}</p>}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" className={outline} disabled={Boolean(busy)} onClick={closeRoomForm}>Cancel</button>
              <button type="submit" className={button} disabled={roomWritesDisabled || !editingRoomName.trim() || !editingClassIds.length}>{busy === 'room-edit' ? 'Saving…' : 'Save room changes'}</button>
            </div>
          </form>
          <details className="mt-5 border-t border-line pt-4">
            <summary className="cursor-pointer text-[13px] font-semibold text-muted">Advanced room settings</summary>
            <p className="mt-2 text-[12px] text-muted">Save or discard room edits before changing board access. Replacing or unpairing a board disconnects its current session.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {editingRoom.paired && <button type="button" className={outline} disabled={roomWritesDisabled || editingRoomDirty} onClick={() => { if (closeRoomForm()) void newPairCode(editingRoom) }}>Replace setup code</button>}
              {editingRoom.paired && <button type="button" className={outline} disabled={roomWritesDisabled || editingRoomDirty} onClick={() => { if (closeRoomForm()) void revokeBoard(editingRoom) }}>Unpair board</button>}
              <button type="button" className={outline + ' text-danger-strong'} disabled={roomWritesDisabled || editingRoomDirty} onClick={() => { if (closeRoomForm()) void removeRoom(editingRoom) }}>Remove room</button>
            </div>
          </details>
        </RoomDialog>}
      </section>}

      {setupSection === 'schedule' && <TimetableWorkspace
        orgId={orgId} classroom={selected} classes={classes} rooms={roomDevices}
        teachers={teachers} teacherAssignment={teacherAssignment} shifts={shifts} date={date}
        shiftsReady={ready && !loading}
        shiftsLoading={loading || availability === 'loading' || (availability === 'ready' && !ready)}
        shiftsError={!ready && !loading ? error : ''}
        onRetryShifts={() => void refresh()}
        onDateChange={setDate}
        onSelectClass={(nextId) => {
          if (String(nextId) === String(selected?.id)) return
          setNotice(''); setSecret(null)
        }}
        onRefreshShifts={async () => {
          await refresh()
          await refreshDayPlan()
        }}
        onOpenRooms={() => selectWorkspaceSection('rooms')}
        onManageTeachers={() => onOpenClasses?.(selected?.id)}
        openEditorToken={timetableOpenToken}
        onRegisterNavigationGuard={registerScheduleExitGuard}
      />}

      {setupSection === 'teachers' && <section id="teacher-pins-section" className="scroll-mt-6 space-y-4" aria-label="Teacher PIN setup">
        {!teacherReadinessKnown && (teacherPinReadiness.key !== requestedKey || teacherPinReadiness.loading || teacherPinReadiness.localDate !== pinDate || pinDate !== nepalDate())
          ? <p role="status" className="rounded-xl border border-line bg-white p-5 text-[13px] text-muted">Checking teacher readiness…</p>
          : !teacherReadinessKnown ? <div role="alert" className="rounded-xl border border-line bg-white p-4">
              <p className="font-semibold text-ink">Teacher status unavailable</p>
              <p className="mt-1 text-[13px] text-muted">{teacherPinReadiness.error || 'Refresh to verify today’s status.'}</p>
              <button type="button" className={outline + ' mt-3'} onClick={() => void refreshTeacherPins()}>Retry status</button>
            </div> : <>
          <section aria-label="Teaching eligibility overview" className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-white py-3">
            {[
              ['Assigned', teacherPinReadiness.assignedCount],
              ['Eligible', teacherDirectory.eligible],
              ['Needs review', teacherDirectory.review],
            ].map(([label, count]) => <div key={label} className="px-2 text-center sm:px-5 sm:text-left">
              <p className="text-xs font-medium text-muted">{label}</p>
              <p className="mt-1 text-xl font-bold text-ink">{count}</p>
            </div>)}
          </section>
          {teacherDirectory.rosterMismatch && <p role="status" className="rounded-lg border border-line bg-white p-3 text-[13px] text-muted">Assignments have changed since this workspace loaded. Status is from the latest verified response; some names may be unavailable. Refresh the institution to update the class roster.</p>}
          {!teacherPinReadiness.assignedCount ? <div className="rounded-xl border border-line bg-white p-6 text-center">
            <h4 className="font-semibold text-ink">No teachers assigned</h4>
            <p className="mt-2 text-[13px] text-muted">Assign teachers to this academic class before preparing classroom lessons.</p>
          </div> : <section aria-label="Teacher readiness directory" className="overflow-hidden rounded-xl border border-line bg-white">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4">
              <div>
                <h4 className="font-semibold text-ink">Daily PINs · {teacherDirectory.issued} of {teacherDirectory.eligible} generated</h4>
                <p className="mt-1 text-[12px] text-muted">A generated PIN does not mean the teacher is present or teaching.</p>
              </div>
              {(teacherPinReadiness.assignedCount > 1 || teacherSearch || teacherFilter !== 'all') && <>
              <label className="w-full sm:w-[220px]"><span className="sr-only">Find teacher</span><input type="search" className={input} value={teacherSearch} onChange={(event) => setTeacherSearch(event.target.value)} placeholder="Find teacher"/></label>
              <div className="grid w-full grid-cols-2 gap-1 sm:flex sm:flex-wrap" aria-label="Filter teachers">
                {[{id:'all', title:'All teachers', count:teacherPinReadiness.assignedCount},
                  {id:'review', title:'Needs review', count:teacherDirectory.review},
                  {id:'not-issued', title:'PIN not generated', count:teacherDirectory.eligible-teacherDirectory.issued},
                  {id:'issued', title:'PIN generated', count:teacherDirectory.issued}].map((filter) =>
                    <button key={filter.id} type="button" aria-pressed={teacherFilter === filter.id} onClick={() => setTeacherFilter(filter.id)}
                      className={'focus-ring min-h-10 rounded-lg px-3 text-[12px] font-semibold ' + (teacherFilter === filter.id ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-subtle')}>
                      {filter.title} ({filter.count})
                    </button>)}
              </div>
              </>}
            </div>
            <div className="divide-y divide-line">
              {visibleTeachers.map((teacher) => <article key={teacher.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-4">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[14px] font-semibold text-ink">{teacher.name}</p>
                  <p className="mt-1 text-[12px] text-muted">{teacher.status === 'review' ? teacher.reason : 'Eligible to teach'}</p>
                </div>
                <span className={'text-[12px] font-semibold ' + (teacher.status === 'review' ? 'text-attention-strong' : 'text-muted')}>
                  {teacher.status === 'review' ? 'Needs account review' : teacher.status === 'issued' ? 'PIN generated' : 'PIN not generated'}
                </span>
              </article>)}
              {!visibleTeachers.length && <p className="p-6 text-center text-[13px] text-muted">No teachers match this filter or search.</p>}
            </div>
            {teacherDirectory.review > 0 && <div className="border-t border-line p-4 text-[13px] text-muted">
              <p>Review account access in People. Changing classroom settings cannot grant teaching entitlement.</p>
              {teacherPinReadiness.ineligible.some((teacher) => teacher.reason === 'Account is inactive.') &&
                <p className="mt-1">Inactive accounts require an account administrator to reactivate them.</p>}
              <button type="button" className={outline + ' mt-3'} onClick={onOpenPeople}>View people</button>
            </div>}
          </section>}
        </>}
        <details className="rounded-xl border border-line bg-white p-4" aria-label="How teachers access boards">
          <summary className="focus-ring cursor-pointer text-[13px] font-semibold text-ink">How teachers use classroom boards</summary>
          <p className="mt-2 text-[13px] text-muted">Teachers manage their PIN from their own account. The coordinator can see issuance status, never the PIN itself.</p>
          <p className="mt-1 text-[13px] text-muted">For the first opening, a teacher approves the board from their personal account. PIN issuance alone does not approve a classroom or start a lesson.</p>
        </details>
      </section>}

      </>}
    </>}
    <SecretDialog secret={secret} onClose={() => setSecret(null)}/>
  </section>
}
