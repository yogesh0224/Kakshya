import { useCallback, useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowRight, Loader2, LockKeyhole, LogOut, Monitor, QrCode, RefreshCw, WifiOff, X,
} from 'lucide-react'
import BrandMark from '../components/BrandMark'
import ClassBoardDayView from '../components/ClassBoardDayView'
import { selectBoardView } from '../lib/classroomBoardFlow'
import { createClassLobbyRefreshFence } from '../lib/classroomRefreshFence'
import { normalizeRoomSetupCode, roomSetupCodeError } from '../lib/classroomPairingCode'
import {
  loadBoardLobby, loginClassBoard, logoutClassBoard,
  loadRoomBoardLobby, sendRoomBoardHeartbeat, renewRoomBoardSession, pairRoomBoard, unpairRoomBoard, requestRoomShiftChallenge,
  startBoardQrPairing, pollBoardQrPairing, claimBoardQrPairing,
  nepalTime, requestShiftChallenge, startBoardTeacher,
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
  const [qrPairing, setQrPairing] = useState(null)
  const qrClaimingRef = useRef(false)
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

  const refresh = useCallback(async ({ silent = false } = {}) => {
    const ticket = refreshFenceRef.current.beginRefresh()
    if (!ticket) return { ok: false, skipped: true }
    // Prefer room pairing. Legacy class login remains available as a fallback.
    let result = await loadRoomBoardLobby()
    let mode = 'room'
    if (!result.ok && [401, 403, 404].includes(result.status)) {
      result = await loadBoardLobby()
      mode = 'class'
    }
    if (!refreshFenceRef.current.shouldApply(ticket)) return result
    if (result.ok) {
      setLobby({ ...result.data, board_mode: mode })
      setOffline(false)
      setUpdatedAt(localClock())
      setError('')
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
      setOffline(false)
      if (!silent) setError('')
    } else {
      setOffline(true)
      if (!silent) setError(result.error)
    }
    setChecking(false)
    return result
  }, [])

  useEffect(() => {
    void refresh()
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

  // Board-first pairing is separate from daily teaching QR approval. The
  // coordinator's QR carries only an approval token; the board-only claim
  // token stays in React memory and is never placed in the QR or URL.
  useEffect(() => {
    if (lobby || !qrPairing?.board_token) return undefined
    let active = true
    let inFlight = false
    const poll = async () => {
      if (!active || inFlight || qrClaimingRef.current) return
      if (Date.now() >= Date.parse(qrPairing.expires_at)) {
        setQrPairing(null)
        setError('This board pairing QR has expired. Generate a new one.')
        return
      }
      inFlight = true
      const statusResult = await pollBoardQrPairing(qrPairing.board_token)
      inFlight = false
      if (!active) return
      if (!statusResult.ok) {
        if (statusResult.status === 401) {
          setQrPairing(null)
          setError('Pairing expired. Generate a new QR on this board.')
        }
        return
      }
      if (statusResult.data?.status !== 'approved') return
      qrClaimingRef.current = true
      refreshFenceRef.current.beginSessionChange()
      let claim
      try {
        claim = await claimBoardQrPairing(qrPairing.board_token)
      } finally {
        refreshFenceRef.current.endSessionChange()
        qrClaimingRef.current = false
      }
      if (!active) return
      if (!claim?.ok) {
        setQrPairing(null)
        setError(claim?.error || 'Could not finish pairing. Start with a new QR.')
        return
      }
      setQrPairing(null)
      setPairingCode('')
      nextRenewalAtRef.current = 0
      await refresh()
    }
    void poll()
    const timer = setInterval(() => { void poll() }, 3000)
    return () => { active = false; clearInterval(timer) }
  }, [lobby, qrPairing?.board_token, refresh])
  // Proof of recent device activity, not a teaching grant. Do not send from
  // legacy class sessions, hidden tabs, or the coordinator's personal browser.
  // Never update coordinator presence optimistically from the browser.
  useEffect(() => {
    if (lobby?.board_mode !== 'room') return undefined
    let alive = true
    let inFlight = false
    const pulse = async () => {
      if (!alive || inFlight || document.visibilityState === 'hidden') return
      inFlight = true
      try { await sendRoomBoardHeartbeat() } finally { inFlight = false }
    }
    void pulse()
    const timer = setInterval(() => { void pulse() }, 20 * 1000)
    const visibleAgain = () => { void pulse() }
    document.addEventListener('visibilitychange', visibleAgain)
    return () => {
      alive = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visibleAgain)
    }
  }, [lobby?.board_mode])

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
    if (busy) return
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
    setBusy('')
    if (!result.ok) {
      setError(result.error)
      if (result.status === 404) setOffline(true)
      return
    }
    setForm({ login_name: '', password: '' })
    await refresh()
  }
  async function pasteRoomSetupCode() {
    if (typeof navigator.clipboard?.readText !== 'function') {
      setError('Clipboard paste is unavailable here. Use Ctrl+V or type the grouped code.')
      return
    }
    try {
      const pasted = await navigator.clipboard.readText()
      const issue = roomSetupCodeError(pasted)
      if (issue) { setError(issue); return }
      setPairingCode(pasted)
      setError('')
    } catch {
      setError('Clipboard access was blocked. Use Ctrl+V or type the grouped code.')
    }
  }

  async function beginQrPairing() {
    if (busy) return
    setBusy('qr-pair'); setError(''); setOffline(false)
    const result = await startBoardQrPairing()
    setBusy('')
    if (!result.ok) {
      setError(result.error || 'Cannot start pairing. Check the classroom service.')
      return
    }
    setQrPairing(result.data)
  }

  async function pairBoard(event) {
    event.preventDefault()
    if (busy) return
    const issue = roomSetupCodeError(pairingCode)
    if (issue) { setError(issue); return }
    setBusy('pair'); setError(''); setOffline(false)
    refreshFenceRef.current.beginSessionChange()
    let result
    try {
      result = await pairRoomBoard(normalizeRoomSetupCode(pairingCode))
    } catch {
      result = { ok: false, error: 'Could not pair this board. Please retry.' }
    } finally {
      refreshFenceRef.current.endSessionChange()
    }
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
    if (busy) return
    if (lobby?.board_mode === 'room' &&
        !window.confirm('Unpair this board? A coordinator must issue a new code before this room can reconnect.')) return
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
    setBusy('')
    if (!result.ok) { setError(result.error); return }
    setLobby(null); setChallenge(null); setSelectedShiftId('')
    setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
    setForm({ login_name: '', password: '' })
  }
  async function getChallenge(shift) {
    if (busy) return
    setBusy('qr'); setError('')
    const result = await (lobby?.board_mode === 'room'
      ? requestRoomShiftChallenge(shift.id) : requestShiftChallenge(shift.id))
    setBusy('')
    if (!result.ok) {
      // Expired launch or an interrupted connection must not keep a stale
      // QR visible or trigger endless automatic renewal requests.
      setChallenge(null)
      setError(result.error)
      return
    }
    setChallenge({
      ...result.data, shiftId: shift.id, shiftLabel: shift.label,
      shiftRevision: shift.revision,
      className: shift.class_name || '',
    })
  }
  async function beginTeacher(event, shift) {
    event.preventDefault()
    if (busy || !teacherEntry.teacherId || teacherEntry.shiftId !== shift.id) return
    setBusy('teacher-start'); setError('')
    const result = await startBoardTeacher(shift.id, teacherEntry.teacherId, teacherEntry.pin)
    setTeacherEntry((previous) => ({ ...previous, pin: '' }))
    setBusy('')
    if (!result.ok) { setError(result.error); return }
    // Keep this class selected if another class becomes ready during a handoff.
    setSelectedShiftId(shift.id)
    // Only after confirmed server success: enter the teaching stage without
    // waiting for a possibly offline lobby refresh. Discard stale GETs.
    refreshFenceRef.current.invalidate()
    setLobby((old) => old ? ({
      ...old, shifts: (old.shifts || []).map((item) => item.id === shift.id ? {
        ...item,
        status: 'active',
        teaching_ready: true,
        pin_open_ready: false,
        current_teacher_id: result.data.teacher_id,
        current_teacher_name: result.data.teacher_name,
        teachers: (item.teachers || []).map((teacher) =>
          teacher.id === result.data.teacher_id
            ? { ...teacher, used_today: true, available_now: false, can_start_now: false } : teacher),
      } : item),
    }) : old)
    setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
    await refresh()
  }
  async function finishTeacher(shift, receipt) {
    // The teaching desk has ALREADY saved the final checkpoint, committed
    // ClassMemory and cleared the board teacher in one Django transaction.
    // Never call the old /teaching/end/ endpoint here.
    if (!receipt?.saved || !receipt?.memory_id || !receipt?.ended) {
      setError('Class Memory was not confirmed; handoff is blocked.')
      return
    }
    setError('')
    // An overlapping next class may now be ready on this room. After a
    // confirmed save, let the board show an explicit class chooser instead
    // of forcing it to stay on the finished lesson's old shift. If there is
    // only one opened shift, its remaining-teacher roster appears directly.
    setSelectedShiftId('')
    // Immediately unmount the local ink surface after confirmed handoff.
    // Never let an older polling response repaint the previous teacher.
    refreshFenceRef.current.invalidate()
    setLobby((old) => old ? ({
      ...old, shifts: (old.shifts || []).map((item) => item.id === shift.id ? {
        ...item, current_teacher_id: null, current_teacher_name: null,
        teaching_started_at: null,
      } : item),
    }) : old)
    await refresh()
  }

  useEffect(() => {
    if (!lobby || challenge || busy) return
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
  }, [lobby, Boolean(challenge), busy, clock, selectedShiftId])

  useEffect(() => {
    // Refresh an expired opening code without asking the coordinator
    // to relaunch. The underlying launch intent is short-lived; the server
    // refuses regeneration once it expires or the shift has opened.
    if (!lobby || lobby.board_mode !== 'room' ||
        !challenge || busy || !challenge.shiftId || !challenge.expires_at ||
        new Date(challenge.expires_at).getTime() > clock) return
    const shift = lobby.shifts?.find((item) => item.id === challenge.shiftId)
    if (!shift || shift.status !== 'planned' || !shift.coordinator_launch_ready) {
      setChallenge(null)
      return
    }
    void getChallenge(shift)
  }, [lobby, challenge, busy, clock])

  const boardView = selectBoardView(lobby?.shifts, clock, selectedShiftId)

  const remaining = Math.max(0, Math.ceil(
    ((challenge?.expires_at ? new Date(challenge.expires_at).getTime() : 0) - clock) / 1000,
  ))
  const approvalOrigin = (import.meta.env?.VITE_PUBLIC_SITE_URL || window.location.origin).replace(/\/+$/, '')
  const qrLink = challenge?.challenge ? `${approvalOrigin}/classroom/activate?challenge=${encodeURIComponent(challenge.challenge)}` : ''
  const localOnlyQr = /^(localhost|127\.0\.0\.1)$/i.test(new URL(approvalOrigin).hostname)

  // The teaching screen must occupy the same full viewport as the existing
  // /classes/:classId/live workspace, without the lobby header or max-width.
  if (lobby && boardView.mode === 'teaching') {
    return <ClassBoardDayView
      view={boardView} busy={busy} finishTeacher={finishTeacher}
      error={error} offline={offline}
    />
  }

  if (checking) return <Shell compact><div role="status" className="flex items-center justify-center gap-3 rounded-panel border border-line bg-surface p-12 text-[13px] text-muted"><Loader2 className="animate-spin" size={20}/> Opening class board…</div></Shell>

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
    <div className="rounded-[22px] border border-[#DFE6EF] bg-white px-6 py-7 shadow-[0_12px_32px_rgba(28,53,89,.035)] sm:px-9 sm:py-8">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EEF4FF] text-[#185CE4]"><Monitor size={20}/></span>
        <div className="min-w-0">
          <h1 className="text-[21px] font-bold tracking-tight text-ink">Set up this room board</h1>
          <p className="mt-0.5 text-[12px] text-muted">One-time device pairing</p>
        </div>
      </div>

      {qrPairing ? <section className="mt-6 text-center" aria-label="Board pairing QR">
        <p className="mb-4 text-[14px] font-medium text-[#455872]">Scan with your coordinator's phone</p>
        <div className="inline-flex rounded-xl border border-[#E3E9F2] bg-white p-3">
          <QRCodeSVG value={approvalOrigin + '/classroom/pair?challenge=' + encodeURIComponent(qrPairing.approval_token)} size={208} marginSize={4}/>
        </div>
        <p className="mt-5 text-[11px] font-semibold uppercase tracking-[.14em] text-[#71819A]">Match this number</p>
        <p className="mt-1 font-mono text-[35px] font-semibold tracking-[.22em] text-ink">{qrPairing.verification_code}</p>
        <p role="status" className="mt-3 flex items-center justify-center gap-2 text-[12px] text-muted">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#3D83E5]"/>
          Waiting for approval <span aria-hidden="true">·</span> 10 min
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-4">
          {localOnlyQr && <button type="button"
            className="focus-ring text-[12px] font-semibold text-[#175DEB] hover:underline"
            title="Open the approval link in another signed-in browser profile on this computer"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(approvalOrigin + '/classroom/pair?challenge=' + encodeURIComponent(qrPairing.approval_token))
                setError('')
              } catch { setError('Could not copy the test link.') }
            }}>Copy test link</button>}
          <button type="button" className="focus-ring text-[12px] font-medium text-muted hover:text-ink"
            onClick={() => setQrPairing(null)}>Cancel</button>
        </div>
      </section> : <section className="mt-7 text-center" aria-label="Pair classroom board">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#F0F5FC] text-[#1A60D3]"><QrCode size={26}/></span>
        <h2 className="mt-4 text-[19px] font-semibold tracking-tight text-ink">Connect this board</h2>
        <p className="mt-1 text-[13px] text-muted">Approve the QR from your coordinator's phone.</p>
        <button type="button" className={button + ' mt-6 w-full'}
          disabled={Boolean(busy)} onClick={() => void beginQrPairing()}>
          {busy === 'qr-pair' ? <Loader2 className="animate-spin" size={18}/> : <QrCode size={18}/>}
          {busy === 'qr-pair' ? 'Starting…' : 'Show pairing QR'}
        </button>
      </section>}

      {error && <p role="alert" className="mt-5 rounded-xl border border-danger/30 bg-danger-soft p-3 text-[12px] text-danger-strong">{error}</p>}

      <details className="group mt-6 border-t border-[#E7ECF3] pt-4">
        <summary className="focus-ring cursor-pointer text-[12px] font-medium text-muted hover:text-ink">Other setup options</summary>
        <div className="mt-4 space-y-3">
          <details className="rounded-xl border border-line px-4 py-3">
            <summary className="focus-ring cursor-pointer text-[12px] font-medium text-ink">Manual setup code (backup)</summary>
            <form onSubmit={pairBoard} className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-ink">Room setup code</span>
                <input autoComplete="off" autoCapitalize="off" spellCheck={false} required
                  className={field + ' font-mono'} placeholder="Enter setup code"
                  value={pairingCode} onChange={(event) => {
                    setPairingCode(event.target.value); if (error) setError('')
                  }}/>
                <span className="mt-1.5 block text-[11px] text-muted">Case-sensitive. Not your daily teaching PIN.</span>
              </label>
              <button type="button" className="focus-ring text-[12px] font-semibold text-brand hover:underline"
                onClick={pasteRoomSetupCode}>Paste from clipboard</button>
              <button type="submit" disabled={Boolean(busy)} className={button + ' w-full'}>
                {busy === 'pair' ? <Loader2 className="animate-spin" size={17}/> : <Monitor size={17}/>}
                {busy === 'pair' ? 'Connecting…' : 'Connect board'}
              </button>
            </form>
          </details>
          <details className="rounded-xl border border-line px-4 py-3">
            <summary className="focus-ring cursor-pointer text-[12px] font-medium text-ink">Legacy class login (older setup)</summary>
            <form onSubmit={logIn} className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-ink">Class login ID</span>
                <input autoComplete="username" required maxLength={80} className={field}
                  value={form.login_name} onChange={(event) => setForm({ ...form, login_name: event.target.value })}/>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-ink">Class password</span>
                <input type="password" autoComplete="current-password" required className={field}
                  value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })}/>
              </label>
              <button type="submit" disabled={Boolean(busy)} className={outline + ' w-full'}>
                <LockKeyhole size={16}/> Sign in with legacy class account
              </button>
            </form>
          </details>
        </div>
      </details>
      {offline && <p className="mt-3 text-[12px] text-muted">Classroom access is unavailable on this server.</p>}
    </div>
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
          <button type="button" onClick={() => void refresh()} className={outline}
            disabled={Boolean(busy)}><RefreshCw size={17}/> Refresh</button>
          <button type="button" onClick={logOut} className={outline} disabled={Boolean(busy)}>
            <LogOut size={17}/>{lobby.board_mode === 'room' ? 'Unpair board' : 'Sign out'}
          </button>
        </div>
      </details>}
    </header>

    {(error || offline) && <p role="alert" className="mb-5 flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft p-4 text-[13px] text-danger-strong">
      <WifiOff size={17}/>{error || 'Connection lost. Reconnect to update classroom status.'}
    </p>}

    <ClassBoardDayView
      view={boardView} busy={busy} teacherEntry={teacherEntry}
      setTeacherEntry={setTeacherEntry} beginTeacher={beginTeacher} finishTeacher={finishTeacher}
      getChallenge={getChallenge} timeLabel={nepalTime}
      openingChallenge={lobby.board_mode === 'room' && !challenge?.board_transfer ? challenge : null}
      openingQrLink={qrLink}
      openingRemaining={remaining}
      openingLocalOnlyQr={localOnlyQr}
      assignedClasses={lobby.assigned_classes || []}
      chooseShift={(shiftId) => {
        setSelectedShiftId(shiftId)
        setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
      }}
      clearChoice={() => {
        setSelectedShiftId('')
        setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
      }}
    />
    {updatedAt && boardView.mode !== 'teaching' &&
      <p className="mt-5 text-right text-[11px] text-muted">Updated: {updatedAt}</p>}

    {challenge && (lobby.board_mode !== 'room' || challenge.board_transfer) && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0C1C36]/80 p-4" role="presentation">
      <section ref={qrDialogRef} role="dialog" aria-modal="true" aria-labelledby="shift-qr-heading" aria-describedby="shift-qr-instructions" className="w-full max-w-[440px] rounded-panel bg-surface p-5 text-center shadow-2xl sm:p-7">
        <div className="flex items-center justify-between">
          <p className="text-[12px] font-semibold text-muted">{challenge.board_transfer ? 'Move class shift to this board' : 'Open class shift'}</p>
          <button ref={qrCloseRef} type="button" onClick={() => setChallenge(null)} className="focus-ring rounded-lg p-2 text-muted" aria-label="Close QR"><X size={19}/></button>
        </div>
        <h2 id="shift-qr-heading" className="mt-2 text-[22px] font-bold text-ink">{challenge.className ? challenge.className + ' · ' : ''}{challenge.shiftLabel}</h2>
        <p id="shift-qr-instructions" className="mt-2 text-[13px] text-muted">{challenge.board_transfer
          ? 'An assigned teacher must explicitly approve moving this idle shift from the previous board session. Scan the QR or enter the code from a signed-in personal account.'
          : 'An assigned teacher scans the QR or enters the opening code in their signed-in Kakshya account.'}</p>
        {remaining > 0 ? <div className="mx-auto mt-5 inline-flex rounded-xl border border-line bg-white p-4"><QRCodeSVG value={qrLink} size={224} marginSize={4} level="M" title="Scan to approve this class shift"/></div>
          : <div className="mx-auto mt-5 grid h-[256px] w-[256px] place-items-center rounded-xl border border-dashed border-line bg-subtle p-5 text-[13px] text-muted">QR expired. Generate a new one.</div>}
        {remaining > 0 && challenge.manual_code && <div className="mt-4 rounded-xl border border-brand/20 bg-brand-soft px-4 py-3">
          <p className="text-[12px] font-semibold text-ink">No camera? Enter this code on your signed-in teacher device</p>
          <p className="mt-1 select-all font-mono text-[25px] font-bold tracking-[0.13em] text-ink" aria-label="Manual opening code">{challenge.manual_code}</p>
          <p className="mt-1 text-[11px] text-muted">One-use shift opening only. Not your daily four-digit teaching PIN.</p>
        </div>}
        <p className="mt-3 font-mono text-[12px] text-muted">{remaining ? 'Expires in ' + remaining + ' seconds' : 'Expired'}</p>
        {localOnlyQr && <p className="mt-3 rounded-xl bg-attention-soft p-3 text-[12px] text-attention-strong">A phone cannot open a QR pointing to this computer’s localhost. Use a secure, reachable local address for device testing.</p>}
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
