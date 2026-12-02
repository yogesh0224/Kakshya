import { useCallback, useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowRight, Loader2, LockKeyhole, LogOut, Monitor, RefreshCw, WifiOff, X,
} from 'lucide-react'
import BrandMark from '../components/BrandMark'
import ClassBoardDayView from '../components/ClassBoardDayView'
import BoardConnection from '../components/BoardConnection'
import { selectBoardView, boardTeacherEntryAllowed, verifiedBoardStartReceipt, verifiedBoardLobby, verifiedOpeningChallenge } from '../lib/classroomBoardFlow'
import { createClassLobbyRefreshFence } from '../lib/classroomRefreshFence'
import { roomSetupCodeError } from '../lib/classroomPairingCode'
import { readBoardEnrollmentMarker, clearBoardEnrollmentMarker, recoveryMayReset } from '../lib/boardEnrollmentRecovery'
import { classroomApprovalQrPolicy, classroomOpeningQrUrl } from '../lib/classroomApprovalQr'
import { validBoardFinishReceipt } from '../lib/boardCheckpointScheduling'
import { readBoardFinishMarker, clearBoardFinishMarker, verifiedFinishAttemptReceipt } from '../lib/boardFinishRecovery'
import {
  loadBoardLobby, loginClassBoard, logoutClassBoard,
  loadRoomBoardLobby, sendRoomBoardHeartbeat, renewRoomBoardSession, pairRoomBoard, unpairRoomBoard, requestRoomShiftChallenge,
  nepalTime, requestShiftChallenge, startBoardTeacher, finishBoardTeachingMemory, confirmBoardFinish,
} from '../lib/classroomAccessApi'

const button = 'focus-ring inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[13px] bg-[#175DEB] px-5 text-[13px] font-bold text-white transition-colors hover:bg-[#104DCF] disabled:cursor-not-allowed disabled:opacity-50'
const outline = 'focus-ring inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[13px] border border-[#DCE6F2] bg-white px-5 text-[13px] font-bold text-[#27405E] transition-colors hover:bg-[#F7FAFD] disabled:opacity-50'
const field = 'focus-ring min-h-[52px] w-full rounded-[13px] border border-[#D9E3EF] bg-white px-4 text-[14px] font-medium text-[#172A46] placeholder:text-[#A0AEC0] focus:border-[#6BA2FF]'
const localClock = () => new Intl.DateTimeFormat('en-NP', {
  timeZone: 'Asia/Kathmandu', weekday: 'long', month: 'long', day: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
}).format(new Date())

function Shell({ children, compact = false, teaching = false }) {
  return <div className="min-h-screen bg-[#F5F7FC] text-[#14243D]">

    <header className="relative z-10 border-b border-[#E1E7F1] bg-white/90">
      <div className="mx-auto flex h-[78px] w-full max-w-[1020px] items-center justify-between px-5 sm:px-9">
        <span aria-label="Kakshya"><BrandMark/></span>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#D8E3F4] bg-[#F8FAFD] px-3 py-2 text-[11px] font-bold text-[#64758E]"><Monitor size={15}/> CLASS BOARD</span>
      </div>
    </header>
    <main className={'relative z-10 mx-auto w-full px-5 pb-16 sm:px-8 ' + (compact ? 'max-w-[550px] pt-10 sm:pt-16' : teaching ? 'max-w-[1440px] pt-5 sm:pt-7' : 'max-w-[1020px] pt-8 sm:pt-11')}>{children}</main>
  </div>
}

export default function ClassBoardPage() {
  const [lobby, setLobby] = useState(null)
  const [form, setForm] = useState({ login_name: '', password: '' })
  const [pairingCode, setPairingCode] = useState('')
  const [connectionBusy, setConnectionBusy] = useState(false)
  const [connectionRecovery, setConnectionRecovery] = useState(false)
  const [reloadRecovery, setReloadRecovery] = useState(readBoardEnrollmentMarker)
  const [recoveryChecking, setRecoveryChecking] = useState(false)
  const [pending, setPending] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)
  const [challenge, setChallenge] = useState(null)
  const [clock, setClock] = useState(Date.now())
  const [updatedAt, setUpdatedAt] = useState('')
  const [teacherEntry, setTeacherEntry] = useState({ shiftId: '', teacherId: '', pin: '' })
  const [selectedShiftId, setSelectedShiftId] = useState('')
  const autoQrShiftRef = useRef('')
  const actionLock = useRef(false)
  const pollTicket = useRef(null)
  const [handoffNotice, setHandoffNotice] = useState('')
  const [finishPending, setFinishPending] = useState(() => {
    const marker = readBoardFinishMarker()
    return marker ? { marker, shift: { id: marker.shiftId }, revision: marker.revision,
      sessionId: marker.sessionId, restored: true, inFlight: false } : null
  })
  const finishRetryLock = useRef(false)
  useEffect(() => {
    if (!finishPending) return undefined
    const warn = event => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [Boolean(finishPending)])
  const nextRenewalAtRef = useRef(0)
  const renewingRef = useRef(false)
  const [checking, setChecking] = useState(true)
  const qrDialogRef = useRef(null)
  const qrCloseRef = useRef(null)
  const refreshFenceRef = useRef(null)
  if (!refreshFenceRef.current) refreshFenceRef.current = createClassLobbyRefreshFence()

  // A QR dialog must be usable with a keyboard, not just a touchscreen.
  // Restore focus to the launching control when the dialog closes.
  useEffect(() => {
    if (!challenge || (lobby?.board_mode === 'room' && !challenge.board_transfer)) return undefined
    const previous = document.activeElement
    qrCloseRef.current?.focus()
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setChallenge(null)
        return
      }
      if (event.key !== 'Tab' || !qrDialogRef.current) return
      const actions = [...qrDialogRef.current.querySelectorAll(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )]
      if (!actions.length) return
      if (event.shiftKey && document.activeElement === actions[0]) {
        event.preventDefault()
        actions[actions.length - 1].focus()
      } else if (!event.shiftKey && document.activeElement === actions[actions.length - 1]) {
        event.preventDefault()
        actions[0].focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previous?.isConnected) previous.focus()
    }
  }, [Boolean(challenge), lobby?.board_mode, challenge?.board_transfer])

  const refresh = useCallback(async ({ silent = false, expectedRoomId = '' } = {}) => {
    if (silent && (pollTicket.current || actionLock.current)) return { ok: false, skipped: true }
    const pendingEnrollment = readBoardEnrollmentMarker()
    if (!expectedRoomId && pendingEnrollment?.phase === 'claim') expectedRoomId = pendingEnrollment.roomId
    const ticket = refreshFenceRef.current.beginRefresh()
    if (!ticket) return { ok: false, skipped: true }
    pollTicket.current = ticket
    // Prefer room pairing. Legacy class login remains available as a fallback.
    let result = await loadRoomBoardLobby()
    let mode = 'room'
    if (!expectedRoomId && !result.ok && [401, 403, 404].includes(result.status)) {
      result = await loadBoardLobby()
      mode = 'class'
    }
    if (pollTicket.current === ticket) pollTicket.current = null
    if (!refreshFenceRef.current.shouldApply(ticket)) return expectedRoomId ? { ok: false, skipped: true } : result
    if (result.ok && !verifiedBoardLobby(result.data, mode)) result = { ok: false, error: 'Classroom status could not be verified.' }
    if (expectedRoomId && (!result.ok || mode !== 'room' || result.data?.room_id !== expectedRoomId)) {
      // Keep the setup component mounted with its original device proof.
      // A failed/foreign lobby must not complete pairing or fall back to class login.
      setChecking(false)
      return { ok: false, status: result.status, error: 'Expected room session could not be verified.' }
    }
    if (result.ok) {
      if (expectedRoomId) {
        const marker = readBoardEnrollmentMarker()
        if (marker?.phase === 'claim' && marker.roomId === expectedRoomId) clearBoardEnrollmentMarker(marker.requestId)
        setReloadRecovery(null); setConnectionRecovery(false)
      }
      setLobby({ ...result.data, board_mode: mode })
      setHandoffNotice(previous => previous.startsWith('PIN accepted.') ? '' : previous)
      if (result.data.shifts.some(shift => shift.status === 'active' && shift.teaching_ready === true && shift.current_teacher_id)) setError('')
      setOffline(false)
      setUpdatedAt(localClock())
      setChallenge((old) => {
        if (!old) return null
        const shift = result.data.shifts?.find((item) => item.id === old.shiftId)
        return !shift || (old.board_transfer
          ? (shift.status !== 'active' || !shift.transfer_available)
          : shift.status !== 'planned') ||
          shift.revision !== old.shiftRevision ? null : old
      })
    } else if (result.status === 403 || result.status === 401) {
      setLobby(null)
      setChallenge(null)
      setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
      setSelectedShiftId(''); setHandoffNotice('')
      autoQrShiftRef.current = ''
      setOffline(false)
      if (!silent) setError('')
    } else {
      setOffline(true)
      setChallenge(null)
      setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
    }
    setChecking(false)
    return result
  }, [])

  useEffect(() => {
    const marker = readBoardEnrollmentMarker()
    if (marker?.phase === 'claim') void refresh({ expectedRoomId: marker.roomId })
    else if (marker) setChecking(false)
    else void refresh()
    return () => refreshFenceRef.current.invalidate()
  }, [refresh])
  useEffect(() => {
    if (!lobby && !offline) return undefined
    // Also recover when the board opens before the backend is available.
    // Don't poll an unpaired device or ask for a fresh pairing on 401.
    const interval = lobby ? (challenge ? 3000 : 5000) : 10000
    const ticker = setInterval(() => { void refresh({ silent: true }) }, interval)
    return () => clearInterval(ticker)
  }, [Boolean(lobby), Boolean(challenge), offline, refresh])
  useEffect(() => {
    const ticker = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(ticker)
  }, [])
  // Presence is advisory; a failed heartbeat must not interrupt teaching.
  useEffect(() => {
    if (lobby?.board_mode !== 'room') return undefined
    let alive = true
    let inFlight = false
    const pulse = async () => {
      if (!alive || inFlight || document.visibilityState === 'hidden') return
      inFlight = true
      try { await sendRoomBoardHeartbeat() } catch { /* advisory only */ }
      finally { inFlight = false }
    }
    void pulse()
    const timer = setInterval(() => { void pulse() }, 20000)
    const visibleAgain = () => { void pulse() }
    document.addEventListener('visibilitychange', visibleAgain)
    return () => {
      alive = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visibleAgain)
    }
  }, [lobby?.board_mode, lobby?.room_id])
  useEffect(() => {
    if (lobby?.board_mode !== 'room') return undefined
    let mounted = true
    async function renewIfDue() {
      const now = Date.now()
      if (renewingRef.current || now < nextRenewalAtRef.current) return
      renewingRef.current = true
      // If the device is offline, retry later rather than hammering the API.
      nextRenewalAtRef.current = now + 5 * 60 * 1000
      let result
      try {
        result = await renewRoomBoardSession()
      } catch {
        result = { ok: false }
      } finally {
        renewingRef.current = false
      }
      if (!mounted) return
      if (result.ok) {
        nextRenewalAtRef.current = Date.now() + 12 * 60 * 60 * 1000
        // Renewal does not change the RoomDeviceSession ID, teaching turn,
        // board PIN use, QR approval, or the room's selected class.
        setLobby((previous) => previous?.board_mode === 'room'
          ? { ...previous, expires_at: result.data.expires_at } : previous)
      } else if (result.status === 401 || result.status === 403) {
        // The normal lobby poll will detect a revoked/expired board.
        // Never auto-pair or grant teacher access from this error.
        void refresh({ silent: true })
      }
    }
    void renewIfDue()
    const timer = setInterval(() => { void renewIfDue() }, 5 * 60 * 1000)
    return () => { mounted = false; clearInterval(timer) }
  }, [lobby?.board_mode, refresh])

  async function logIn(event) {
    event.preventDefault()
    if (busy || connectionBusy || actionLock.current) return
    if (connectionRecovery) return
    if (readBoardEnrollmentMarker()) { setError('Resolve the existing board connection first. Reload this board to review it.'); return }
    actionLock.current = true
    setBusy('login'); setError(''); setOffline(false)
    refreshFenceRef.current.beginSessionChange()
    let result
    try {
      result = await loginClassBoard(form)
    } catch {
      result = { ok: false, error: 'Could not complete class sign-in. Please retry.' }
    } finally {
      refreshFenceRef.current.endSessionChange()
    }
    actionLock.current = false
    setBusy('')
    if (!result.ok) {
      setError(result.error)
      if (result.status === 404) setOffline(true)
      return
    }
    setForm({ login_name: '', password: '' })
    await refresh()
  }
  async function pairBoard(event) {
    event.preventDefault()
    if (busy || connectionBusy || actionLock.current) return
    if (connectionRecovery) return
    if (readBoardEnrollmentMarker()) { setError('Resolve the existing board connection first. Reload this board to review it.'); return }
    const issue = roomSetupCodeError(pairingCode)
    if (issue) { setError(issue); return }
    actionLock.current = true
    setBusy('pair'); setError(''); setOffline(false)
    refreshFenceRef.current.beginSessionChange()
    let result
    try {
      result = await pairRoomBoard(pairingCode.trim())
    } catch {
      result = { ok: false, error: 'Could not pair this board. Please retry.' }
    } finally {
      refreshFenceRef.current.endSessionChange()
    }
    actionLock.current = false
    setBusy('')
    if (!result.ok) {
      setError(result.status === 401
        ? 'Room setup code invalid or expired. Ask the coordinator for a fresh code under Rooms & boards.'
        : result.error)
      return
    }
    setPairingCode('')
    nextRenewalAtRef.current = 0
    await refresh()
  }

  async function logOut() {
    if (busy || offline || actionLock.current) return
    if (lobby?.board_mode === 'room' &&
        !window.confirm('Unpair this board? A coordinator must issue a new code before this room can reconnect.')) return
    actionLock.current = true
    setBusy('logout'); setError('')
    refreshFenceRef.current.beginSessionChange()
    let result
    try {
      result = lobby?.board_mode === 'room' ? await unpairRoomBoard() : await logoutClassBoard()
    } catch {
      result = { ok: false, error: 'Could not confirm class sign-out. Please retry.' }
    } finally {
      refreshFenceRef.current.endSessionChange()
    }
    actionLock.current = false
    setBusy('')
    if (!result.ok) { setError(result.error); return }
    autoQrShiftRef.current = ''; setHandoffNotice('')
    setLobby(null); setChallenge(null); setSelectedShiftId('')
    setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
    setForm({ login_name: '', password: '' })
  }
  async function getChallenge(shift) {
    if (busy || offline || actionLock.current) return
    const current = selectBoardView(lobby?.shifts, Date.now(), selectedShiftId)
    if (!['opening', 'transfer'].includes(current.mode) || current.shift?.id !== shift.id) return
    actionLock.current = true
    refreshFenceRef.current.beginSessionChange()
    setBusy('qr'); setError(''); setHandoffNotice(''); setChallenge(null)
    try {
      const result = await (lobby?.board_mode === 'room'
        ? requestRoomShiftChallenge(shift.id) : requestShiftChallenge(shift.id))
      if (!result.ok || !verifiedOpeningChallenge(result.data) ||
          result.data.board_transfer !== (current.mode === 'transfer')) {
        setError(result.error || 'Opening code could not be verified. Refresh the board and try again.')
        return
      }
      setChallenge({
        ...result.data, shiftId: shift.id, shiftLabel: current.shift.label,
        shiftRevision: current.shift.revision, className: current.shift.class_name || '',
      })
    } catch {
      setError('Could not check the opening code. Refresh the board before retrying.')
    } finally {
      refreshFenceRef.current.endSessionChange()
      try {
        await refresh()
      } finally {
        actionLock.current = false; setBusy('')
      }
    }
  }

  async function beginTeacher(event, shift) {
    event.preventDefault()
    const current = selectBoardView(lobby?.shifts, Date.now(), selectedShiftId)
    if (busy || offline || actionLock.current || current.shift?.id !== shift.id ||
        !boardTeacherEntryAllowed(current, teacherEntry) || !/^[0-9]{4}$/.test(teacherEntry.pin)) return
    actionLock.current = true
    const entry = teacherEntry
    setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
    setBusy('teacher-start'); setError(''); setHandoffNotice(''); setChallenge(null)
    refreshFenceRef.current.beginSessionChange()
    try {
      const result = await startBoardTeacher(shift.id, entry.teacherId, entry.pin)
      if (!result.ok || !verifiedBoardStartReceipt(result.data, entry.teacherId)) {
        setError(result.error || 'Teaching start could not be confirmed. Checking classroom status before another attempt.')
      } else {
        setSelectedShiftId(shift.id)
        setHandoffNotice('PIN accepted. Checking the active teaching session…')
      }
    } catch {
      setError('Connection interrupted. Checking classroom status before another attempt.')
    } finally {
      refreshFenceRef.current.endSessionChange()
      // A successful PIN response is not the complete turn identity.
      // Mount the teaching desk only from an authoritative lobby response.
      try {
        await refresh()
      } finally {
        actionLock.current = false; setBusy('')
      }
    }
  }
  async function finishTeacher(shift, receipt) {
    // The teaching desk has ALREADY saved the final checkpoint, committed
    // ClassMemory and cleared the board teacher in one Django transaction.
    // Never call the old /teaching/end/ endpoint here.
    if (!receipt?.saved || !receipt?.memory_id || !receipt?.ended) {
      setError('Class Memory was not confirmed; handoff is blocked.')
      return
    }
    const marker = readBoardFinishMarker()
    if (marker && (!verifiedFinishAttemptReceipt(receipt, marker) || !clearBoardFinishMarker(marker))) {
      setFinishPending(old => old ? { ...old, inFlight: false, error: 'The save reference could not be cleared. Keep the board in recovery and check again.' } :
        { marker, shift: { id: marker.shiftId }, sessionId: marker.sessionId, revision: marker.revision, restored: true, inFlight: false })
      return
    }
    setFinishPending(null)
    setError('')
    setHandoffNotice('Lesson saved to Class Memory.')
    setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
    // An overlapping next class may now be ready on this room. After a
    // confirmed save, let the board show an explicit class chooser instead
    // of forcing it to stay on the finished lesson's old shift. If there is
    // only one opened shift, its remaining-teacher roster appears directly.
    setSelectedShiftId('')
    // Immediately unmount the local ink surface after confirmed handoff.
    // Never let an older polling response repaint the previous teacher.
    refreshFenceRef.current.invalidate()
    setLobby((old) => old ? ({
      ...old, shifts: (old.shifts || []).map((item) => item.id === shift.id && item.current_teacher_id === shift.current_teacher_id &&
        item.teaching_started_at === shift.teaching_started_at ? {
        ...item, current_teacher_id: null, current_teacher_name: null,
        teaching_started_at: null,
      } : item),
    }) : old)
    // Do not offer another PIN from the locally updated roster until the read succeeds.
    setOffline(true)
    await refresh()
  }

  useEffect(() => {
    if (!lobby || challenge || busy || offline || actionLock.current || finishPending) return
    // Coordinator launched this shift on the exact paired room session:
    // display its QR/code automatically. For overlapping classes, require
    // an explicit class selection before issuing any challenge.
    const next = selectBoardView(lobby.shifts, clock, selectedShiftId)
    if (next.mode !== 'opening') return
    if (lobby.board_mode === 'room' &&
        next.shift.coordinator_launch_ready !== true) return
    if (lobby.board_mode !== 'room' && next.selectedFromMany) return
    const key = next.shift.id + ':' + next.shift.revision + ':' + lobby.board_mode
    if (autoQrShiftRef.current === key) return
    autoQrShiftRef.current = key
    void getChallenge(next.shift)
  }, [lobby, Boolean(challenge), busy, clock, selectedShiftId, offline, Boolean(finishPending)])

  useEffect(() => {
    // Refresh an expired opening code without asking the coordinator
    // to relaunch. The underlying launch intent is short-lived; the server
    // refuses regeneration once it expires or the shift has opened.
    if (!lobby || lobby.board_mode !== 'room' ||
        !challenge || busy || offline || actionLock.current || finishPending || !challenge.shiftId || !challenge.expires_at ||
        new Date(challenge.expires_at).getTime() > clock) return
    const shift = lobby.shifts?.find((item) => item.id === challenge.shiftId)
    if (!shift || shift.status !== 'planned' || !shift.coordinator_launch_ready) {
      setChallenge(null)
      return
    }
    void getChallenge(shift)
  }, [lobby, challenge, busy, clock, offline, Boolean(finishPending)])

  const boardView = selectBoardView(lobby?.shifts, clock, selectedShiftId)
  const entryAllowed = boardTeacherEntryAllowed(boardView, teacherEntry)
  useEffect(() => {
    if (teacherEntry.teacherId && (!entryAllowed || offline)) setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
  }, [entryAllowed, offline, teacherEntry.teacherId])
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') setTeacherEntry({ shiftId: '', teacherId: '', pin: '' }) }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])

  const remaining = Math.max(0, Math.ceil(
    ((challenge?.expires_at ? new Date(challenge.expires_at).getTime() : 0) - clock) / 1000,
  ))
  const qrPolicy = classroomApprovalQrPolicy(window.location.origin, import.meta.env?.VITE_PUBLIC_SITE_URL)
  const qrLink = !offline ? classroomOpeningQrUrl(challenge?.challenge, qrPolicy) : ''
  const qrNotice = qrPolicy.notice || (!qrLink ? 'QR unavailable. Use the manual opening code if shown, or refresh the board.' : '')

  // The teaching screen must occupy the same full viewport as the existing
  // /classes/:classId/live workspace, without the lobby header or max-width.
  async function retryFinalSave() {
    if (!finishPending || finishPending.inFlight || finishRetryLock.current) return
    const attempt = finishPending
    finishRetryLock.current = true
    setFinishPending({ ...attempt, inFlight: true, error: '' })
    try {
      const result = attempt.restored ? await confirmBoardFinish(attempt.marker)
        : await finishBoardTeachingMemory(attempt.shift.id, attempt.snapshot, attempt.revision, attempt.sessionId)
      if (result.ok && validBoardFinishReceipt(result.data, attempt.sessionId) &&
          verifiedFinishAttemptReceipt(result.data, attempt.marker)) {
        await finishTeacher(attempt.shift, result.data)
      } else setFinishPending({ ...attempt, inFlight: false, error: result.error || 'The original finish could not be verified.' })
    } catch { setFinishPending({ ...attempt, inFlight: false, error: 'The original finish could not be verified.' }) }
    finally { finishRetryLock.current = false }
  }
  async function resetReviewedFinish() {
    if (!finishPending?.restored || finishPending.inFlight || finishRetryLock.current) return
    if (!window.confirm('Has the original teacher verified their Class Memory or completed personal recovery, and has the coordinator verified that the original lesson is no longer live? This does not recover unsaved ink or certify a save.')) return
    if (!clearBoardFinishMarker(finishPending.marker)) {
      setFinishPending(old => ({ ...old, error: 'Could not clear this exact recovery reference.' }))
      return
    }
    setFinishPending(null); setHandoffNotice(''); setOffline(true)
    await refresh()
  }
  if (finishPending) return <Shell compact>
    <section className="space-y-4 rounded-panel border border-line bg-surface p-6" aria-label="Class Memory handoff recovery">
      <h1 className="text-[22px] font-bold text-ink">{finishPending.inFlight ? 'Confirming lesson save' : 'Lesson save not confirmed'}</h1>
      <p className="text-[13px] text-muted">{finishPending.restored
        ? 'The browser restarted. Only the original final save reference was retained, not handwriting or lesson files. Check whether that exact save committed.'
        : 'This board retains the exact submitted lesson in memory. No new teacher can start from this screen until the original finish is confirmed.'}</p>
      {finishPending.error && <p role="alert" className="text-[13px] text-danger-strong">{finishPending.error}</p>}
      <button type="button" className={button + ' w-full'} disabled={finishPending.inFlight} onClick={() => void retryFinalSave()}>{finishPending.inFlight ? 'Checking…' : finishPending.restored ? 'Check original save receipt' : 'Check or retry original finish'}</button>
      {finishPending.restored && <button type="button" className={outline + ' w-full'} disabled={finishPending.inFlight} onClick={() => void resetReviewedFinish()}>Continue only after teacher and coordinator review</button>}
      <p className="text-[12px] text-muted">Keep this board open. If access was revoked or the school date changed, the original teacher should verify Class Memory or recover the last synced lesson from their personal workspace before restarting the board.</p>
    </section>
  </Shell>

  if (lobby && boardView.mode === 'teaching') {
    return <ClassBoardDayView
      view={boardView} busy={busy} finishTeacher={finishTeacher} onFinishPending={setFinishPending}
      error={error} offline={offline}
    />
  }

  if (checking) return <Shell compact><div role="status" className="flex items-center justify-center gap-3 rounded-panel border border-line bg-surface p-12 text-[13px] text-muted"><Loader2 className="animate-spin" size={20}/> Opening class board…</div></Shell>

  async function reviewReloadRecovery(reset = false) {
    if (!reloadRecovery || recoveryChecking || actionLock.current) return
    actionLock.current = true; setRecoveryChecking(true); setError('')
    try {
      if (reloadRecovery.phase === 'waiting') {
        if (reset && recoveryMayReset(reloadRecovery) && clearBoardEnrollmentMarker(reloadRecovery.requestId)) {
          setReloadRecovery(null); await refresh()
        }
        return
      }
      const checked = await refresh({ expectedRoomId: reloadRecovery.roomId })
      if (checked.ok) return
      const denied = [401, 403].includes(checked.status)
      if (reset && recoveryMayReset(reloadRecovery, { roomDenied: denied, coordinatorConfirmed: true }) &&
          window.confirm('Has the coordinator checked the original room and explicitly disconnected any orphaned pairing? Only continue after that check.') &&
          clearBoardEnrollmentMarker(reloadRecovery.requestId)) {
        setReloadRecovery(null); await refresh()
      } else setError('Expected room not verified. Check the original room with the coordinator. Do not replace its pairing.')
    } finally { actionLock.current = false; setRecoveryChecking(false) }
  }
  if (!lobby && reloadRecovery) return <Shell compact>
    <section className="space-y-4 rounded-panel border border-line bg-surface p-6">
      <h1 className="text-[22px] font-bold text-ink">Resume board connection</h1>
      <p className="text-[13px] text-muted">{reloadRecovery.phase === 'claim'
        ? 'The original claim may have completed. Check the expected room cookie. The device proof was intentionally not saved.'
        : 'The previous code was not retained after reload. Do not approve it. Wait for the original request to expire before starting again.'}</p>
      {clock < reloadRecovery.expiresAt && <p role="status" className="text-[13px] text-muted">Original request expires in {Math.max(0, Math.ceil((reloadRecovery.expiresAt - clock) / 1000))} seconds.</p>}
      {reloadRecovery.phase === 'claim' && <button type="button" disabled={recoveryChecking} className={button + ' w-full'} onClick={() => void reviewReloadRecovery()}>Check expected room</button>}
      {clock >= reloadRecovery.expiresAt && <button type="button" disabled={recoveryChecking} className={outline + ' w-full'} onClick={() => void reviewReloadRecovery(true)}>{reloadRecovery.phase === 'claim' ? 'Review with coordinator and reset' : 'Start again after expiry'}</button>}
      {error && <p role="alert" className="text-[13px] text-danger-strong">{error}</p>}
    </section>
  </Shell>

  if (!lobby && offline) return <Shell compact>
    <div role="status" className="rounded-panel border border-line bg-surface p-8 text-center">
      <WifiOff size={30} className="mx-auto text-muted"/>
      <h1 className="mt-4 text-[22px] font-bold text-ink">Connecting to Kakshya</h1>
      <p className="mt-2 text-[13px] text-muted">The classroom service is unavailable. This board will retry automatically.</p>
      <button type="button" className={outline + ' mt-5'} onClick={() => void refresh()}>
        <RefreshCw size={16}/> Try now
      </button>
    </div>
  </Shell>

  if (!lobby) return <Shell compact>
    <div className="rounded-panel border border-line bg-surface p-6 sm:p-8">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-soft text-brand"><Monitor size={23}/></span>
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-ink">Set up this room board</h1>
          <p className="text-[13px] text-muted">Connect the board to its classroom once.</p>
        </div>
      </div>
      <BoardConnection disabled={Boolean(busy)} onBusy={setConnectionBusy} onRecoveryChange={setConnectionRecovery} onPaired={async (expectedRoomId) => {
        nextRenewalAtRef.current = 0
        return refresh({ expectedRoomId })
      }}/>
      <details className="mt-5 border-t border-line pt-4">
      <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-brand">Troubleshooting: existing long setup code</summary>
      <form onSubmit={pairBoard} className="mt-4 space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold text-ink">Room setup code</span>
          <input autoComplete="off" autoCapitalize="off" spellCheck={false} required
            className={field + ' font-mono'} placeholder="Paste the long setup code"
            value={pairingCode} onChange={(event) => {
              setPairingCode(event.target.value); if (error) setError('')
            }}/>
          <span className="mt-2 block text-[12px] text-muted">From Institutions → Classrooms → Rooms & boards. Not your daily teaching PIN.</span>
        </label>
        {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-[13px] text-danger-strong">{error}</p>}
        <button type="submit" disabled={Boolean(busy) || connectionBusy || connectionRecovery} className={button + ' w-full'}>
          {busy === 'pair' ? <Loader2 className="animate-spin" size={17}/> : <Monitor size={17}/>}
          {busy === 'pair' ? 'Connecting…' : 'Connect room board'} <ArrowRight size={17}/>
        </button>
      </form>
      </details>
      <details className="mt-5 border-t border-line pt-4">
        <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-brand">Troubleshooting: legacy class login</summary>
        <form onSubmit={logIn} className="mt-4 space-y-3">
          <label className="block"><span className="mb-1.5 block text-[12px] font-semibold text-ink">Class login ID</span>
            <input autoComplete="username" required maxLength={80} className={field} value={form.login_name} onChange={(event) => setForm({ ...form, login_name: event.target.value })}/>
          </label>
          <label className="block"><span className="mb-1.5 block text-[12px] font-semibold text-ink">Class password</span>
            <input type="password" autoComplete="current-password" required className={field} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })}/>
          </label>
          <button type="submit" disabled={Boolean(busy) || connectionBusy || connectionRecovery} className={outline + ' w-full'}><LockKeyhole size={16}/> Sign in with legacy class account</button>
        </form>
      </details>
      {offline && <p className="mt-3 text-[12px] text-muted">Classroom access is unavailable on this server.</p>}
    </div>
    <p className="mt-4 text-center text-[12px] text-muted">Teachers use their personal account on their phone after scanning the opening QR.</p>
  </Shell>

  return <Shell teaching={boardView.mode === 'teaching'}>
    <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-[12px] font-semibold text-brand">Classroom board</p>
        <h1 className="mt-1 text-[26px] font-bold tracking-tight text-ink sm:text-[32px]">{lobby.room_name
          ? (/^room\b/i.test(lobby.room_name) ? lobby.room_name : 'Room ' + lobby.room_name)
          : lobby.class_name}</h1>
        <p className="mt-1 text-[13px] text-muted">{localClock()}</p>
      </div>
      {boardView.mode !== 'teaching' && <details className="group">
        <summary className={outline + ' cursor-pointer list-none'}>Board options</summary>
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => { setError(''); void refresh() }} className={outline}
            disabled={Boolean(busy)}><RefreshCw size={17}/> Refresh</button>
          <button type="button" onClick={logOut} className={outline} disabled={Boolean(busy) || offline}>
            <LogOut size={17}/>{lobby.board_mode === 'room' ? 'Unpair board' : 'Sign out'}
          </button>
        </div>
      </details>}
    </header>

    {handoffNotice && !error && !offline && <p role="status" className="mb-5 rounded-xl border border-line bg-white p-4 text-[14px] font-medium text-ink">{handoffNotice}</p>}
    {(error || offline) && <p role="alert" className="mb-5 flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft p-4 text-[13px] text-danger-strong">
      <WifiOff size={17}/>{offline ? 'Classroom status unavailable. Reconnecting automatically. New PIN and opening actions are paused.' : error}
    </p>}

    <ClassBoardDayView
      view={boardView} busy={busy} offline={offline} teacherEntry={teacherEntry}
      setTeacherEntry={setTeacherEntry} beginTeacher={beginTeacher} finishTeacher={finishTeacher}
      getChallenge={getChallenge} timeLabel={nepalTime}
      openingChallenge={lobby.board_mode === 'room' && !challenge?.board_transfer ? challenge : null}
      openingQrLink={qrLink}
      openingRemaining={remaining}
      openingQrNotice={qrNotice}
      assignedClasses={lobby.assigned_classes || []}
      chooseShift={(shiftId) => {
        if (busy || offline || actionLock.current) return
        setChallenge(null); setError(''); setHandoffNotice('')
        setSelectedShiftId(shiftId)
        setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
      }}
      clearChoice={() => {
        if (busy || offline || actionLock.current) return
        setChallenge(null); setError(''); setHandoffNotice('')
        autoQrShiftRef.current = ''
        setSelectedShiftId('')
        setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
      }}
    />
    {updatedAt && boardView.mode !== 'teaching' &&
      <p className="mt-5 text-right text-[11px] text-muted">Updated: {updatedAt}</p>}

    {challenge && (lobby.board_mode !== 'room' || challenge.board_transfer) && !offline && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0C1C36]/80 p-4" role="presentation">
      <section ref={qrDialogRef} role="dialog" aria-modal="true" aria-labelledby="shift-qr-heading" aria-describedby="shift-qr-instructions" className="w-full max-w-[440px] rounded-panel bg-surface p-5 text-center shadow-2xl sm:p-7">
        <div className="flex items-center justify-between">
          <p className="text-[12px] font-semibold text-muted">{challenge.board_transfer ? 'Move class shift to this board' : 'Open class shift'}</p>
          <button ref={qrCloseRef} type="button" onClick={() => setChallenge(null)} className="focus-ring rounded-lg p-2 text-muted" aria-label="Close QR"><X size={19}/></button>
        </div>
        <h2 id="shift-qr-heading" className="mt-2 text-[22px] font-bold text-ink">{challenge.className ? challenge.className + ' · ' : ''}{challenge.shiftLabel}</h2>
        <p id="shift-qr-instructions" className="mt-2 text-[13px] text-muted">{challenge.board_transfer
          ? 'An assigned teacher must explicitly approve moving this idle shift from the previous board session. Scan the QR or enter the code from a signed-in personal account.'
          : 'An assigned teacher scans the QR or enters the opening code in their signed-in Kakshya account.'}</p>
        {remaining > 0 && qrLink ? <div className="mx-auto mt-5 inline-flex rounded-xl border border-line bg-white p-4"><QRCodeSVG value={qrLink} size={224} marginSize={4} level="M" title="Scan to approve this class shift"/></div>
          : remaining <= 0 && <div className="mx-auto mt-5 grid h-[256px] w-[256px] place-items-center rounded-xl border border-dashed border-line bg-subtle p-5 text-[13px] text-muted">Opening code expired. Generate a new one.</div>}
        {remaining > 0 && challenge.manual_code && <div className="mt-4 rounded-xl border border-brand/20 bg-brand-soft px-4 py-3">
          <p className="text-[12px] font-semibold text-ink">No camera? Enter this code on your signed-in teacher device</p>
          <p className="mt-1 select-all font-mono text-[25px] font-bold tracking-[0.13em] text-ink" aria-label="Manual opening code">{challenge.manual_code}</p>
          <p className="mt-1 text-[11px] text-muted">One-use shift opening only. Not your daily four-digit teaching PIN.</p>
        </div>}
        <p className="mt-3 font-mono text-[12px] text-muted">{remaining ? 'Expires in ' + remaining + ' seconds' : 'Expired'}</p>
        {remaining > 0 && qrNotice && <p role="status" className="mt-3 rounded-xl bg-attention-soft p-3 text-[12px] text-attention-strong">{qrNotice}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className={outline + ' flex-1'} onClick={() => setChallenge(null)}>Close</button>
          <button type="button" className={button + ' flex-1'} disabled={Boolean(busy)} onClick={() => getChallenge({ id: challenge.shiftId, label: challenge.shiftLabel, class_name: challenge.className })}>
            <RefreshCw size={16}/> New QR / code
          </button>
        </div>
      </section>
    </div>}
  </Shell>
}
