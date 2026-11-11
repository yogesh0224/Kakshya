import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, CalendarDays, Check, Copy, KeyRound, LockKeyhole,
  MonitorUp, Plus, RefreshCw, X, Loader2, AlertCircle, UsersRound,
} from 'lucide-react'
import {
  createClassShift, updateClassShift, cancelClassShift, issueClassCredential, loadClassShifts,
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
        {pairing ? 'Expires in 10 minutes. The board remains connected after pairing.' : sharedPin ? 'Shown once. Rotate it if someone else has seen it.' : 'Shown once. Store it securely.'}
      </p>
      <div className="mt-6 flex gap-2">
        <button type="button" className={outline + ' flex-1'} onClick={copy}>{copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? 'Copied' : pairing ? 'Copy setup code' : sharedPin ? 'Copy PIN' : 'Copy password'}</button>
        <button type="button" className={button + ' flex-1'} onClick={onClose}>Done</button>
      </div>
    </section>
  </div>
}

export default function InstitutionClassroomAccess({ orgId, classes = [], initialClassId = '', onOpenClasses }) {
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
  const [dayPlan, setDayPlan] = useState({ ready: [], skipped: [], loading: true, error: '' })
  const [dayLaunchReceipt, setDayLaunchReceipt] = useState(null)
  const [setupFocus, setSetupFocus] = useState('')
  const [editor, setEditor] = useState('')
  const [date, setDate] = useState(nepalDate)
  const [shift, setShift] = useState({ label: 'Teaching day', start: '08:00', end: '17:00' })
  const [editShiftId, setEditShiftId] = useState('')
  const [shiftDraft, setShiftDraft] = useState(null)
  const dayShifts = shifts.filter((item) => item.local_date === date)
  const runnableDayShifts = dayShifts.filter((item) => item.status !== 'cancelled')
  const classRooms = roomDevices.filter((room) =>
    room.enabled && room.classes?.some((klass) => klass.id === selected?.id))
  const pairedClassRooms = classRooms.filter((room) => room.paired)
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
    const pending = dayPlan.ready.filter((item) => !item.already_launched)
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
    if (section === 'today') {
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
    const made = await act('shift', () => createClassShift(orgId, selected.id, {
      label: shift.label, local_date: date,
      opens_at: nepalIso(date, shift.start), closes_at: nepalIso(date, shift.end),
      timezone_name: 'Asia/Kathmandu',
    }), 'Shift scheduled. Choose its paired room and press Launch class when the opening window begins.', (value) => value?.id)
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

  return <section className="mt-5 max-w-[1040px] space-y-4 font-sans" aria-label="Classroom setup">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[12px] font-semibold text-muted">Class for schedule and room details</p>
        {classes.length > 1
          ? <select aria-label="Select classroom" className={input + ' mt-1 max-w-[320px] text-[16px] font-bold'} value={selected?.id || ''} onChange={(event) => {
            setClassId(event.target.value); setLoadedKey(''); setAvailability('loading')
            setNotice(''); setSecret(null); setEditor('')
          }}>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
          : <h2 className="mt-1 text-[26px] font-bold tracking-tight text-ink">{selected?.name || 'Classroom setup'}</h2>}
        {selected && <p className="mt-2 text-[13px] text-muted">{teachers.length} assigned teacher{teachers.length === 1 ? '' : 's'}</p>}
      </div>
      <button type="button" onClick={onOpenClasses} className={outline}><UsersRound size={16}/> Manage teachers <ArrowRight size={15}/></button>
    </div>

    <nav aria-label="Classroom workspace navigation"
      className="flex gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1.5">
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
          className={'focus-ring flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 text-[13px] font-semibold transition-colors ' +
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
        {(roomsLoading || !teacherReadinessKnown || !pairedClassRooms.length ||
          !eligiblePinTeachers.length || !runnableDayShifts.length) && <section
          aria-label="Classroom setup checklist"
          className="mb-5 rounded-xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 className="text-[15px] font-bold text-ink">Prepare {selected.name} for teaching</h4>
              <p className="mt-1 text-[12px] text-muted">Complete these steps once. Teachers generate their own daily PINs.</p>
            </div>
            <p className="text-[12px] font-semibold text-muted">
              {[
                teacherReadinessKnown && eligiblePinTeachers.length > 0,
                classRooms.length > 0,
                pairedClassRooms.length > 0,
                runnableDayShifts.length > 0,
              ].filter(Boolean).length} of 4 ready
            </p>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {[
              {
                name: 'Assign eligible teachers', ready: teacherReadinessKnown && eligiblePinTeachers.length > 0,
                checking: !teacherReadinessKnown, action: onOpenClasses, actionText: 'Manage teachers',
              },
              {
                name: 'Assign a physical room', ready: classRooms.length > 0,
                checking: roomsLoading || Boolean(roomError),
                action: () => openSetup('board-section-title'), actionText: 'Choose room',
              },
              {
                name: 'Pair its smartboard', ready: pairedClassRooms.length > 0,
                checking: roomsLoading || Boolean(roomError),
                action: () => openSetup('board-section-title'), actionText: 'Set up board',
              },
              {
                name: 'Set teaching hours', ready: runnableDayShifts.length > 0,
                checking: false,
                action: () => openSetup('shift-section-title', { newShift: true }),
                actionText: 'Set hours',
              },
            ].map((step) => <div key={step.name}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-subtle p-3">
              <span className="text-[12px] font-semibold text-ink">
                <Check size={15} className={step.ready ? 'mr-1 inline text-success-strong' : 'mr-1 inline text-muted'}/>
                {step.name}
              </span>
              {step.ready ? <span className="text-[11px] font-semibold text-success-strong">Ready</span>
                : step.checking ? <span className="text-[11px] text-muted">Checking…</span>
                : <button type="button" onClick={step.action}
                    className="focus-ring text-[12px] font-semibold text-brand underline">
                    {step.actionText}
                  </button>}
            </div>)}
          </div>
        </section>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[19px] font-bold text-ink">Run today’s classes</h3>
            <p className="mt-1 text-[13px] text-muted">Choose the class and date, check the room, and launch. Teachers handle their own PINs.</p>
          </div>
          <label className="text-[12px] font-semibold text-muted">Teaching date
            <input type="date" aria-label="Daily classroom date" className={input + ' mt-1'}
              value={date} onChange={(event) => {
                setDate(event.target.value); setShiftId(''); setEditor(''); setEditShiftId('')
              }}/>
          </label>
        </div>
        {date === nepalDate() && <section className="mt-5 rounded-xl border border-brand/25 bg-brand-soft/30 p-4" aria-label="Launch all institution classes today">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h4 className="text-[16px] font-bold text-ink">Launch all today's classes</h4>
              <p className="mt-1 text-[12px] text-muted">
                Prepares every eligible scheduled class across this institution once.
                The first teacher scans the QR on each room board. After that, scheduled teachers use their daily PIN.
              </p>
              {dayPlan.loading ? <p role="status" className="mt-2 text-[12px] text-muted">Checking all classrooms…</p>
                : dayPlan.error ? <p role="alert" className="mt-2 text-[12px] text-danger-strong">{dayPlan.error}</p>
                : <p className="mt-2 text-[13px] font-semibold text-ink">
                  {dayPlan.ready.filter((item) => !item.already_launched).length} ready to launch
                  {' · '}{dayPlan.ready.filter((item) => item.already_launched).length} already prepared
                  {' · '}{dayPlan.skipped.length} need attention
                </p>}
            </div>
            <button type="button" className={button}
              disabled={Boolean(busy) || dayPlan.loading || Boolean(dayPlan.error) ||
                !dayPlan.ready.some((item) => !item.already_launched)}
              onClick={launchAllToday}>
              <MonitorUp size={17}/>{busy === 'day-launch' ? 'Preparing…' : 'Launch all today'}
            </button>
          </div>
          {dayPlan.skipped.length > 0 && <details className="mt-3 rounded-lg border border-line bg-white p-3">
            <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-brand">
              Review {dayPlan.skipped.length} shift{dayPlan.skipped.length === 1 ? '' : 's'} needing setup
            </summary>
            <div className="mt-3 space-y-2">
              {dayPlan.skipped.map((item) => <p key={item.shift_id} className="text-[12px] text-muted">
                <strong className="text-ink">{item.class_name} · {item.label}:</strong> {item.reason}
              </p>)}
            </div>
          </details>}
          {dayLaunchReceipt && <p role="status" className="mt-3 text-[12px] text-muted">
            Last launch: {(dayLaunchReceipt.launched || []).length} prepared,
            {' '}{(dayLaunchReceipt.already_launched || []).length} previously prepared,
            {' '}{(dayLaunchReceipt.skipped || []).length} skipped.
          </p>}
          <button type="button" className="focus-ring mt-3 text-[12px] font-semibold text-brand underline"
            disabled={Boolean(busy)} onClick={() => void refreshDayPlan()}>Refresh day's launch plan</button>
        </section>}
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl bg-subtle p-3">
            <p className="text-[11px] font-semibold text-muted">Teachers assigned</p>
            <p className="mt-1 text-[18px] font-bold text-ink">
              {!teacherReadinessKnown
                ? teacherPinReadiness.error ? 'Status unavailable' : 'Checking access'
                : eligiblePinTeachers.length + ' of ' + teachers.length + ' eligible'}
            </p>
            <p className="mt-1 text-[12px] text-muted">Teachers use their own daily PINs.</p>
            <button type="button" onClick={onOpenClasses} className="mt-2 text-[12px] font-semibold text-brand underline">Manage teachers</button>
          </div>
          <div className="rounded-xl bg-subtle p-3">
            <p className="text-[11px] font-semibold text-muted">Room setup</p>
            <p className="mt-1 text-[18px] font-bold text-ink">
              {pairedClassRooms.length ? pairedClassRooms.length + ' paired' : 'Needs pairing'}
            </p>
            <p className="mt-1 text-[12px] text-muted">Paired does not confirm a board is online.</p>
            <button type="button" onClick={() => openSetup('board-section-title')}
              className="mt-2 text-[12px] font-semibold text-brand underline">Manage room boards</button>
          </div>
          <div className="rounded-xl bg-subtle p-3">
            <p className="text-[11px] font-semibold text-muted">Teaching hours</p>
            <p className="mt-1 text-[18px] font-bold text-ink">{runnableDayShifts.length} scheduled</p>
            <p className="mt-1 text-[12px] text-muted">For the selected classroom and date.</p>
            <button type="button" onClick={() => openSetup('shift-section-title')}
              className="mt-2 text-[12px] font-semibold text-brand underline">Edit teaching hours</button>
          </div>
        </div>
        <div className="mt-4 space-y-3" aria-label="Today's class launch actions">
          {teacherReadinessKnown && !eligiblePinTeachers.length && <p role="status" className="rounded-xl bg-attention-soft p-3 text-[13px] text-attention-strong">
            No eligible teacher is assigned to this class. Manage teachers before opening it.
          </p>}
          {!pairedClassRooms.length && <p role="status" className="rounded-xl bg-attention-soft p-3 text-[13px] text-attention-strong">
            No smartboard has been paired for this class yet. Open Rooms & boards to finish one-time setup.
          </p>}
          {!runnableDayShifts.length && <div className="rounded-xl border border-dashed border-line p-4">
            <p className="text-[14px] font-semibold text-ink">No teaching hours for this date</p>
            <p className="mt-1 text-[12px] text-muted">Schedule today's first class, then launch it here.</p>
            <button type="button" onClick={() => openSetup('shift-section-title', { newShift: true })}
              className={button + ' mt-3'}>Set teaching hours</button>
          </div>}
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
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-[12px] text-muted">Once launched, the board shows a QR or manual code. Any assigned teacher may approve it.</p>
          <button type="button" className={outline}
            onClick={() => selectWorkspaceSection('rooms')}>
            Setup & manage
          </button>
        </div>
      </section>}
      {error && <p role="alert" className="flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft p-3 text-[13px] text-danger-strong"><AlertCircle size={17}/>{error}</p>}
      {coordinatorMode === 'manage' && <>
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line bg-white p-4">
        <div>
          <h3 className="text-[17px] font-bold text-ink">
            {setupSection === 'rooms' ? 'Rooms & smartboards'
              : setupSection === 'schedule' ? 'Class schedule' : 'Teacher access'}
          </h3>
          <p className="mt-1 text-[13px] text-muted">
            {setupSection === 'rooms'
              ? 'Create rooms, assign classes, and pair each physical board once.'
              : setupSection === 'schedule'
                ? 'Edit teaching hours without changing an active lesson.'
                : 'See who can teach and what needs attention. Teachers control their own PINs.'}
          </p>
        </div>
        <button type="button" className={outline} onClick={() => selectWorkspaceSection('today')}>
          Back to today <ArrowRight size={15}/>
        </button>
      </div>
      <nav aria-label="Classroom setup sections" className="flex flex-wrap gap-2 rounded-xl border border-line bg-white p-2">
        {[
          { key: 'rooms', label: '1 · Rooms', target: 'board-section-title' },
          { key: 'schedule', label: '2 · Schedule', target: 'shift-section-title' },
          { key: 'teachers', label: '3 · Teacher access', target: 'teacher-pins-section' },
        ].map((item) => <button key={item.key} type="button"
          onClick={() => openSetup(item.target)}
          aria-current={setupSection === item.key ? 'page' : undefined}
          className={setupSection === item.key ? button : outline}>
          {item.label}
        </button>)}
      </nav>

      {setupSection === 'rooms' && <section aria-labelledby="board-section-title" className="rounded-panel border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand"><MonitorUp size={19}/></span>
            <div>
              <h3 id="board-section-title" className="text-[16px] font-bold text-ink">Room boards</h3>
              <p className="text-[12px] text-muted">Set up once on the room device or in a separate browser profile.</p>
            </div>
          </div>
          <Link to="/classroom" target="_blank" rel="noopener noreferrer" className={outline} title="Use a separate browser profile or the classroom device">Board screen <ArrowRight size={15}/></Link>
        </div>
        {roomsLoading && <p role="status" className="mt-4 text-[12px] text-muted">Loading rooms…</p>}
        {roomError && <p role="alert" className="mt-4 rounded-lg bg-danger-soft p-3 text-[12px] text-danger-strong">{roomError}</p>}
        {!roomsLoading && <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[12px] font-medium text-muted">
              {roomDevices.filter((room) => room.enabled).length} active room{roomDevices.filter((room) => room.enabled).length === 1 ? '' : 's'}
            </p>
            {roomDevices.filter((room) => room.enabled).length > 3 &&
              <label className="min-w-[180px] flex-1 sm:max-w-[280px]">
                <span className="sr-only">Find a room</span>
                <input className={input} type="search" placeholder="Find room or class"
                  value={roomSearch} onChange={(event) => setRoomSearch(event.target.value)}/>
              </label>}
          </div>
          {roomDevices.filter((room) => room.enabled && (
            room.name.toLowerCase().includes(roomSearch.trim().toLowerCase()) ||
            room.classes?.some((klass) => klass.name.toLowerCase().includes(roomSearch.trim().toLowerCase()))
          )).map((room) => <article key={room.id} className="rounded-xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h4 className="text-[15px] font-bold text-ink">{roomLabel(room.name)}</h4>
                <p className="mt-1 text-[12px] text-muted">
                  {room.classes?.length ? room.classes.map((klass) => klass.name).join(' · ') : 'No assigned classes'}
                </p>
                <p className={'mt-1 text-[11px] font-semibold ' + (room.paired ? 'text-success-strong' : 'text-muted')}>
                  {room.paired ? 'Board paired · online status unknown' : 'Board needs pairing'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={outline} disabled={Boolean(busy)}
                  aria-label={'Manage room: ' + roomLabel(room.name)}
                  onClick={() => {
                    const opening = editingRoomId !== room.id
                    setEditingRoomId(opening ? room.id : '')
                    setEditingRoomName(opening ? room.name : '')
                    setEditingClassIds(opening ? room.classes.map((klass) => klass.id) : [])
                    setRoomError('')
                  }}>
                  {editingRoomId === room.id ? 'Close editor' : 'Edit room'}
                </button>
                {!room.paired && <button type="button" className={button} disabled={Boolean(busy)}
                  onClick={() => newPairCode(room)}><MonitorUp size={16}/> Get setup code</button>}
                <details className="relative group">
                  <summary className={outline + ' cursor-pointer list-none'}>More actions</summary>
                  <div className="mt-2 flex flex-wrap gap-2 rounded-xl border border-line bg-subtle p-2">
                    {room.paired && <button type="button" className={outline} disabled={Boolean(busy)}
                      onClick={() => newPairCode(room)}>Replace setup code</button>}
                    {room.paired && <button type="button" className={outline} disabled={Boolean(busy)}
                      onClick={() => revokeBoard(room)}>Unpair board</button>}
                    <button type="button" className={outline + ' text-danger-strong'} disabled={Boolean(busy)}
                      onClick={() => removeRoom(room)}>Remove room</button>
                  </div>
                </details>
              </div>
            </div>
            {editingRoomId === room.id && <form className="mt-4 rounded-xl border border-line bg-subtle p-4" onSubmit={(event) => saveRoomClasses(event, room)}>
              <h5 className="text-[14px] font-bold text-ink">Edit {roomLabel(room.name)}</h5>
              <p className="mt-1 text-[12px] text-muted">Change the room number/name and which classes can use its board. Renaming does not disconnect the board.</p>
              <div className="mt-3 max-w-[360px]">
                <Field label="Room number or name">
                  <input className={input} required maxLength={80} value={editingRoomName}
                    placeholder="e.g. 101 or Science Lab" onChange={(event) => setEditingRoomName(event.target.value)}/>
                </Field>
              </div>
              <fieldset className="mt-4">
                <legend className="mb-2 text-[12px] font-semibold text-ink">Classes allowed in this room</legend>
                <div className="flex flex-wrap gap-2">
                  {classes.map((klass) => <label key={klass.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-[12px]">
                    <input type="checkbox" checked={editingClassIds.includes(klass.id)}
                      onChange={(event) => setEditingClassIds((old) => event.target.checked
                        ? [...old, klass.id] : old.filter((id) => id !== klass.id))}/>
                    {klass.name}
                  </label>)}
                </div>
              </fieldset>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <button type="button" className={outline}
                  onClick={() => { setEditingRoomId(''); setEditingRoomName(''); setEditingClassIds([]) }}>Cancel</button>
                <button type="submit" className={button} disabled={Boolean(busy) || !editingRoomName.trim() || !editingClassIds.length}>
                  {busy === 'room-edit' ? 'Saving…' : 'Save room changes'}
                </button>
              </div>
            </form>}
          </article>)}
          {!roomDevices.some((room) => room.enabled) &&
            <p className="rounded-xl border border-dashed border-line p-5 text-[13px] text-muted">
              No rooms added yet. Create a room and assign its classes, then connect the board with its setup code.
            </p>}
          {roomDevices.some((room) => room.enabled) &&
            !roomDevices.some((room) => room.enabled && (
              room.name.toLowerCase().includes(roomSearch.trim().toLowerCase()) ||
              room.classes?.some((klass) => klass.name.toLowerCase().includes(roomSearch.trim().toLowerCase()))
            )) && <p className="text-[13px] text-muted">No room matches your search.</p>}
          {roomDevices.some((room) => !room.enabled) && <details className="rounded-xl border border-line bg-subtle px-4 py-3">
            <summary className="focus-ring cursor-pointer text-[13px] font-semibold text-ink">
              Removed rooms ({roomDevices.filter((room) => !room.enabled).length})
            </summary>
            <p className="mt-2 text-[12px] text-muted">History is kept. Restoring requires a new board setup code.</p>
            {roomDevices.filter((room) => !room.enabled).map((room) =>
              <div key={room.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white p-3">
                <span className="text-[13px] font-medium text-ink">{roomLabel(room.name)}</span>
                <button className={outline} type="button" disabled={Boolean(busy)}
                  onClick={() => restoreRoom(room)}>{busy === 'room-restore' ? 'Restoring…' : 'Restore room'}</button>
              </div>)}
          </details>}
        </div>}
        {!roomFormOpen
          ? <button type="button" className={button + ' mt-4'} disabled={Boolean(busy)} onClick={() => {
            setRoomClassIds(selected ? [selected.id] : [])
            setRoomFormOpen(true)
            setRoomError('')
          }}><Plus size={16}/> Add room</button>
          : <form onSubmit={addRoom} className="mt-4 rounded-xl border border-line bg-subtle p-4">
            <div className="flex items-center justify-between">
              <h4 className="text-[14px] font-bold text-ink">Add a room</h4>
              <button type="button" onClick={() => setRoomFormOpen(false)} aria-label="Close room form" className="focus-ring rounded-lg p-2 text-muted"><X size={17}/></button>
            </div>
            <div className="mt-3 max-w-[350px]">
              <Field label="Room number or name"><input className={input} required maxLength={80} placeholder="e.g. 101 or Science Lab" value={roomName} onChange={(e) => setRoomName(e.target.value)}/></Field>
            </div>
            <fieldset className="mt-4">
              <legend className="mb-2 text-[12px] font-semibold text-ink">Classes using this room</legend>
              <div className="flex flex-wrap gap-2">
                {classes.map((klass) => <label key={klass.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-[13px] text-ink">
                  <input type="checkbox" checked={roomClassIds.includes(klass.id)} onChange={(event) => {
                    setRoomClassIds((previous) => event.target.checked
                      ? [...previous, klass.id] : previous.filter((id) => id !== klass.id))
                  }}/>{klass.name}
                </label>)}
              </div>
            </fieldset>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" className={outline} onClick={() => setRoomFormOpen(false)}>Cancel</button>
              <button type="submit" className={button} disabled={Boolean(busy) || !roomName.trim() || !roomClassIds.length}>Create room & get setup code</button>
            </div>
          </form>}
        <details className="mt-4 border-t border-line pt-3">
          <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-muted">Legacy class login</summary>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-subtle p-3">
            <p className="max-w-[530px] text-[12px] text-muted">Existing class-account boards can continue to sign in using their old credentials.</p>
            <button type="button" className={outline} onClick={credential} disabled={Boolean(busy) || disabled}>
              <LockKeyhole size={15}/>{busy === 'credential' ? 'Generating…' : 'Issue / rotate class password'}
            </button>
          </div>
        </details>
      </section>}

      {setupSection === 'schedule' && <section aria-labelledby="shift-section-title" className="rounded-panel border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><CalendarDays size={19}/></span>
            <div>
              <h3 id="shift-section-title" className="text-[16px] font-bold text-ink">Teaching hours</h3>
              <p className="text-[12px] text-muted">One teaching day or separate shifts.</p>
            </div>
          </div>
          <label className="text-[12px] font-semibold text-muted">Date
            <input type="date" aria-label="Shift date" value={date} className={input + ' mt-1 max-w-[200px]'} onChange={(event) => {
              setDate(event.target.value); setShiftId(''); setEditor(''); setEditShiftId('')
            }}/>
          </label>
        </div>
        <div className="mt-4 space-y-2">
          {dayShifts.map((item) => <div key={item.id} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3">
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-ink">{item.label}</p>
                <p className="mt-0.5 text-[12px] text-muted">{nepalTime(item.opens_at)} – {nepalTime(item.closes_at)}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={'rounded-lg px-3 py-1.5 text-[12px] font-semibold ' + (item.status === 'active' ? 'bg-success-soft text-success-strong' : 'bg-subtle text-muted')}>
                  {item.status === 'planned' ? 'Scheduled' : item.status === 'active' ? 'Open' : item.status}
                </span>
                {item.status === 'planned' && Date.parse(item.opens_at) > Date.now() && <button
                  type="button" className={outline} disabled={Boolean(busy)}
                  onClick={() => {
                    setEditor('')
                    setEditShiftId(item.id)
                    setShiftDraft({
                      label: item.label, date: item.local_date,
                      start: nepalClock24(item.opens_at), end: nepalClock24(item.closes_at),
                      revision: item.revision,
                    })
                  }}>Edit</button>}
                {item.status === 'planned' && Date.parse(item.opens_at) > Date.now() &&
                  <button type="button" className={outline + ' text-danger-strong'}
                    disabled={Boolean(busy)} onClick={() => cancelScheduledShift(item)}>
                    Cancel shift
                  </button>}
              </div>
            </div>
            {item.status === 'planned' && <div className="rounded-xl border border-line bg-subtle p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold text-ink">Start this class on a room board</p>
                  <p className="mt-1 text-[12px] text-muted">One coordinator action. The room automatically shows the QR/code for an assigned teacher to approve.</p>
                </div>
                {pairedClassRooms.length > 0 && <div className="flex flex-wrap items-center gap-2">
                  {pairedClassRooms.length > 1 && <select aria-label={'Launch room for ' + item.label}
                    className={input} value={launchRooms[item.id] || pairedClassRooms[0].id}
                    onChange={(event) => setLaunchRooms((previous) => ({ ...previous, [item.id]: event.target.value }))}>
                    {pairedClassRooms.map((room) => <option key={room.id} value={room.id}>{roomLabel(room.name)}</option>)}
                  </select>}
                  <button type="button" className={button} disabled={Boolean(busy)}
                    onClick={() => launchClass(item)}>
                    <MonitorUp size={16}/>{busy === 'shift-launch' ? 'Launching…' :
                      'Launch class on ' + roomLabel(
                        pairedClassRooms.find((room) => room.id === (launchRooms[item.id] || pairedClassRooms[0].id))?.name,
                      )}
                  </button>
                </div>}
              </div>
              {!classRooms.length
                ? <p role="status" className="mt-3 text-[12px] font-medium text-attention-strong">
                    No room is assigned to this class. Under Room boards, edit a room and add this class before launching.
                  </p>
                : !pairedClassRooms.length
                  ? <p role="status" className="mt-3 text-[12px] font-medium text-attention-strong">
                      This class has an assigned room, but its smartboard has not been paired. Pair it under Rooms & boards first.
                    </p>
                  : <p className="mt-2 text-[12px] text-muted">
                      Launch is available shortly before the shift starts and remains available during the shift. PIN entry opens only after QR approval.
                    </p>}
            </div>}
            {editShiftId === item.id && shiftDraft && <form onSubmit={saveShift} className="rounded-xl border border-line bg-subtle p-4">
              <h4 className="text-[14px] font-semibold text-ink">Edit planned teaching hours</h4>
              <p className="mt-1 text-[12px] text-muted">Started shifts cannot be edited. Scheduled teaching periods must still fit inside the updated window.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Name"><input required maxLength={80} className={input} value={shiftDraft.label} onChange={(e) => setShiftDraft({ ...shiftDraft, label: e.target.value })}/></Field>
                <Field label="Date"><input required type="date" className={input} value={shiftDraft.date} onChange={(e) => setShiftDraft({ ...shiftDraft, date: e.target.value })}/></Field>
                <Field label="Start"><input required type="time" className={input} value={shiftDraft.start} onChange={(e) => setShiftDraft({ ...shiftDraft, start: e.target.value })}/></Field>
                <Field label="End"><input required type="time" className={input} value={shiftDraft.end} onChange={(e) => setShiftDraft({ ...shiftDraft, end: e.target.value })}/></Field>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" className={outline} onClick={() => { setEditShiftId(''); setShiftDraft(null) }}>Cancel</button>
                <button type="submit" className={button} disabled={Boolean(busy)}>{busy === 'shift' ? 'Saving…' : 'Save changes'}</button>
              </div>
            </form>}
          </div>)}
          {!dayShifts.length && <p className="rounded-xl bg-subtle p-4 text-[13px] text-muted">No teaching hours set for this date.</p>}
        </div>
        {editor !== 'shift' && <button type="button" className={button + ' mt-4'} disabled={Boolean(busy)} onClick={() => {
          if (!dayShifts.length) setShift({ label: 'Teaching day', start: '08:00', end: '17:00' })
          setEditor('shift')
        }}>
          <Plus size={16}/>{dayShifts.length ? 'Add another shift' : 'Set teaching hours'}
        </button>}
        {editor === 'shift' && <form onSubmit={addShift} className="mt-4 rounded-xl border border-line bg-subtle p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-[14px] font-bold text-ink">{dayShifts.length ? 'Add teaching shift' : 'Teaching day'}</h4>
            <button type="button" onClick={() => setEditor('')} aria-label="Close shift form" className="focus-ring rounded-lg p-2 text-muted"><X size={17}/></button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {[{ label: 'Morning', name: 'Morning shift', start: '06:30', end: '11:10' }, { label: 'Afternoon', name: 'Day shift', start: '11:45', end: '17:15' }].map((preset) =>
              <button key={preset.label} type="button" className={outline + ' !min-h-9'} onClick={() => setShift({ label: preset.name, start: preset.start, end: preset.end })}>{preset.label}</button>)}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr]">
            <Field label="Name"><input required maxLength={80} className={input} value={shift.label} onChange={(e) => setShift({ ...shift, label: e.target.value })}/></Field>
            <Field label="Start"><input required type="time" className={input} value={shift.start} onChange={(e) => setShift({ ...shift, start: e.target.value })}/></Field>
            <Field label="End"><input required type="time" className={input} value={shift.end} onChange={(e) => setShift({ ...shift, end: e.target.value })}/></Field>
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button className={outline} type="button" onClick={() => setEditor('')}>Cancel</button>
            <button className={button} type="submit" disabled={Boolean(busy)}>{busy === 'shift' ? 'Saving…' : 'Create shift'}</button>
          </div>
        </form>}
      </section>}

      {setupSection === 'teachers' && <section id="teacher-pins-section" className="scroll-mt-6 rounded-panel border border-line bg-surface px-4 py-4 sm:px-5" aria-label="Teacher PIN setup">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><KeyRound size={19}/></span>
            <div>
              <h3 className="text-[16px] font-bold text-ink">Today's teacher PINs</h3>
              <p className="mt-1 text-[13px] text-muted">
                {teacherPinReadiness.key !== requestedKey || teacherPinReadiness.loading
                  ? 'Checking teacher readiness…'
                  : teacherPinReadiness.error ? 'Status unavailable'
                  : teacherPinReadiness.rows.filter((entry) => entry.issued).length +
                    ' of ' + teacherPinReadiness.rows.length + ' eligible teachers ready'}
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
                View PIN readiness for {eligiblePinTeachers.length} eligible teacher{eligiblePinTeachers.length === 1 ? '' : 's'}
              </summary>
              <div className="mt-3 divide-y divide-line border-t border-line">
              {eligiblePinTeachers.map((teacher) => {
                const status = teacherPinReadiness.rows.find((row) => row.teacher_id === teacher.id)
                return <div key={teacher.id} className="flex items-center justify-between gap-3 py-3 text-[14px]">
                  <span className="font-medium text-ink">{teacher.name}</span>
                  <span className={'text-[12px] font-semibold ' + (status?.issued ? 'text-success-strong' : 'text-muted')}>
                    {status?.issued ? 'Ready' : 'PIN needed'}
                  </span>
                </div>
              })}
              </div>
            </details>}
          {!teacherPinReadiness.error && otherAssignedCount > 0 &&
            <div role="status" className="mt-3 rounded-xl border border-line bg-subtle p-4">
              <p className="text-[13px] font-semibold text-ink">
                {otherAssignedCount} assigned teacher{otherAssignedCount === 1 ? ' is' : 's are'} not eligible to use the smartboard
              </p>
              <p className="mt-1 text-[12px] text-muted">Class assignment alone does not grant teaching access. Fix the account or institution role before they can appear on Room boards.</p>
              <ul className="mt-3 space-y-2">
                {(teacherPinReadiness.ineligible || []).map((teacher) =>
                  <li key={teacher.teacher_id} className="flex flex-wrap items-baseline justify-between gap-2 text-[12px]">
                    <span className="font-semibold text-ink">{teacher.name}</span>
                    <span className="text-muted">{teacher.reason}</span>
                  </li>)}
              </ul>
              <button type="button" className={outline + ' mt-3'} onClick={onOpenClasses}>
                Review teacher assignments and access
              </button>
            </div>}
        </>}
        <p className="mt-3 text-[12px] text-muted">Teachers generate their own PIN from their institution Home page.</p>
      </section>}

      </>}
    </>}
    <SecretDialog secret={secret} onClose={() => setSecret(null)}/>
  </section>
}
