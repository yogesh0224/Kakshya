import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowRight, CalendarDays, CheckCircle2, Clock3,
  Loader2, LockKeyhole, LogOut, Monitor, RefreshCw, ShieldCheck, WifiOff, X,
} from 'lucide-react'
import BrandMark from '../components/BrandMark'
import { createClassLobbyRefreshFence } from '../lib/classroomRefreshFence'
import { shiftQrAvailability } from '../lib/classroomShiftWindow'
import { roomSetupCodeError } from '../lib/classroomPairingCode'
import {
  loadBoardLobby, loginClassBoard, logoutClassBoard,
  loadRoomBoardLobby, pairRoomBoard, unpairRoomBoard, requestRoomShiftChallenge,
  nepalTime, requestShiftChallenge, startBoardTeacher, endBoardTeacher,
} from '../lib/classroomAccessApi'

const button = 'focus-ring inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[13px] bg-[#175DEB] px-5 text-[13px] font-bold text-white transition-colors hover:bg-[#104DCF] disabled:cursor-not-allowed disabled:opacity-50'
const outline = 'focus-ring inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[13px] border border-[#DCE6F2] bg-white px-5 text-[13px] font-bold text-[#27405E] transition-colors hover:bg-[#F7FAFD] disabled:opacity-50'
const field = 'focus-ring min-h-[52px] w-full rounded-[13px] border border-[#D9E3EF] bg-white px-4 text-[14px] font-medium text-[#172A46] placeholder:text-[#A0AEC0] focus:border-[#6BA2FF]'
const localClock = () => new Intl.DateTimeFormat('en-NP', {
  timeZone: 'Asia/Kathmandu', weekday: 'long', month: 'long', day: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
}).format(new Date())

function Shell({ children, compact = false }) {
  return <div className="min-h-screen bg-[#F5F7FC] text-[#14243D]">

    <header className="relative z-10 border-b border-[#E1E7F1] bg-white/90">
      <div className="mx-auto flex h-[78px] w-full max-w-[1020px] items-center justify-between px-5 sm:px-9">
        <Link to="/" className="focus-ring rounded-lg" aria-label="Kakshya home"><BrandMark/></Link>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#D8E3F4] bg-[#F8FAFD] px-3 py-2 text-[11px] font-bold text-[#64758E]"><Monitor size={15}/> CLASS BOARD</span>
      </div>
    </header>
    <main className={'relative z-10 mx-auto w-full px-5 pb-16 sm:px-8 ' + (compact ? 'max-w-[550px] pt-10 sm:pt-16' : 'max-w-[1020px] pt-8 sm:pt-11')}>{children}</main>
  </div>
}

export default function ClassBoardPage() {
  const [lobby, setLobby] = useState(null)
  const [form, setForm] = useState({ login_name: '', password: '' })
  const [pairingCode, setPairingCode] = useState('')
  const [pending, setPending] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)
  const [challenge, setChallenge] = useState(null)
  const [clock, setClock] = useState(Date.now())
  const [updatedAt, setUpdatedAt] = useState('')
  const [teacherEntry, setTeacherEntry] = useState({ shiftId: '', teacherId: '', pin: '' })
  const autoQrShiftRef = useRef('')
  const [checking, setChecking] = useState(true)
  const qrDialogRef = useRef(null)
  const qrCloseRef = useRef(null)
  const refreshFenceRef = useRef(null)
  if (!refreshFenceRef.current) refreshFenceRef.current = createClassLobbyRefreshFence()

  // A QR dialog must be usable with a keyboard, not just a touchscreen.
  // Restore focus to the launching control when the dialog closes.
  useEffect(() => {
    if (!challenge) return undefined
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
  }, [Boolean(challenge)])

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
        return !shift || shift.status !== 'planned' ? null : old
      })
    } else if (result.status === 403 || result.status === 401) {
      setLobby(null)
      setChallenge(null)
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
    if (!lobby) return undefined
    const ticker = setInterval(() => { void refresh({ silent: true }) }, challenge ? 4000 : 15000)
    return () => clearInterval(ticker)
  }, [Boolean(lobby), Boolean(challenge), refresh])
  useEffect(() => {
    const ticker = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(ticker)
  }, [])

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
  async function pairBoard(event) {
    event.preventDefault()
    if (busy) return
    const issue = roomSetupCodeError(pairingCode)
    if (issue) { setError(issue); return }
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
    setBusy('')
    if (!result.ok) {
      setError(result.status === 401
        ? 'Room setup code invalid, expired, or already used. Get a fresh code from Room boards.'
        : result.error)
      return
    }
    setPairingCode('')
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
    setLobby(null); setChallenge(null); setForm({ login_name: '', password: '' })
  }
  async function getChallenge(shift) {
    if (busy) return
    setBusy('qr'); setError('')
    const result = await (lobby?.board_mode === 'room'
      ? requestRoomShiftChallenge(shift.id) : requestShiftChallenge(shift.id))
    setBusy('')
    if (!result.ok) { setError(result.error); return }
    setChallenge({
      ...result.data, shiftId: shift.id, shiftLabel: shift.label,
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
    setTeacherEntry({ shiftId: '', teacherId: '', pin: '' })
    await refresh()
  }
  async function finishTeacher(shift) {
    if (busy || !window.confirm('End this teacher’s session and allow the next teacher to take over?')) return
    setBusy('teacher-end'); setError('')
    const result = await endBoardTeacher(shift.id)
    setBusy('')
    if (!result.ok) { setError(result.error); return }
    await refresh()
  }

  useEffect(() => {
    if (!lobby || challenge || busy) return
    // A room may host different classes. Never pick one silently if several
    // shifts are openable at the same time; let the teacher choose the class.
    const openable = (lobby.shifts || []).filter((item) =>
      item.status === 'planned' && shiftQrAvailability(item, clock) === 'ready')
    const shift = openable.length === 1 ? openable[0] : null
    if (shift && autoQrShiftRef.current !== shift.id) {
      autoQrShiftRef.current = shift.id
      void getChallenge(shift)
    }
  }, [lobby, Boolean(challenge), busy, clock])

  const remaining = Math.max(0, Math.ceil(
    ((challenge?.expires_at ? new Date(challenge.expires_at).getTime() : 0) - clock) / 1000,
  ))
  const approvalOrigin = (import.meta.env?.VITE_PUBLIC_SITE_URL || window.location.origin).replace(/\/+$/, '')
  const qrLink = challenge?.challenge ? `${approvalOrigin}/classroom/activate?challenge=${encodeURIComponent(challenge.challenge)}` : ''
  const localOnlyQr = /^(localhost|127\.0\.0\.1)$/i.test(new URL(approvalOrigin).hostname)

  if (checking) return <Shell compact><div role="status" className="flex items-center justify-center gap-3 rounded-panel border border-line bg-surface p-12 text-[13px] text-muted"><Loader2 className="animate-spin" size={20}/> Opening class board…</div></Shell>

  if (!lobby) return <Shell compact>
    <div className="rounded-panel border border-line bg-surface p-6 sm:p-8">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-soft text-brand"><Monitor size={23}/></span>
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-ink">Set up this room board</h1>
          <p className="text-[13px] text-muted">Connect the board to its classroom once.</p>
        </div>
      </div>
      <form onSubmit={pairBoard} className="mt-6 space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-semibold text-ink">Room setup code</span>
          <input autoComplete="off" autoCapitalize="off" spellCheck={false} required
            className={field + ' font-mono'} placeholder="Paste the long setup code"
            value={pairingCode} onChange={(event) => {
              setPairingCode(event.target.value); if (error) setError('')
            }}/>
          <span className="mt-2 block text-[12px] text-muted">From Institutions → Classroom setup → Room boards. Not the 4-digit teaching PIN.</span>
        </label>
        {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-[13px] text-danger-strong">{error}</p>}
        <button type="submit" disabled={Boolean(busy)} className={button + ' w-full'}>
          {busy === 'pair' ? <Loader2 className="animate-spin" size={17}/> : <Monitor size={17}/>}
          {busy === 'pair' ? 'Connecting…' : 'Connect room board'} <ArrowRight size={17}/>
        </button>
      </form>
      <details className="mt-5 border-t border-line pt-4">
        <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-brand">Use an existing class login instead</summary>
        <form onSubmit={logIn} className="mt-4 space-y-3">
          <label className="block"><span className="mb-1.5 block text-[12px] font-semibold text-ink">Class login ID</span>
            <input autoComplete="username" required maxLength={80} className={field} value={form.login_name} onChange={(event) => setForm({ ...form, login_name: event.target.value })}/>
          </label>
          <label className="block"><span className="mb-1.5 block text-[12px] font-semibold text-ink">Class password</span>
            <input type="password" autoComplete="current-password" required className={field} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })}/>
          </label>
          <button type="submit" disabled={Boolean(busy)} className={outline + ' w-full'}><LockKeyhole size={16}/> Sign in with legacy class account</button>
        </form>
      </details>
      {offline && <p className="mt-3 text-[12px] text-muted">Classroom access is unavailable on this server.</p>}
    </div>
    <p className="mt-4 text-center text-[12px] text-muted">Teachers use their personal account on their phone after scanning the opening QR.</p>
  </Shell>

  return <Shell>
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="flex items-center gap-2 text-[12px] font-semibold text-muted">
          <span className={'h-2 w-2 rounded-full ' + (offline ? 'bg-attention-strong' : 'bg-success-strong')}/>
          {offline ? 'Connection issue' : 'Class board'}
        </p>
        <h1 className="mt-1 text-[28px] font-bold tracking-tight text-ink sm:text-[34px]">{lobby.room_name
          ? (/^room\b/i.test(lobby.room_name) ? lobby.room_name : 'Room ' + lobby.room_name)
          : lobby.class_name}</h1>
        <p className="mt-1 text-[13px] text-muted">{localClock()}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void refresh()} className={outline} disabled={Boolean(busy)} aria-label="Refresh board"><RefreshCw size={17}/> Refresh</button>
        <button type="button" onClick={logOut} className={outline} disabled={Boolean(busy)}><LogOut size={17}/> {lobby.board_mode === 'room' ? 'Unpair board' : 'Sign out'}</button>
      </div>
    </header>

    {(error || offline) && <p role="alert" className="mt-5 flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft p-4 text-[13px] text-danger-strong">
      <WifiOff size={17}/>{error || 'Connection lost. Refresh to update shift status.'}
    </p>}

    <section className="mt-7 space-y-3" aria-label="Today's classroom shifts">
      <h2 className="text-[17px] font-bold text-ink">Today’s shifts</h2>
      {(lobby.shifts || []).length ? (lobby.shifts || []).map((shift) =>
        <div key={shift.id} className="rounded-panel border border-line bg-surface p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-[20px] font-bold text-ink">{shift.label}</h3>
              {shift.class_name && <p className="mt-1 text-[13px] font-semibold text-brand">{shift.class_name}</p>}
              <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted"><Clock3 size={15}/>{nepalTime(shift.opens_at)} – {nepalTime(shift.closes_at)}</p>
            </div>
            {shift.status === 'planned' && shiftQrAvailability(shift, clock) === 'ready'
              ? <button className={button} type="button" disabled={Boolean(busy)} onClick={() => getChallenge(shift)}>
                <Monitor size={17}/>{busy === 'qr' ? 'Preparing…' : 'Show opening QR'}
              </button>
              : <span className={'rounded-lg px-3 py-2 text-[12px] font-semibold ' + (shift.status === 'active' ? 'bg-success-soft text-success-strong' : 'bg-subtle text-muted')}>
                {shift.status === 'active' ? 'Shift open' : shift.status === 'planned' ? 'Waiting to open' : shift.status}
              </span>}
          </div>
          {shift.status === 'planned' && <p className="mt-3 text-[12px] text-muted">{shiftQrAvailability(shift, clock) === 'early' ? 'QR available 15 minutes before the shift.' : shiftQrAvailability(shift, clock) === 'ended' ? 'Shift opening time has ended.' : 'An assigned teacher scans the QR and approves on their phone.'}</p>}
          {shift.status === 'active' && shift.teaching_ready && <div className="mt-5 border-t border-line pt-4">
            {shift.current_teacher_id ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-success-soft p-4">
              <div>
                <p className="text-[12px] font-semibold text-success-strong">Teaching in progress</p>
                <p className="mt-1 text-[19px] font-bold text-ink">{shift.current_teacher_name}</p>
              </div>
              <button type="button" disabled={Boolean(busy)} onClick={() => finishTeacher(shift)} className={outline}>End teaching · Hand over</button>
            </div> : <>
              <h4 className="text-[15px] font-bold text-ink">Who is teaching now?</h4>
              <p className="mt-1 text-[12px] text-muted">Choose your name and enter the private PIN from your institution home.</p>
              <form onSubmit={(event) => beginTeacher(event, shift)} className="mt-4 space-y-4">
                <fieldset>
                  <legend className="sr-only">Select the teacher</legend>
                  <div className="flex flex-wrap gap-2">
                    {(shift.teachers || []).map((teacher) => <label key={teacher.id} className={'flex items-center gap-2 rounded-xl border px-4 py-3 text-[13px] font-semibold ' + (teacher.used_today ? 'border-line bg-subtle text-muted' : 'cursor-pointer border-line bg-white text-ink')}>
                      <input type="radio" name={'teacher-' + shift.id} value={teacher.id}
                        checked={teacherEntry.shiftId === shift.id && teacherEntry.teacherId === teacher.id}
                        disabled={Boolean(busy) || teacher.used_today || !teacher.pin_issued}
                        onChange={() => setTeacherEntry({ shiftId: shift.id, teacherId: teacher.id, pin: '' })}/>
                      {teacher.name}{teacher.used_today && <span className="text-[11px] font-medium">· Used</span>}{!teacher.used_today && !teacher.pin_issued && <span className="text-[11px] font-medium">· PIN needed</span>}
                    </label>)}
                  </div>
                </fieldset>
                {shift.pin_locked ? <p className="rounded-xl bg-attention-soft p-3 text-[12px] text-attention-strong">Too many incorrect attempts. PIN entry is locked temporarily.</p>
                  : !shift.pin_issued ? <p className="rounded-xl bg-attention-soft p-3 text-[12px] text-attention-strong">Assigned teachers can get their private PIN from the institution Home page.</p>
                  : <div className="flex flex-wrap items-end gap-3">
                    <label className="w-full max-w-[220px]">
                      <span className="mb-1.5 block text-[12px] font-semibold text-ink">Your PIN</span>
                      <input type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4}
                        required autoComplete="off" className={field + ' font-mono tracking-[0.3em]'}
                        aria-label="Four-digit daily teaching PIN"
                        value={teacherEntry.shiftId === shift.id ? teacherEntry.pin : ''}
                        onChange={(event) => setTeacherEntry((old) => ({ ...old, shiftId: shift.id, pin: event.target.value.replace(/[^0-9]/g, '').slice(0, 4) }))}/>
                    </label>
                    <button className={button} type="submit"
                      disabled={Boolean(busy) || teacherEntry.shiftId !== shift.id || !teacherEntry.teacherId || teacherEntry.pin.length !== 4}>
                      <LockKeyhole size={17}/> Start teaching
                    </button>
                  </div>}
              </form>
            </>}
            <p className="mt-3 text-[11px] text-muted">The shared code records a board handoff, not verified personal identity. Private teaching files remain locked.</p>
          </div>}
          {shift.status === 'active' && !shift.teaching_ready && <p className="mt-3 text-[12px] text-muted">This shift was opened by another board or before board handoffs were enabled.</p>}
        </div>)
        : <div className="rounded-panel border border-dashed border-line bg-surface p-8 text-center">
          <CalendarDays size={23} className="mx-auto text-muted"/>
          <p className="mt-3 text-[14px] font-semibold text-ink">No shifts today</p>
          <p className="mt-1 text-[12px] text-muted">Ask the academic coordinator to create a shift.</p>
        </div>}
    </section>
    <p className="mt-5 flex items-center gap-2 text-[12px] text-muted"><ShieldCheck size={16}/> Class-only access. Personal teaching files remain protected.</p>
    {updatedAt && <p className="mt-2 text-[11px] text-muted">Last updated: {updatedAt}</p>}

    {challenge && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0C1C36]/80 p-4" role="presentation">
      <section ref={qrDialogRef} role="dialog" aria-modal="true" aria-labelledby="shift-qr-heading" aria-describedby="shift-qr-instructions" className="w-full max-w-[440px] rounded-panel bg-surface p-5 text-center shadow-2xl sm:p-7">
        <div className="flex items-center justify-between">
          <p className="text-[12px] font-semibold text-muted">Open class shift</p>
          <button ref={qrCloseRef} type="button" onClick={() => setChallenge(null)} className="focus-ring rounded-lg p-2 text-muted" aria-label="Close QR"><X size={19}/></button>
        </div>
        <h2 id="shift-qr-heading" className="mt-2 text-[22px] font-bold text-ink">{challenge.className ? challenge.className + ' · ' : ''}{challenge.shiftLabel}</h2>
        <p id="shift-qr-instructions" className="mt-2 text-[13px] text-muted">An assigned teacher scans this code with their signed-in Kakshya account.</p>
        {remaining > 0 ? <div className="mx-auto mt-5 inline-flex rounded-xl border border-line bg-white p-4"><QRCodeSVG value={qrLink} size={224} marginSize={4} level="M" title="Scan to approve this class shift"/></div>
          : <div className="mx-auto mt-5 grid h-[256px] w-[256px] place-items-center rounded-xl border border-dashed border-line bg-subtle p-5 text-[13px] text-muted">QR expired. Generate a new one.</div>}
        <p className="mt-3 font-mono text-[12px] text-muted">{remaining ? 'Expires in ' + remaining + ' seconds' : 'Expired'}</p>
        {localOnlyQr && <p className="mt-3 rounded-xl bg-attention-soft p-3 text-[12px] text-attention-strong">A phone cannot open a QR pointing to this computer’s localhost. Use a secure, reachable local address for device testing.</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className={outline + ' flex-1'} onClick={() => setChallenge(null)}>Close</button>
          <button type="button" className={button + ' flex-1'} disabled={Boolean(busy)} onClick={() => getChallenge({ id: challenge.shiftId, label: challenge.shiftLabel, class_name: challenge.className })}>
            <RefreshCw size={16}/> New QR
          </button>
        </div>
      </section>
    </div>}
  </Shell>
}
