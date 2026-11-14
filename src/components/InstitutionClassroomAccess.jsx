import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import WeeklyRoutinePanel from './WeeklyRoutinePanel'
import { scheduleForDate } from '../lib/classroomDaySchedule'
import {
  ArrowRight, CalendarDays, Check, Copy, KeyRound, LockKeyhole,
  MonitorUp, Plus, RefreshCw, X, Loader2, AlertCircle, UsersRound,
} from 'lucide-react'
import {
  createClassShift, updateClassShift, cancelClassShift, issueClassCredential, loadClassShifts,
  restoreWeeklyRoutineDate,
  loadRoomDevices, createRoomDevice, issueRoomPairCode, revokeRoomDevice,
  editRoomDevice, removeRoomDevice, restoreRoomDevice, launchRoomShift,
  previewInstitutionDay, launchInstitutionDay,
  updateRoomClasses, loadTeacherPinReadiness,
  nepalDate, nepalIso, nepalTime, nepalClock24,
} from '../lib/classroomAccessApi'

const input = 'focus-ring min-h-11 w-full rounded-xl border border-[#DDE5F0] bg-white px-3.5 text-[14px] font-medium text-ink placeholder:text-[#9CA8B8] focus:border-brand'
const button = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#155EEF] px-4 text-[14px] font-semibold text-white transition-colors hover:bg-[#0E4DCF] disabled:cursor-not-allowed disabled:opacity-50'
const outline = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[14px] font-semibold text-[#344054] transition-colors hover:bg-[#F5F8FE] disabled:cursor-not-allowed disabled:opacity-50'
const roomLabel = (name) => /^room\b/i.test(String(name || '').trim())
  ? String(name).trim() : 'Room ' + String(name || '').trim()

function Field({ label, children, help }) {
  return <label className="block min-w-0">
    <span className="mb-1.5 block text-[13px] font-semibold text-[#475467]">{label}</span>
    {children}
    {help && <span className="mt-1 block text-[11px] leading-relaxed text-muted">{help}</span>}
  </label>
}

function SecretDialog({ secret, onClose }) {
  const [copied, setCopied] = useState(false)
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  useEffect(() => {
    if (!secret) return undefined
    setCopied(false)
    const previous = document.activeElement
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
    return () => { document.removeEventListener('keydown', onKeyDown); if (previous?.isConnected) previous.focus() }
  }, [Boolean(secret)])
  if (!secret) return null
  const pairing = secret.type === 'room'
  const sharedPin = secret.type === 'shared-pin'
  async function copy() {
    try {
      await navigator.clipboard.writeText(secret.value)
      setCopied(true)
    } catch { setCopied(false) }
  }
  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0A1530]/65 p-4 backdrop-blur-sm" role="presentation">
    <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="issued-secret-title" className="w-full max-w-[430px] rounded-[24px] border border-white/30 bg-white p-6 shadow-2xl sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand">{pairing ? <MonitorUp size={20}/> : <KeyRound size={20}/>}</div>
        <button ref={closeRef} type="button" className="focus-ring rounded-lg p-2 text-muted hover:bg-subtle" aria-label="Close secret" onClick={onClose}><X size={19}/></button>
      </div>
      <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.12em] text-brand">{pairing ? 'ROOM BOARD SETUP' : sharedPin ? 'TEACHING PIN' : 'CLASS ACCOUNT'}</p>
      <h2 id="issued-secret-title" className="mt-1 text-[21px] font-bold tracking-tight text-ink">
        {pairing ? 'Setup code for ' + roomLabel(secret.name) : sharedPin ? 'Today’s teaching PIN' : 'Class account details'}
      </h2>
      <p className="mt-2 text-[13px] leading-6 text-muted">
        {pairing ? 'On the room device or in a separate browser profile, paste this at /classroom — not the 4-digit teaching PIN.' : sharedPin ? 'For assigned teachers after a shift opens. Keep it private.' : 'Keep this password private.'}
      </p>
      {!pairing && <p className="mt-4 text-[12px] text-muted">{sharedPin ? 'Teaching date: ' : 'Login ID: '}{secret.name}</p>}
      <div className="mt-4 rounded-xl border border-[#CFE0FE] bg-brand-soft px-4 py-5 text-center">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#60718C]">{pairing ? 'ROOM SETUP CODE · ONE USE' : sharedPin ? '4-DIGIT TEACHING PIN' : 'PASSWORD'}</p>
        <p className={'mt-2 select-all break-all font-mono font-bold text-ink ' + (sharedPin ? 'text-[28px] tracking-[0.25em]' : 'text-[15px] tracking-[0.05em] sm:text-[17px]')}>{secret.value}</p>
      </div>
      <p className="mt-4 text-[12px] leading-5 text-[#67572B]">
        {pairing ? 'Expires in 10 minutes. Pairing remains valid after setup, but does not guarantee the board is currently online.' : sharedPin ? 'Shown once. Rotate it if someone else has seen it.' : 'Shown once. Store it securely.'}
      </p>
      <div className="mt-6 flex gap-2">
        <button type="button" className={outline + ' flex-1'} onClick={copy}>{copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? 'Copied' : pairing ? 'Copy setup code' : sharedPin ? 'Copy PIN' : 'Copy password'}</button>
        <button type="button" className={button + ' flex-1'} onClick={onClose}>Done</button>
      </div>
    </section>
  </div>
}

export default function InstitutionClassroomAccess({ orgId, classes = [], initialClassId = '', initialOpenSetup = false, onOpenClasses, onOpenPeople }) {
  const [classId, setClassId] = useState(initialClassId)
  const selected = classes.find((item) => item.id === classId) || classes[0] || null
  const [shifts, setShifts] = useState([])
  const [shiftId, setShiftId] = useState('')
  const [busy, setBusy] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [disabled, setDisabled] = useState(false)
  const [availability, setAvailability] = useState('loading')
  const [loadedKey, setLoadedKey] = useState('')
  const loadVersionRef = useRef(0)
  const [secret, setSecret] = useState(null)
  const [roomDevices, setRoomDevices] = useState([])
  const [roomsLoading, setRoomsLoading] = useState(false)
  const [roomError, setRoomError] = useState('')
  const [roomFormOpen, setRoomFormOpen] = useState(false)
  const [editingRoomId, setEditingRoomId] = useState('')
  const [editingRoomName, setEditingRoomName] = useState('')
  const [roomSearch, setRoomSearch] = useState('')
  const [launchRooms, setLaunchRooms] = useState({})
  const [editingClassIds, setEditingClassIds] = useState([])
  const [roomName, setRoomName] = useState('')
  const [roomClassIds, setRoomClassIds] = useState([])
  const [teacherPinReadiness, setTeacherPinReadiness] = useState({ key: '', rows: [], ineligible: [], loading: true, error: '' })
  const [coordinatorMode, setCoordinatorMode] = useState('today')
  const [setupSection, setSetupSection] = useState('rooms')
  const [classToolsOpen, setClassToolsOpen] = useState(Boolean(initialOpenSetup))
  const [dayPlan, setDayPlan] = useState({ ready: [], skipped: [], loading: true, error: '' })
  const [dayLaunchReceipt, setDayLaunchReceipt] = useState(null)
  const [setupFocus, setSetupFocus] = useState('')
  const workspaceNavRef = useRef(null)
  const previousWorkspaceRef = useRef('')
  const [editor, setEditor] = useState('')
  const [date, setDate] = useState(nepalDate)
  const [shift, setShift] = useState({ label: 'Teaching day', start: '08:00', end: '17:00' })
  const [editShiftId, setEditShiftId] = useState('')
  const [shiftDraft, setShiftDraft] = useState(null)
  const [weeklyOverview, setWeeklyOverview] = useState({ status: 'loading', routines: [] })
  const [weeklyRefreshToken, setWeeklyRefreshToken] = useState(0)
  const [dateAction, setDateAction] = useState(null)
  const dayShifts = shifts.filter((item) => item.local_date === date)
  const scheduleRows = scheduleForDate({
    date, classroomId: selected?.id, routines: weeklyOverview.routines, shifts,
    teachers: selected?.teachers || [],
  })
  const canEditRow = (row) => row.status === 'planned' && (
    Date.parse(nepalIso(date, row.start)) > Date.now()
  )
  const canRestoreSkippedRow = (row) => row.kind === 'recurring' && row.skipped
    && Date.parse(nepalIso(date, row.start)) > Date.now()
  const requestDateAction = (ruleId, action) => setDateAction((previous) => ({
    token: (previous?.token || 0) + 1, ruleId, action, date,
  }))
  const runnableDayShifts = dayShifts.filter((item) => item.status !== 'cancelled')
  const classRooms = roomDevices.filter((room) =>
    room.enabled && room.classes?.some((klass) => klass.id === selected?.id))
  const pairedClassRooms = classRooms.filter((room) => room.paired)
  const activeRooms = roomDevices.filter((room) => room.enabled)
  const connectedRooms = activeRooms.filter((room) => room.paired)
  const roomsToPair = activeRooms.filter((room) => !room.paired)
  const currentShift = dayShifts.find((item) => item.id === shiftId) || dayShifts[0] || null
  const teachers = selected?.teachers || []
  const eligiblePinIds = new Set(teacherPinReadiness.rows.map((row) => row.teacher_id))
  const eligiblePinTeachers = teachers.filter((teacher) => eligiblePinIds.has(teacher.id))
  const teacherReadinessKnown = teacherPinReadiness.key === (selected && orgId ? orgId + '/' + selected.id : '')
    && !teacherPinReadiness.loading && !teacherPinReadiness.error
  const teacherLaunchAllowed = !teacherReadinessKnown || eligiblePinTeachers.length > 0
  const otherAssignedCount = teachers.length - eligiblePinTeachers.length
  const requestedKey = selected && orgId ? orgId + '/' + selected.id : ''
  const ready = availability === 'ready' && loadedKey === requestedKey
  useEffect(() => {
    const version = ++loadVersionRef.current
    if (!selected?.id || !orgId) {
      setShifts([]); setShiftId(''); setLoadedKey(''); setAvailability('ready'); return undefined
    }
    setLoading(true); setLoadedKey(''); setAvailability('loading'); setError(''); setShifts([]); setShiftId(''); setEditor(''); setEditShiftId('')
    loadClassShifts(orgId, selected.id).then((result) => {
      if (version !== loadVersionRef.current) return
      setLoading(false)
      setDisabled(!result.ok && result.kind === 'disabled')
      setAvailability(result.ok ? 'ready' : result.kind || 'error')
      if (!result.ok) { setLoadedKey(''); setError(result.error); return }
      setLoadedKey(orgId + '/' + selected.id)
      const next = result.data?.shifts || []
      setShifts(next)
      setShiftId(next.find((s) => s.local_date === date)?.id || next[0]?.id || '')
    })
    return () => { loadVersionRef.current += 1 }
  }, [orgId, selected?.id])

  useEffect(() => {
    if (!ready || !orgId) return undefined
    let alive = true
    setRoomsLoading(true)
    loadRoomDevices(orgId).then((result) => {
      if (!alive) return
      setRoomsLoading(false)
      if (result.ok) {
        setRoomDevices(result.data?.rooms || [])
        setRoomError('')
      } else {
        setRoomError(result.error || 'Room devices are unavailable.')
      }
    })
    return () => { alive = false }
  }, [orgId, ready])

  useEffect(() => {
    if (!ready || !orgId || !selected?.id) return undefined
    let active = true
    const key = orgId + '/' + selected.id
    setTeacherPinReadiness({ key, rows: [], ineligible: [], loading: true, error: '' })
    loadTeacherPinReadiness(orgId, selected.id).then((result) => {
      if (!active) return
      setTeacherPinReadiness(result.ok
        ? { key, rows: result.data?.teachers || [], ineligible: result.data?.ineligible || [], loading: false, error: '' }
        : { key, rows: [], ineligible: [], loading: false, error: result.error || 'Unable to check PIN status.' })
    })
    return () => { active = false }
  }, [orgId, selected?.id, ready])

  async function refreshDayPlan() {
    if (!orgId) return
    setDayPlan((prev) => ({ ...prev, loading: true, error: '' }))
    const result = await previewInstitutionDay(orgId)
    setDayPlan(result.ok ? {
      ready: result.data?.ready || [], skipped: result.data?.skipped || [],
      localDate: result.data?.local_date || '',
      loading: false, error: '',
    } : {
      ready: [], skipped: [], loading: false,
      error: result.error || 'Could not load the institution launch plan.',
    })
  }

  useEffect(() => {
    if (!orgId || date !== nepalDate() || !ready) return undefined
    let active = true
    setDayPlan((prev) => ({ ...prev, loading: true, error: '' }))
    previewInstitutionDay(orgId).then((result) => {
      if (!active) return
      setDayPlan(result.ok ? {
        ready: result.data?.ready || [], skipped: result.data?.skipped || [],
        localDate: result.data?.local_date || '',
        loading: false, error: '',
      } : {
        ready: [], skipped: [], loading: false,
        error: result.error || 'Could not load the institution launch plan.',
      })
    })
    return () => { active = false }
  }, [orgId, date, ready])

  async function launchAllToday() {
    if (!orgId || busy || date !== nepalDate() || dayPlan.loading) return
    const pending = dayPlan.ready.filter((item) => !item.already_launched && !item.auto_prepare)
    if (!pending.length) return
    if (!window.confirm(
      'Prepare ' + pending.length + ' scheduled class shift' + (pending.length === 1 ? '' : 's') +
      ' across the institution today? This will NOT start teacher lessons or give access to teacher files.',
    )) return
    setBusy('day-launch')
    setError('')
    setNotice('')
    const result = await launchInstitutionDay(orgId)
    setBusy('')
    if (!result.ok) { setError(result.error); return }
    const data = result.data || {}
    setDayLaunchReceipt(data)
    const launchedCount = (data.launched || []).length
    const skippedCount = (data.skipped || []).length
    setNotice(launchedCount + ' class shift' + (launchedCount === 1 ? '' : 's') +
      ' prepared for today.' + (skippedCount ? ' ' + skippedCount + ' need attention.' : '') +
      ' The first assigned teacher must approve the board QR before PIN-only teaching.')
    await Promise.all([refreshDayPlan(), refresh()])
  }

  async function refreshTeacherPins() {
    if (!selected?.id || !orgId) return
    const key = orgId + '/' + selected.id
    setTeacherPinReadiness((old) => ({ ...old, loading: true, error: '' }))
    const result = await loadTeacherPinReadiness(orgId, selected.id)
    setTeacherPinReadiness(result.ok
      ? { key, rows: result.data?.teachers || [], ineligible: result.data?.ineligible || [], loading: false, error: '' }
      : { key, rows: [], ineligible: [], loading: false, error: result.error || 'Unable to check PIN status.' })
  }

  async function refreshRooms() {
    const result = await loadRoomDevices(orgId)
    if (result.ok) {
      setRoomDevices(result.data?.rooms || [])
      setRoomError('')
    } else {
      setRoomError(result.error || 'Room devices are unavailable.')
    }
  }

  async function refresh(prefer) {
    if (!selected) return
    const version = ++loadVersionRef.current
    const result = await loadClassShifts(orgId, selected.id)
    if (version !== loadVersionRef.current) return
    if (!result.ok) {
      setAvailability(result.kind || 'error')
      setDisabled(result.kind === 'disabled')
      setLoadedKey('')
      setError(result.error)
      return
    }
    const next = result.data?.shifts || []
    setShifts(next)
    setLoadedKey(orgId + '/' + selected.id)
    setShiftId(prefer || currentShift?.id || next[0]?.id || '')
    setError('')
    setDisabled(false)
    setAvailability('ready')
  }
  async function act(key, action, success, preferShift) {
    if (busy) return
    setBusy(key); setError(''); setNotice('')
    if (key.startsWith('room')) setRoomError('')
    const result = await action()
    setBusy('')
    if (!result.ok) {
      if (key.startsWith('room')) setRoomError(result.error)
      else setError(result.error)
      return null
    }
    if (success) setNotice(success)
    if (key === 'shift') await refresh(preferShift?.(result.data))
    return result.data
  }
  function selectWorkspaceSection(section) {
    // A launch success is relevant on Today, not while editing a room or schedule.
    setNotice('')
    if (section === 'today') {
      setDate(nepalDate())
      setShiftId('')
      setCoordinatorMode('today')
      setSetupFocus('')
      return
    }
    setCoordinatorMode('manage')
    setSetupSection(section)
  }

  function openSetup(section, { newShift = false } = {}) {
    const selectedSection = section === 'board-section-title' ? 'rooms'
      : section === 'shift-section-title' ? 'schedule' : 'teachers'
    selectWorkspaceSection(selectedSection)
    setSetupFocus(section)
    if (newShift) setEditor('shift')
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
    if (!setupFocus) workspaceNavRef.current?.scrollIntoView({
      behavior: 'smooth', block: 'start',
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
    if (!selected || busy) return
    const roomId = launchRooms[shiftItem.id] || pairedClassRooms[0]?.id
    const room = pairedClassRooms.find((item) => item.id === roomId)
    if (!room) {
      setError('Assign this class to a paired room board before launching.')
      return
    }
    const launched = await act('shift-launch',
      () => launchRoomShift(orgId, room.id, shiftItem.id),
      'Class launched for ' + roomLabel(room.name) +
        '. The opening QR/code will appear automatically on its paired board.')
    if (launched) {
      setShiftId(shiftItem.id)
    }
  }

  async function credential() {
    if (!selected || !window.confirm('Issue a new class password? If this class already has one, its current board sessions will be invalidated.')) return
    const issued = await act('credential', () => issueClassCredential(orgId, selected.id))
    if (issued) setSecret({ type: 'credential', name: issued.login_name, value: issued.password })
  }
  async function restoreSkippedDate(row) {
    if (!selected || busy || !canRestoreSkippedRow(row)) return
    if (!window.confirm(
      'Restore ' + row.label + ' on ' + date +
      '? The normal timetable for this date will run again.',
    )) return
    const restored = await act(
      'shift',
      () => restoreWeeklyRoutineDate(orgId, row.ruleId, date),
      'Class restored for ' + date + '. The weekly timetable is unchanged.',
    )
    if (!restored) return
    setWeeklyOverview((current) => ({
      ...current,
      routines: current.routines.map((rule) =>
        rule.id === row.ruleId
          ? { ...rule, skipped_dates: (rule.skipped_dates || []).filter(
            (entry) => entry.local_date !== date,
          ) }
          : rule),
    }))
    setWeeklyRefreshToken((value) => value + 1)
    void refreshDayPlan()
  }

  async function cancelScheduledShift(item) {
    if (!selected || busy || item.status !== 'planned' ||
        Date.parse(item.opens_at) <= Date.now()) return
    if (!window.confirm(
      'Cancel ' + item.label + '? This prevents the class from opening at this time. ' +
      'The cancelled record will remain for audit; it is not permanently deleted.',
    )) return
    const result = await act(
      'shift', () => cancelClassShift(orgId, selected.id, item.id, item.revision),
      'Scheduled shift cancelled. Its history was kept.',
    )
    if (result) { setEditShiftId(''); setShiftDraft(null) }
  }

  async function addShift(event) {
    event.preventDefault()
    if (!selected) return
    const startsAt = Date.parse(nepalIso(date, shift.start))
    const endsAt = Date.parse(nepalIso(date, shift.end))
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt)
        || startsAt <= Date.now() || startsAt >= endsAt) {
      setError('Choose a future start time and an end time after it.')
      return
    }
    const made = await act('shift', () => createClassShift(orgId, selected.id, {
      label: shift.label, local_date: date,
      opens_at: nepalIso(date, shift.start), closes_at: nepalIso(date, shift.end),
      timezone_name: 'Asia/Kathmandu',
    }), 'One-time class added for ' + date + '. Open it from Today when its time arrives.', (value) => value?.id)
    if (made) setEditor('')
  }
  async function saveShift(event) {
    event.preventDefault()
    if (!selected || !shiftDraft || !editShiftId) return
    const updated = await act('shift', () => updateClassShift(orgId, selected.id, editShiftId, {
      label: shiftDraft.label, local_date: shiftDraft.date,
      opens_at: nepalIso(shiftDraft.date, shiftDraft.start),
      closes_at: nepalIso(shiftDraft.date, shiftDraft.end),
      revision: shiftDraft.revision,
    }), 'Teaching hours updated. The board will see the new time on refresh.', () => editShiftId)
    if (updated) {
      setDate(shiftDraft.date)
      setEditShiftId('')
      setShiftDraft(null)
    }
  }
  async function addRoom(event) {
    event.preventDefault()
    if (!roomName.trim() || roomClassIds.length === 0) {
      setRoomError('Choose a room name and at least one class.')
      return
    }
    const issued = await act('room', () => createRoomDevice(orgId, roomName, roomClassIds))
    if (!issued) return
    setSecret({ type: 'room', name: issued.room_name, value: issued.pairing_code })
    setRoomName('')
    setRoomClassIds([])
    setRoomFormOpen(false)
    await refreshRooms()
  }
  async function newPairCode(room) {
    if (room.paired && !window.confirm('Replace the setup code for ' + roomLabel(room.name) + '? The current board will be unpaired.')) return
    const issued = await act('room-code', () => issueRoomPairCode(orgId, room.id))
    if (!issued) return
    setSecret({ type: 'room', name: issued.room_name, value: issued.pairing_code })
    await refreshRooms()
  }
  async function saveRoomClasses(event, room) {
    event.preventDefault()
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
    if (!window.confirm(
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
    const result = await act('room-restore', () => restoreRoomDevice(orgId, room.id),
      'Room restored. Generate a fresh setup code to connect the board again.')
    if (result) await refreshRooms()
  }

  async function revokeBoard(room) {
    if (!window.confirm('Unpair ' + roomLabel(room.name) + '? The board will need a new setup code to reconnect.')) return
    const result = await act('room-revoke', () => revokeRoomDevice(orgId, room.id))
    if (result) await refreshRooms()
  }


  const setupSteps = [
    {
      name: 'Assign eligible teachers', ready: teacherReadinessKnown && eligiblePinTeachers.length > 0,
      checking: teacherPinReadiness.key !== requestedKey || teacherPinReadiness.loading,
      error: Boolean(teacherPinReadiness.error), retry: refreshTeacherPins,
      action: onOpenClasses, actionText: 'Manage teachers',
    },
    {
      name: 'Assign a room', ready: classRooms.length > 0,
      checking: roomsLoading, error: Boolean(roomError), retry: refreshRooms,
      action: () => openSetup('board-section-title'), actionText: 'Choose room',
    },
    {
      name: 'Pair its board', ready: pairedClassRooms.length > 0,
      checking: roomsLoading, error: Boolean(roomError), retry: refreshRooms,
      action: () => openSetup('board-section-title'), actionText: 'Set up board',
    },
    {
      name: 'Set teaching hours', ready: runnableDayShifts.length > 0,
      checking: false,
      action: () => openSetup('shift-section-title', { newShift: true }),
      actionText: 'Set hours',
    },
  ]
  const nextSetupStep = setupSteps.find((step) => !step.ready)
  const setupReadyCount = setupSteps.filter((step) => step.ready).length

  return <section className="mt-4 w-full max-w-[1120px] space-y-3 font-sans" aria-label="Classroom setup">
    {coordinatorMode === 'manage' && setupSection !== 'rooms' && <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[12px] font-semibold text-muted">Select class</p>
        {classes.length > 1
          ? <select aria-label="Select classroom" className={input + ' mt-1 max-w-[320px] text-[16px] font-bold'} value={selected?.id || ''} onChange={(event) => {
            setClassId(event.target.value); setLoadedKey(''); setAvailability('loading')
            setNotice(''); setSecret(null); setEditor('')
          }}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          : <h2 className="mt-1 text-[18px] font-bold tracking-tight text-ink">{selected?.name || 'Classroom setup'}</h2>}
        {selected && <p className="mt-1 text-[12px] text-muted">{teachers.length} assigned teacher{teachers.length === 1 ? '' : 's'}</p>}
      </div>
      <button type="button" onClick={onOpenClasses} className={outline + ' !min-h-10 !px-3 !text-[12px]'}><UsersRound size={15}/> Manage teachers <ArrowRight size={14}/></button>
    </div>}

    <nav ref={workspaceNavRef} aria-label="Classroom workspace navigation"
      className="scroll-mt-28 flex gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1">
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
          className={'focus-ring flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-[13px] font-semibold transition-colors ' +
            (active ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-subtle hover:text-ink')}>
          <Icon size={16}/>{title}
        </button>
      })}
    </nav>

    {notice && <p role="status" className="flex items-center gap-2 text-[13px] font-medium text-success-strong"><Check size={16}/>{notice}</p>}
    {(loading || (selected && availability === 'loading') || (selected && availability === 'ready' && !ready)) && <p role="status" className="flex items-center gap-2 rounded-panel border border-line bg-white p-5 text-[13px] text-muted">
      <Loader2 size={18} className="animate-spin"/> Loading classroom…
    </p>}
    {!loading && !selected && <div className="rounded-panel border border-line bg-white p-6">
      <p className="font-semibold text-ink">No class selected</p>
      <button type="button" className={button + ' mt-4'} onClick={onOpenClasses}>Create a class <ArrowRight size={15}/></button>
    </div>}
    {!loading && selected && availability !== 'ready' && availability !== 'loading' && <section role="alert" className="rounded-panel border border-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <AlertCircle size={19} className="shrink-0 text-attention-strong"/>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14px] font-bold text-ink">{availability === 'disabled' ? 'Classroom setup is off' : availability === 'forbidden' ? 'Access restricted' : 'Unable to load classroom'}</h3>
          <p className="mt-0.5 text-[12px] text-muted">{error}</p>
        </div>
        <button type="button" onClick={() => void refresh()} className={outline}><RefreshCw size={15}/> Retry</button>
      </div>
      {availability === 'disabled' && <details className="mt-3 border-t border-line pt-3 text-[12px] text-muted">
        <summary className="focus-ring cursor-pointer text-brand">Local testing guide</summary>
        <p className="mt-2">Run <code className="font-mono">python scripts/classroom_local_doctor.py</code> on the Django server. Enable <code className="font-mono">KAKSHYA_CLASSROOM_ACCESS_ENABLED=1</code> and <code className="font-mono">KAKSHYA_CLASSROOM_LOBBY_ENABLED=1</code> locally after checking the existing classroom schema.</p>
      </details>}
    </section>}

    {!loading && selected && ready && <>
      {coordinatorMode === 'today' && <section aria-label="Coordinator daily classroom dashboard" className="rounded-panel border border-line bg-surface p-4 sm:p-5">

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[19px] font-bold text-ink">Today</h3>
            <p className="mt-1 text-[13px] text-muted">Weekly classes open automatically. Launch one-off shifts here.</p>
          </div>
          <span aria-label="Daily classroom date" className="text-[12px] font-semibold text-muted">
            {nepalDate()}
          </span>
        </div>
        {date === nepalDate() && <section className="mt-5 rounded-xl border border-brand/25 bg-brand-soft/30 p-4" aria-label="Launch all institution classes today">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h4 className="text-[16px] font-bold text-ink">All classrooms</h4>
              {dayPlan.loading ? <p role="status" className="mt-2 text-[12px] text-muted">Checking all classrooms…</p>
                : dayPlan.error ? <p role="alert" className="mt-2 text-[12px] text-danger-strong">{dayPlan.error}</p>
                : dayPlan.ready.length === 0 && dayPlan.skipped.length === 0
                  ? <div className="mt-2 flex flex-wrap items-center gap-3">
                      <p className="text-[13px] text-muted">No classes scheduled today.</p>
                      <button type="button" className="focus-ring text-[13px] font-semibold text-brand underline"
                        onClick={() => selectWorkspaceSection('schedule')}>
                        View weekly timetable
                      </button>
                    </div>
                  : <p className="mt-2 text-[13px] font-semibold text-ink">
                      {dayPlan.ready.filter((item) => item.auto_prepare).length} automatic
                      {' · '}{dayPlan.ready.filter((item) => !item.auto_prepare && !item.already_launched).length} manual
                      {' · '}{dayPlan.skipped.length} need attention
                    </p>}
            </div>
            {!dayPlan.loading && !dayPlan.error &&
              dayPlan.ready.some((item) => !item.already_launched && !item.auto_prepare) &&
              <button type="button" className={button} disabled={Boolean(busy)}
                onClick={launchAllToday}>
                <MonitorUp size={17}/>{busy === 'day-launch' ? 'Preparing…' : 'Launch all today'}
              </button>}
          </div>
          {!dayPlan.loading && !dayPlan.error &&
            dayPlan.ready.length + dayPlan.skipped.length > 0 &&
            <div className="mt-4 space-y-2" aria-label="Today's classroom launch status">
              {[...dayPlan.ready.map((item) => ({ ...item, canLaunch: true })),
                ...dayPlan.skipped.map((item) => ({ ...item, canLaunch: false }))].map((item) =>
                <div key={item.shift_id || item.routine_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white p-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-ink">
                      {item.class_name} · {item.room_name || 'Room not ready'}
                    </p>
                    <p className="mt-0.5 text-[12px] text-muted">
                      {item.label} · {nepalTime(item.opens_at)}–{nepalTime(item.closes_at)}
                    </p>
                    {!item.canLaunch && <p className="mt-1 text-[12px] text-attention-strong">{item.reason}</p>}
                  </div>
                  {item.canLaunch
                    ? <span className={'text-[12px] font-semibold ' +
                        (item.already_launched ? 'text-success-strong' : 'text-brand')}>
                        {item.auto_prepare
                          ? item.already_launched ? 'Opening window ready' : 'Automatic at ' + nepalTime(item.auto_ready_at)
                          : item.already_launched ? 'Board prepared' : 'Ready to launch'}
                      </span>
                    : <button type="button" className={outline}
                        onClick={() => {
                          setClassId(item.class_id)
                          if (item.routine_id) selectWorkspaceSection('schedule')
                          else setClassToolsOpen(true)
                        }}>
                        Fix setup <ArrowRight size={14}/>
                      </button>}
                </div>)}
              <p className="text-[12px] text-muted">
                Automatic slots display their opening QR 5 minutes before class. Teachers still approve access.
              </p>
            </div>}
          {dayLaunchReceipt && <p role="status" className="mt-3 text-[12px] text-muted">
            {(dayLaunchReceipt.launched || []).length} launched ·
            {' '}{(dayLaunchReceipt.skipped || []).length} skipped
          </p>}
          <button type="button" className="focus-ring mt-3 text-[12px] font-semibold text-brand underline"
            disabled={Boolean(busy)} onClick={() => void refreshDayPlan()}>Refresh status</button>
        </section>}
        <div className="mt-4 border-t border-line pt-4">
          <button type="button" className={outline} aria-expanded={classToolsOpen}
            onClick={() => setClassToolsOpen((open) => !open)}>
            {classToolsOpen ? 'Hide class setup' : 'Set up or open one class'}
            <ArrowRight size={15}/>
          </button>
        </div>
        {classToolsOpen && <section aria-label="Single class actions" className="mt-4">
          <label className="block text-[12px] font-semibold text-muted">Class
            <select aria-label="Select classroom" className={input + ' mt-1 max-w-[320px]'}
              value={selected?.id || ''} onChange={(event) => {
                setClassId(event.target.value); setLoadedKey(''); setAvailability('loading')
                setNotice(''); setSecret(null); setEditor('')
              }}>
              {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        {nextSetupStep && <section aria-label="Classroom setup checklist"
          className="mt-4 rounded-xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-[14px] font-bold text-ink">Prepare {selected.name}</h4>
            <span className="text-[12px] font-semibold text-muted">
              {setupReadyCount} of 4 ready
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
        {teacherReadinessKnown && eligiblePinTeachers.length > 0 &&
          pairedClassRooms.length > 0 && runnableDayShifts.length > 0 &&
          <p role="status" className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-[12px] font-medium text-success-strong">
            <Check size={16}/>
            {selected.name}: basic setup complete. Confirm launch status above.
          </p>}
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
              {pairedClassRooms.length > 1 && <select className={input}
                aria-label={'Daily launch room for ' + item.label}
                value={launchRooms[item.id] || pairedClassRooms[0].id}
                onChange={(event) => setLaunchRooms((previous) => ({
                  ...previous, [item.id]: event.target.value,
                }))}>
                {pairedClassRooms.map((room) => <option key={room.id} value={room.id}>
                  {roomLabel(room.name)}
                </option>)}
              </select>}
              <button type="button" className={button}
                disabled={Boolean(busy) || !pairedClassRooms.length || !teacherLaunchAllowed}
                onClick={() => launchClass(item)}>
                <MonitorUp size={16}/>{busy === 'shift-launch' ? 'Launching…' :
                  'Launch class on ' + roomLabel(pairedClassRooms.find(
                    (room) => room.id === (launchRooms[item.id] || pairedClassRooms[0]?.id)
                  )?.name || 'board')}
              </button>
            </div>}
          </div>)}
        </div>
        </section>}
      </section>}
      {error && <p role="alert" className="flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft p-3 text-[13px] text-danger-strong"><AlertCircle size={17}/>{error}</p>}
      {coordinatorMode === 'manage' && <>
      {setupSection === 'teachers' && <p className="text-[12px] font-medium text-muted">
        Teacher access · Check PIN readiness and assignments below.
      </p>}
      {setupSection === 'rooms' && <section aria-labelledby="board-section-title"
        className="space-y-3">
        <div className="rounded-2xl border border-[#DBE5F3] bg-white px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 id="board-section-title" className="text-[19px] font-bold tracking-tight text-ink">
                Rooms & boards
              </h3>
              <p className="mt-0.5 text-[12px] text-muted">
                Manage teaching rooms, assignments and board pairing.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={button + ' !min-h-10 !px-3 !text-[12px]'}
                disabled={Boolean(busy)} onClick={() => {
                  setRoomFormOpen((open) => !open)
                  setRoomClassIds(selected ? [selected.id] : [])
                  setRoomError('')
                }}><Plus size={15}/>{roomFormOpen ? 'Close form' : 'Add room'}</button>
              <Link to="/classroom" target="_blank" rel="noopener noreferrer"
                className={outline + ' !min-h-10 !px-3 !text-[12px]'}
                title="Open on the board device or in another browser profile">
                Board screen <ArrowRight size={14}/>
              </Link>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2" aria-label="Room setup overview">
            {[
              { value: activeRooms.length, label: 'Rooms' },
              { value: connectedRooms.length, label: 'Paired' },
              { value: roomsToPair.length, label: 'Need pairing' },
            ].map((metric) => <span key={metric.label}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E1E9F4] bg-[#F7F9FD] px-3 py-1.5">
              <strong className="text-[14px] tabular-nums text-ink">{metric.value}</strong>
              <span className="text-[12px] text-muted">{metric.label}</span>
            </span>)}
          </div>
        </div>
        <details className="rounded-xl border border-line bg-white px-4 py-2.5">
          <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-[#3565A4]">
            Set up a classroom in three steps
          </summary>
          <ol className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-3">
            {[
              { label: 'Create a room', help: 'Name it and assign its classes.',
                complete: activeRooms.length > 0 },
              { label: 'Pair its board', help: 'Enter the setup code on the board.',
                complete: connectedRooms.length > 0 && roomsToPair.length === 0 },
              { label: 'Set timetable', help: 'Set daily or weekday lessons in Schedule.',
                complete: false },
            ].map((step, index) => <li key={step.label}
              className="flex items-start gap-2 rounded-lg bg-[#F8FAFD] p-3">
              <span className={'grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ' +
                (step.complete ? 'bg-[#E6F4EC] text-[#23754A]' : 'bg-[#E7EEFA] text-[#365C99]')}>
                {step.complete ? <Check size={13}/> : index + 1}
              </span>
              <div>
                <p className="text-[12px] font-semibold text-ink">{step.label}</p>
                <p className="mt-1 text-[11px] text-muted">{step.help}</p>
              </div>
            </li>)}
          </ol>
          <p className="mt-2 text-[11px] text-muted">
            Paired does not mean currently online. Board approval still requires a teacher.
          </p>
        </details>
        {roomFormOpen && <form onSubmit={addRoom}
          className="rounded-xl border border-[#C8D9F6] bg-[#F7FAFF] p-4" aria-label="Add teaching room">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-[16px] font-bold text-ink">Add teaching room</h4>
              <p className="mt-1 text-[12px] text-muted">The setup code appears after saving.</p>
            </div>
            <button type="button" className={outline + ' !min-h-9'} aria-label="Close room form"
              onClick={() => setRoomFormOpen(false)}><X size={16}/></button>
          </div>
          <div className="mt-4 max-w-[400px]">
            <Field label="Room number or name"><input className={input} required maxLength={80}
              placeholder="e.g. 204 or Science Lab" value={roomName}
              onChange={(event) => setRoomName(event.target.value)}/></Field>
          </div>
          <fieldset className="mt-4">
            <legend className="text-[12px] font-bold text-ink">Which classes use this room?</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {classes.map((klass) => <label key={klass.id}
                className={'inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 text-[12px] font-semibold ' +
                  (roomClassIds.includes(klass.id) ? 'border-[#8DB7FA] bg-[#E9F1FF] text-[#2256A4]' : 'border-line bg-white text-muted')}>
                <input type="checkbox" checked={roomClassIds.includes(klass.id)}
                  onChange={(event) => setRoomClassIds((previous) => event.target.checked
                    ? [...previous, klass.id] : previous.filter((id) => id !== klass.id))}/>
                {klass.name}
              </label>)}
            </div>
          </fieldset>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className={outline} onClick={() => setRoomFormOpen(false)}>Cancel</button>
            <button type="submit" className={button}
              disabled={Boolean(busy) || !roomName.trim() || !roomClassIds.length}>
              {busy === 'room' ? 'Creating…' : 'Create room & get setup code'}
            </button>
          </div>
        </form>}
        <section aria-label="Manage rooms" className="rounded-xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-[15px] font-bold text-ink">Your rooms</h4>
            </div>
            {activeRooms.length > 3 && <label className="w-full sm:max-w-[280px]">
              <span className="sr-only">Find a room</span>
              <input className={input} type="search" placeholder="Find room or class"
                value={roomSearch} onChange={(event) => setRoomSearch(event.target.value)}/>
            </label>}
          </div>
          {roomsLoading && <p role="status" className="mt-4 text-[13px] text-muted">Loading rooms…</p>}
          {roomError && <p role="alert" className="mt-4 rounded-xl bg-danger-soft p-3 text-[12px] text-danger-strong">{roomError}</p>}
          {!roomsLoading && <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {activeRooms.filter((room) => (
              room.name.toLowerCase().includes(roomSearch.trim().toLowerCase()) ||
              room.classes?.some((klass) => klass.name.toLowerCase().includes(roomSearch.trim().toLowerCase()))
            )).map((room) => <article key={room.id}
              className="min-w-0 rounded-xl border border-[#DEE6F2] bg-white p-3.5 shadow-[0_1px_5px_rgba(33,66,111,.025)]">
              <div className="flex items-start gap-3">
                <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-lg ' +
                  (room.paired ? 'bg-[#ECF8F2] text-[#278259]' : 'bg-[#EEF4FF] text-[#3168BA]')}>
                  <MonitorUp size={18}/>
                </span>
                <div className="min-w-0 flex-1">
                  <h5 className="truncate text-[14px] font-bold text-ink">{roomLabel(room.name)}</h5>
                  <p className={'mt-0.5 text-[11px] font-medium ' + (room.paired ? 'text-[#2B7453]' : 'text-[#9A641E]')}>
                    {room.paired ? 'Paired · online unverified' : 'Needs pairing'}
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <p className="text-[11px] font-medium text-muted">Assigned classes</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {room.classes?.length ? room.classes.map((klass) => <span key={klass.id}
                    className="rounded-md border border-[#E5EAF3] bg-[#F7F9FD] px-2 py-1 text-[11px] font-medium text-[#34466B]">
                    {klass.name}
                  </span>) : <span className="text-[12px] text-attention-strong">No assigned classes</span>}
                </div>
              </div>
              {room.paired && room.re_pair_by &&
                Date.parse(room.re_pair_by) - Date.now() <= 14 * 24 * 60 * 60 * 1000 &&
                <p className="mt-2 text-[11px] font-semibold text-attention-strong">
                  Re-pair soon · schedule after classes
                </p>}
              <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-3">
                {!room.paired && <button type="button" className={button + ' !min-h-10 !px-3 !text-[12px]'} disabled={Boolean(busy)}
                  onClick={() => newPairCode(room)}>
                  <MonitorUp size={16}/> Pair board
                </button>}
                <button type="button" className={outline + ' !min-h-10 !px-3 !text-[12px]'} disabled={Boolean(busy)}
                  aria-label={'Edit room: ' + roomLabel(room.name)}
                  onClick={() => {
                    const opening = editingRoomId !== room.id
                    setEditingRoomId(opening ? room.id : '')
                    setEditingRoomName(opening ? room.name : '')
                    setEditingClassIds(opening ? (room.classes || []).map((klass) => klass.id) : [])
                    setRoomError('')
                  }}>
                  {editingRoomId === room.id ? 'Close editor' : room.paired ? 'Edit room' : 'Edit assignment'}
                </button>
                <details className="group relative shrink-0">
                  <summary className={outline + ' !min-h-10 !px-3 !text-[12px] cursor-pointer list-none'}
                    aria-label={'More actions for ' + roomLabel(room.name)}>More</summary>
                  <div className="absolute right-0 top-full z-30 mt-1.5 flex w-[195px] flex-col gap-1 rounded-xl border border-[#DCE4F1] bg-white p-1.5 shadow-lg">
                    {room.paired && <button type="button"
                      className="focus-ring min-h-9 rounded-lg px-3 text-left text-[12px] font-medium text-ink hover:bg-subtle"
                      disabled={Boolean(busy)} onClick={() => newPairCode(room)}>Replace setup code</button>}
                    {room.paired && <button type="button"
                      className="focus-ring min-h-9 rounded-lg px-3 text-left text-[12px] font-medium text-ink hover:bg-subtle"
                      disabled={Boolean(busy)} onClick={() => revokeBoard(room)}>Unpair board</button>}
                    <button type="button"
                      className="focus-ring min-h-9 rounded-lg px-3 text-left text-[12px] font-medium text-danger-strong hover:bg-danger-soft"
                      disabled={Boolean(busy)} onClick={() => removeRoom(room)}>Remove room</button>
                  </div>
                </details>
              </div>
              {editingRoomId === room.id && <form onSubmit={(event) => saveRoomClasses(event, room)}
                className="mt-4 rounded-xl border border-[#CDDBF1] bg-[#F7FAFF] p-4">
                <h6 className="text-[13px] font-bold text-ink">Edit {roomLabel(room.name)}</h6>
                <div className="mt-3">
                  <Field label="Room number or name"><input className={input} required maxLength={80}
                    value={editingRoomName} placeholder="e.g. 101 or Science Lab"
                    onChange={(event) => setEditingRoomName(event.target.value)}/></Field>
                </div>
                <fieldset className="mt-3">
                  <legend className="mb-2 text-[12px] font-bold text-ink">Classes allowed in this room</legend>
                  <div className="flex flex-wrap gap-2">
                    {classes.map((klass) => <label key={klass.id}
                      className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3 text-[12px]">
                      <input type="checkbox" checked={editingClassIds.includes(klass.id)}
                        onChange={(event) => setEditingClassIds((old) => event.target.checked
                          ? [...old, klass.id] : old.filter((id) => id !== klass.id))}/>
                      {klass.name}
                    </label>)}
                  </div>
                </fieldset>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button type="button" className={outline}
                    onClick={() => { setEditingRoomId(''); setEditingRoomName(''); setEditingClassIds([]) }}>Cancel</button>
                  <button type="submit" className={button}
                    disabled={Boolean(busy) || !editingRoomName.trim() || !editingClassIds.length}>
                    {busy === 'room-edit' ? 'Saving…' : 'Save room changes'}
                  </button>
                </div>
              </form>}
            </article>)}
            {!activeRooms.length && <p className="rounded-lg border border-dashed border-[#C8D7ED] bg-[#F8FAFF] p-4 text-[12px] text-muted lg:col-span-2">
              No rooms yet. Use Add room to get started.
            </p>}
            {activeRooms.length > 0 && !activeRooms.some((room) => (
              room.name.toLowerCase().includes(roomSearch.trim().toLowerCase()) ||
              room.classes?.some((klass) => klass.name.toLowerCase().includes(roomSearch.trim().toLowerCase()))
            )) && <p className="text-[13px] text-muted">No room matches your search.</p>}
          </div>}
          {roomDevices.some((room) => !room.enabled) && <details className="mt-5 rounded-xl border border-line bg-[#F8FAFC] p-3">
            <summary className="cursor-pointer text-[12px] font-bold text-muted">
              Removed rooms ({roomDevices.filter((room) => !room.enabled).length})
            </summary>
            <p className="mt-2 text-[12px] text-muted">History is kept. Restoring requires a new board setup code.</p>
            {roomDevices.filter((room) => !room.enabled).map((room) => <div key={room.id}
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white p-3">
              <p className="text-[13px] font-semibold text-ink">{roomLabel(room.name)}</p>
              <button type="button" className={outline} disabled={Boolean(busy)}
                onClick={() => restoreRoom(room)}>{busy === 'room-restore' ? 'Restoring…' : 'Restore room'}</button>
            </div>)}
          </details>}
        </section>
        <details className="rounded-xl border border-line bg-white px-4 py-3">
          <summary className="cursor-pointer text-[12px] font-semibold text-muted">Legacy class login</summary>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-subtle p-3">
            <p className="max-w-[530px] text-[12px] text-muted">
              Existing class-account boards can continue using their old credentials.
            </p>
            <button type="button" className={outline} onClick={credential}
              disabled={Boolean(busy) || disabled}>
              <LockKeyhole size={15}/>{busy === 'credential' ? 'Generating…' : 'Issue / rotate class password'}
            </button>
          </div>
        </details>
      </section>}

      {setupSection === 'schedule' && <>
      <WeeklyRoutinePanel orgId={orgId} classroom={selected}
        rooms={roomDevices} eligibleTeachers={eligiblePinTeachers}
        onChanged={() => { void refresh(); void refreshDayPlan() }}
        onRoutinesLoaded={(next) => setWeeklyOverview({
          status: next === null ? 'error' : 'ready', routines: next || [],
        })}
        dateAction={dateAction}
        refreshToken={weeklyRefreshToken}
        onOpenRooms={() => selectWorkspaceSection('rooms')}/>
      <section aria-labelledby="shift-section-title"
        className="rounded-xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 id="shift-section-title" className="text-[16px] font-bold text-ink">
              Schedule for a date
            </h3>
            <p className="mt-0.5 text-[12px] text-muted">
              View the classes planned for one day and make changes when needed.
            </p>
          </div>
          <label className="text-[12px] font-medium text-muted">
            Choose date
            <input type="date" aria-label="Shift date" required value={date}
              className={input + ' mt-1 !min-h-10 max-w-[190px] !text-[13px]'}
              onChange={(event) => {
                setDate(event.target.value); setShiftId(''); setEditor('')
                setEditShiftId('')
              }}/>
          </label>
        </div>
        <div className="mt-3 space-y-2" aria-label="Classes scheduled for selected date">
          {weeklyOverview.status === 'loading' &&
            <p role="status" className="rounded-lg bg-subtle px-3 py-2.5 text-[12px] text-muted">
              Loading date schedule…
            </p>}
          {weeklyOverview.status === 'error' &&
            <p role="status" className="rounded-lg bg-attention-soft px-3 py-2.5 text-[12px] text-attention-strong">
              Weekly timetable unavailable. The one-time classes shown may not be the full schedule.
            </p>}
          {scheduleRows.map((row) => <div key={row.id} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-3 py-3 sm:px-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[13px] font-bold text-ink">{row.label}</p>
                  <span className={'rounded-md px-2 py-0.5 text-[10px] font-semibold ' +
                    (row.kind === 'recurring' ? 'bg-[#EDF3FF] text-[#315FAD]' : 'bg-[#F3F4F6] text-[#556173]')}>
                    {row.kind === 'recurring' ? 'Repeats weekly' : 'This date only'}
                  </span>
                  {row.changed && <span className="rounded-md bg-[#EAF7F0] px-2 py-0.5 text-[10px] font-semibold text-[#286B49]">
                    Adjusted today
                  </span>}
                </div>
                <p className="mt-1 text-[12px] text-muted">
                  {row.start}–{row.end}{row.room ? ' · ' + row.room : ''}
                  {row.periodCount ? ' · ' + row.periodCount +
                    (row.periodCount === 1 ? ' lesson' : ' lessons') : ''}
                  {row.skipped && row.skipReason ? ' · ' + row.skipReason : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={'rounded-md px-2 py-1 text-[11px] font-semibold ' +
                  (row.status === 'active' ? 'bg-success-soft text-success-strong'
                    : row.status === 'cancelled' ? 'bg-[#F3F4F6] text-muted'
                      : 'bg-subtle text-muted')}>
                  {row.status === 'planned'
                    ? Date.parse(nepalIso(date, row.end)) <= Date.now() ? 'Time passed' : 'Scheduled'
                    : row.status === 'active' ? 'In progress'
                      : row.status === 'closed' ? 'Finished'
                        : row.status === 'cancelled' ? row.skipped ? 'Skipped' : 'Cancelled'
                          : row.status === 'recovery' ? 'Needs attention'
                            : row.status}
                </span>
                {canRestoreSkippedRow(row) && <button type="button"
                  className={outline + ' !min-h-9 !px-3 !text-[12px]'}
                  disabled={Boolean(busy)}
                  onClick={() => restoreSkippedDate(row)}>
                  Restore class
                </button>}
                {row.kind === 'recurring' && canEditRow(row) && <>
                  {row.dateChangesAvailable && <button type="button"
                    className={outline + ' !min-h-9 !px-3 !text-[12px]'}
                    disabled={Boolean(busy)}
                    onClick={() => requestDateAction(row.ruleId, 'change')}>
                    Change lessons
                  </button>}
                  <button type="button" className={outline + ' !min-h-9 !px-3 !text-[12px]'}
                    disabled={Boolean(busy)}
                    onClick={() => requestDateAction(row.ruleId, 'skip')}>
                    Skip this date
                  </button>
                </>}
                {row.kind === 'one-time' && canEditRow(row) && <>
                  <button type="button" className={outline + ' !min-h-9 !px-3 !text-[12px]'}
                    disabled={Boolean(busy)}
                    onClick={() => {
                      setEditor('')
                      setEditShiftId(row.shift.id)
                      setShiftDraft({
                        label: row.shift.label, date: row.shift.local_date,
                        start: nepalClock24(row.shift.opens_at),
                        end: nepalClock24(row.shift.closes_at),
                        revision: row.shift.revision,
                      })
                    }}>Edit hours</button>
                  <button type="button"
                    className={outline + ' !min-h-9 !px-3 !text-[12px] !text-danger-strong'}
                    disabled={Boolean(busy)}
                    onClick={() => cancelScheduledShift(row.shift)}>Cancel class</button>
                </>}
              </div>
            </div>
            {row.lessonPeriods?.length > 0 && <details
              className="rounded-lg border border-[#E1E8F2] bg-[#FAFBFD] px-3 py-2.5">
              <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-[#315E9B]">
                View lessons ({row.lessonPeriods.length})
              </summary>
              <ol className="mt-2 divide-y divide-line border-t border-line pt-1"
                aria-label={'Lesson plan for ' + row.label}>
                {row.lessonPeriods.map((period, index) => <li
                  key={period.teacherId + '-' + period.start + '-' + index}
                  className="grid gap-1 py-2 text-[12px] sm:grid-cols-[90px_minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-3">
                  <span className="font-semibold tabular-nums text-[#42597C]">
                    {period.start}–{period.end}
                  </span>
                  <span className="font-semibold text-ink">{period.subject}</span>
                  <span className="text-muted">
                    {period.teacher || (period.teacherId ? 'Assigned teacher' : 'Teacher not specified')}
                  </span>
                </li>)}
              </ol>
            </details>}
            {row.kind === 'one-time' && editShiftId === row.shift.id && shiftDraft &&
              <form onSubmit={saveShift} className="rounded-lg border border-[#CDDBEE] bg-[#F8FAFD] p-3">
                <h4 className="text-[13px] font-bold text-ink">Change teaching hours for this date</h4>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Name"><input required maxLength={80} className={input}
                    value={shiftDraft.label} onChange={(event) =>
                      setShiftDraft({ ...shiftDraft, label: event.target.value })}/></Field>
                  <Field label="Date"><input required type="date" className={input}
                    value={shiftDraft.date} onChange={(event) =>
                      setShiftDraft({ ...shiftDraft, date: event.target.value })}/></Field>
                  <Field label="Starts"><input required type="time" className={input}
                    value={shiftDraft.start} onChange={(event) =>
                      setShiftDraft({ ...shiftDraft, start: event.target.value })}/></Field>
                  <Field label="Ends"><input required type="time" className={input}
                    value={shiftDraft.end} onChange={(event) =>
                      setShiftDraft({ ...shiftDraft, end: event.target.value })}/></Field>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button type="button" className={outline + ' !min-h-10'}
                    onClick={() => { setEditShiftId(''); setShiftDraft(null) }}>Back</button>
                  <button type="submit" className={button + ' !min-h-10'}
                    disabled={Boolean(busy)}>{busy === 'shift' ? 'Saving…' : 'Save changes'}</button>
                </div>
              </form>}
          </div>)}
          {weeklyOverview.status === 'ready' && !scheduleRows.length &&
            <p className="rounded-lg border border-dashed border-line bg-subtle px-4 py-3 text-[12px] text-muted">
              No classes planned for this date.
            </p>}
          {scheduleRows.some((row) => row.kind === 'recurring' && !row.dateChangesAvailable
            && canEditRow(row)) && <details className="px-1 text-[11px] text-muted">
            <summary className="cursor-pointer font-medium text-[#3565A4]">
              Why can't I change a recurring lesson for this date?
            </summary>
            <p className="mt-1">One-date lesson changes are not enabled in this local setup.
              You can still skip or restore an upcoming class date.</p>
          </details>}
        </div>
        {editor !== 'shift' && <button type="button"
          className={outline + ' mt-3 !min-h-10 !px-3 !text-[12px]'}
          disabled={Boolean(busy) || !date || date < nepalDate()}
          title={date < nepalDate() ? 'Choose today or a future date to add a class' : undefined}
          onClick={() => {
            setError('')
            setShift({ label: 'Special class', start: '08:00', end: '09:00' })
            setEditShiftId('')
            setEditor('shift')
          }}>
          <Plus size={15}/> Add a one-time class
        </button>}
        {editor === 'shift' && <form onSubmit={addShift}
          className="mt-3 rounded-lg border border-[#CFDCEE] bg-[#F8FAFD] p-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h4 className="text-[14px] font-bold text-ink">Add a class for {date}</h4>
              <p className="mt-0.5 text-[12px] text-muted">
                This class runs once; it won't change the weekly timetable.
              </p>
            </div>
            <button type="button" onClick={() => setEditor('')}
              aria-label="Close shift form" className="focus-ring rounded-lg p-2 text-muted">
              <X size={17}/>
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr]">
            <Field label="Class name"><input required maxLength={80}
              className={input} value={shift.label}
              onChange={(event) => setShift({ ...shift, label: event.target.value })}/></Field>
            <Field label="Starts"><input required type="time" className={input}
              value={shift.start} onChange={(event) =>
                setShift({ ...shift, start: event.target.value })}/></Field>
            <Field label="Ends"><input required type="time" className={input}
              value={shift.end} onChange={(event) =>
                setShift({ ...shift, end: event.target.value })}/></Field>
          </div>
          {error && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-[12px] text-danger-strong">{error}</p>}
          <p className="mt-2 text-[11px] text-muted">One-time classes require manual board opening.</p>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button className={outline + ' !min-h-10'} type="button"
              onClick={() => setEditor('')}>Back</button>
            <button className={button + ' !min-h-10'} type="submit" disabled={Boolean(busy)}>
              {busy === 'shift' ? 'Saving…' : 'Add class for this date'}
            </button>
          </div>
        </form>}
      </section></>}

      {setupSection === 'teachers' && <section id="teacher-pins-section" className="scroll-mt-6 rounded-panel border border-line bg-surface px-4 py-4 sm:px-5" aria-label="Teacher PIN setup">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><KeyRound size={19}/></span>
            <div>
              <h3 className="text-[16px] font-bold text-ink">Teachers · {selected.name}</h3>
              <p className="mt-1 text-[13px] text-muted">
                {teacherPinReadiness.key !== requestedKey || teacherPinReadiness.loading
                  ? 'Checking teacher readiness…'
                  : teacherPinReadiness.error ? 'Status unavailable'
                  : eligiblePinTeachers.length + ' of ' + teachers.length + ' can teach'}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => void refreshTeacherPins()} disabled={teacherPinReadiness.loading}
            className={outline}><RefreshCw size={15}/> Refresh</button>
        </div>
        {teacherPinReadiness.key === requestedKey && !teacherPinReadiness.loading && <>
          {teacherPinReadiness.error
            ? <p role="alert" className="mt-3 text-[13px] text-danger-strong">{teacherPinReadiness.error}</p>
            : <details className="mt-4 rounded-xl border border-line p-3">
              <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-brand">
                Daily PINs · {teacherPinReadiness.rows.filter((entry) => entry.issued).length} of {eligiblePinTeachers.length} generated
              </summary>
              <div className="mt-3 divide-y divide-line border-t border-line">
              {eligiblePinTeachers.map((teacher) => {
                const status = teacherPinReadiness.rows.find((row) => row.teacher_id === teacher.id)
                return <div key={teacher.id} className="flex items-center justify-between gap-3 py-3 text-[14px]">
                  <span className="font-medium text-ink">{teacher.name}</span>
                  <span className={'text-[12px] font-semibold ' + (status?.issued ? 'text-success-strong' : 'text-muted')}>
                    {status?.issued ? 'PIN generated' : 'Not generated'}
                  </span>
                </div>
              })}
              </div>
            </details>}
          {!teacherPinReadiness.error && otherAssignedCount > 0 &&
            <div role="status" className="mt-3 rounded-xl border border-line bg-subtle p-4">
              <p className="text-[13px] font-semibold text-ink">
                {otherAssignedCount} teacher{otherAssignedCount === 1 ? ' needs' : 's need'} attention
              </p>
              <p className="mt-1 text-[12px] text-muted">These accounts cannot access classroom boards yet.</p>
              <ul className="mt-3 space-y-2">
                {(teacherPinReadiness.ineligible || []).map((teacher) =>
                  <li key={teacher.teacher_id} className="flex flex-wrap items-baseline justify-between gap-2 text-[12px]">
                    <span className="font-semibold text-ink">{teacher.name}</span>
                    <span className="text-muted">{teacher.reason}</span>
                  </li>)}
              </ul>
              {(teacherPinReadiness.ineligible || []).some((teacher) =>
                teacher.reason === 'Account is inactive.') &&
                <p className="mt-3 text-[12px] text-muted">
                  Inactive accounts require an account administrator to reactivate them.
                </p>}
              <button type="button" className={outline + ' mt-3'} onClick={onOpenPeople}>
                View people
              </button>
            </div>}
        </>}
        <p className="mt-3 text-[12px] text-muted">Teachers manage their PIN from their own account.</p>
      </section>}

      </>}
    </>}
    <SecretDialog secret={secret} onClose={() => setSecret(null)}/>
  </section>
}
