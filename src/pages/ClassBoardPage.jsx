import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, Clock3, KeyRound,
  Loader2, LockKeyhole, LogOut, Monitor, RefreshCw, ShieldCheck, WifiOff, X,
} from 'lucide-react'
import BrandMark from '../components/BrandMark'
import { createClassLobbyRefreshFence } from '../lib/classroomRefreshFence'
import {
  loadBoardLobby, loginClassBoard, logoutClassBoard,
  nepalTime, requestShiftChallenge,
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
    <div className="pointer-events-none fixed inset-0 -z-0 bg-[radial-gradient(ellipse_at_10%_0%,rgba(50,115,232,0.10),transparent_45%),radial-gradient(ellipse_at_95%_80%,rgba(45,99,170,0.07),transparent_50%)]"/>
    <header className="relative z-10 border-b border-[#E1E7F1] bg-white/90">
      <div className="mx-auto flex h-[78px] w-full max-w-[1320px] items-center justify-between px-5 sm:px-9">
        <Link to="/" className="focus-ring rounded-lg" aria-label="Kakshya home"><BrandMark/></Link>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#D8E3F4] bg-[#F8FAFD] px-3 py-2 text-[11px] font-bold text-[#64758E]"><Monitor size={15}/> CLASS BOARD</span>
      </div>
    </header>
    <main className={'relative z-10 mx-auto w-full px-5 pb-16 sm:px-8 ' + (compact ? 'max-w-[550px] pt-10 sm:pt-16' : 'max-w-[1320px] pt-8 sm:pt-11')}>{children}</main>
  </div>
}

export default function ClassBoardPage() {
  const [lobby, setLobby] = useState(null)
  const [form, setForm] = useState({ login_name: '', password: '' })
  const [pending, setPending] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)
  const [challenge, setChallenge] = useState(null)
  const [clock, setClock] = useState(Date.now())
  const [updatedAt, setUpdatedAt] = useState('')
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
    const result = await loadBoardLobby()
    if (!refreshFenceRef.current.shouldApply(ticket)) return result
    if (result.ok) {
      setLobby(result.data)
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
  async function logOut() {
    if (busy) return
    setBusy('logout'); setError('')
    refreshFenceRef.current.beginSessionChange()
    let result
    try {
      result = await logoutClassBoard()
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
    const result = await requestShiftChallenge(shift.id)
    setBusy('')
    if (!result.ok) { setError(result.error); return }
    setChallenge({ ...result.data, shiftId: shift.id, shiftLabel: shift.label })
  }
  const remaining = Math.max(0, Math.ceil(
    ((challenge?.expires_at ? new Date(challenge.expires_at).getTime() : 0) - clock) / 1000,
  ))
  const approvalOrigin = (import.meta.env?.VITE_PUBLIC_SITE_URL || window.location.origin).replace(/\/+$/, '')
  const qrLink = challenge?.challenge ? `${approvalOrigin}/classroom/activate?challenge=${encodeURIComponent(challenge.challenge)}` : ''
  const localOnlyQr = /^(localhost|127\.0\.0\.1)$/i.test(new URL(approvalOrigin).hostname)

  if (checking) return <Shell compact><div className="flex items-center justify-center gap-3 rounded-2xl bg-white p-14 text-[13px] text-muted"><Loader2 className="animate-spin" size={20}/> Checking this board…</div></Shell>
  if (!lobby) return <Shell compact>
    <div className="mb-8 text-center">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-[22px] border border-[#D9E6FC] bg-white shadow-[0_15px_35px_rgba(33,84,148,0.06)]"><Monitor size={28} strokeWidth={1.6} className="text-[#155EEF]"/></div>
      <p className="mt-7 text-[11px] font-bold uppercase tracking-[0.22em] text-[#4675BB]">Shared classroom</p>
      <h1 className="mt-2 text-[34px] font-extrabold tracking-[-0.055em] text-[#14243D] sm:text-[40px]">Open your classroom.</h1>
      <p className="mx-auto mt-3 max-w-[350px] text-[13px] leading-6 text-[#687B95]">One private class sign-in. Any smart board. Each shift opened by its first assigned teacher.</p>
    </div>
    <form onSubmit={logIn} className="rounded-[24px] border border-[#E0E8F3] bg-white px-6 py-7 shadow-[0_20px_55px_rgba(24,60,107,0.07)] sm:px-9">
      <h2 className="text-[17px] font-bold tracking-tight">Class account</h2>
      <p className="mt-1 text-[12px] text-muted">Use the login issued by your academic coordinator.</p>
      <label className="mt-7 block"><span className="mb-2 block text-[12px] font-bold text-[#52647B]">Class login ID</span>
        <input autoComplete="username" required maxLength={80} className={field} placeholder="class-…" value={form.login_name} onChange={(event) => setForm({ ...form, login_name: event.target.value })}/></label>
      <label className="mt-4 block"><span className="mb-2 block text-[12px] font-bold text-[#52647B]">Class password</span>
        <input type="password" autoComplete="current-password" required className={field} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Enter class password"/></label>
      {error && <p role="alert" className="mt-4 rounded-xl border border-[#F1C9C9] bg-[#FFF6F6] px-3 py-3 text-[12px] leading-5 text-[#A43333]">{error}</p>}
      {offline && <p className="mt-2 text-[11px] leading-5 text-muted">The backend classroom feature flags must be enabled for development use. This screen does not bypass server permissions.</p>}
      <button type="submit" disabled={Boolean(busy)} className={button + ' mt-6 w-full'}>{busy === 'login' ? <Loader2 className="animate-spin" size={17}/> : <LockKeyhole size={17}/>} {busy === 'login' ? 'Opening class…' : 'Enter classroom'} <ArrowRight size={17}/></button>
      <div className="mt-5 flex items-start gap-2 border-t border-line pt-5 text-[11px] leading-5 text-muted"><ShieldCheck size={17} className="mt-0.5 shrink-0 text-[#6B8AB6]"/> A class login never opens a teacher’s personal files or teaching account.</div>
    </form>
    <div className="mt-6 text-center"><Link className="focus-ring inline-flex items-center gap-2 rounded-lg px-2 py-2 text-[12px] font-semibold text-[#526784] hover:text-brand" to="/auth/login"><ArrowLeft size={15}/> Sign in to a personal account instead</Link></div>
  </Shell>

  return <Shell>
    <div className="flex flex-wrap items-start justify-between gap-5">
      <div>
        <p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#436FB0]"><span className={'h-2 w-2 rounded-full ' + (offline ? 'bg-[#D38A3D]' : 'bg-[#439B79]')}/> {offline ? 'Connection needs attention' : 'Class connected'}</p>
        <h1 className="mt-2 text-[31px] font-extrabold tracking-[-0.055em] sm:text-[42px]">{lobby.class_name}</h1>
        <p className="mt-2 text-[14px] text-[#60738C]">{localClock()} · Nepal time</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void refresh()} className={outline} disabled={Boolean(busy)}><RefreshCw size={17}/> Refresh</button>
        <button type="button" onClick={logOut} className={outline} disabled={Boolean(busy)}><LogOut size={17}/> Sign out of class</button>
      </div>
    </div>

    {(error || offline) && <div role="alert" className="mt-6 flex items-center gap-2 rounded-xl border border-[#F1C9C9] bg-[#FFF7F7] p-4 text-[13px] text-[#A13333]"><WifiOff size={17}/>{error || 'Connection lost. The displayed timetable may be out of date; refresh when your connection returns.'}</div>}
    <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div>
        <div className="mb-4 flex items-center justify-between"><h2 className="text-[17px] font-bold tracking-tight">Today's class shifts</h2><span className="font-mono text-[11px] text-[#8291A7]">{lobby.shifts?.length || 0} SCHEDULED</span></div>
        {(lobby.shifts || []).length ? <div className="space-y-4">
          {lobby.shifts.map((shift) => <section key={shift.id} className="overflow-hidden rounded-[22px] border border-[#E0E8F3] bg-white shadow-[0_10px_30px_rgba(15,49,90,0.035)]" aria-label={shift.label}>
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EDF1F7] p-5 sm:p-6">
              <div><p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[#7284A0]"><Clock3 size={14}/> {nepalTime(shift.opens_at)} – {nepalTime(shift.closes_at)}</p><h3 className="mt-2 text-[22px] font-bold tracking-tight">{shift.label}</h3></div>
              <span className={'rounded-full px-3 py-1.5 text-[11px] font-bold ' + (shift.status === 'active' ? 'bg-[#EAF8F1] text-[#237A52]' : 'bg-[#F1F4F8] text-[#64748B]')}>{shift.status === 'active' ? 'Shift active' : shift.status === 'planned' ? 'Awaiting first teacher' : shift.status}</span>
            </div>
            {shift.status === 'planned' ? <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6"><div className="max-w-[380px]"><p className="text-[13px] font-bold">Ready for first-teacher approval</p><p className="mt-1 text-[12px] leading-6 text-muted">Display the QR code. The first assigned teacher scans it using their own signed-in Kakshya account.</p></div><button className={button} type="button" disabled={Boolean(busy)} onClick={() => getChallenge(shift)}><KeyRound size={17}/>{busy === 'qr' ? 'Generating…' : 'Show opening QR'}</button></div>
              : shift.status === 'active' ? <div>
                {shift.remaining_periods?.length ? <ol className="divide-y divide-[#EDF1F7]">
                  {shift.remaining_periods.map((period, index) => <li key={period.id}
                    className={'flex items-center gap-4 px-5 py-5 sm:px-6 ' + (index === 0 ? 'bg-[#F4F8FF] sm:py-6' : 'bg-white')}>
                    <div className={'grid h-12 w-12 shrink-0 place-items-center rounded-[15px] font-mono text-[15px] font-bold ' + (index === 0 ? 'bg-[#1D5FD5] text-white' : 'bg-[#F0F5FF] text-[#4771B5]')}>{String(period.position).padStart(2, '0')}</div>
                    <div className="min-w-0 flex-1">
                      {index === 0 && <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-[#225EAB]">First remaining period</p>}
                      <p className={'truncate font-bold ' + (index === 0 ? 'text-[17px] text-[#173A6B]' : 'text-[15px]')}>{period.subject}</p>
                      <p className="mt-1 truncate text-[12px] text-muted">{period.teacher_name}</p>
                    </div>
                    <div className="shrink-0 text-right"><p className="text-[12px] font-bold text-[#415A79]">{nepalTime(period.starts_at)}</p><p className="mt-1 text-[11px] text-[#8A9AB0]">{nepalTime(period.ends_at)} · Locked</p></div>
                  </li>)}
                </ol> : <div className="flex items-center gap-3 p-6 text-[13px] text-[#526F62]"><CheckCircle2 size={19}/> No remaining teaching periods in this shift.</div>}
                <div className="flex items-start gap-2 border-t border-[#EDF1F7] bg-[#F9FBFE] px-5 py-3.5 text-[11px] leading-5 text-[#718197]"><LockKeyhole size={15} className="mt-0.5 shrink-0"/> Teacher PIN unlock and lesson access are not enabled yet. No personal materials are available from this lobby.</div>
              </div>
              : <p className="p-5 text-[13px] text-muted">This shift is not available for opening.</p>}
          </section>)}
        </div> : <div className="rounded-[22px] border border-dashed border-[#CFDAE9] bg-white px-8 py-16 text-center"><CalendarDays size={30} strokeWidth={1.4} className="mx-auto text-[#7B97BB]"/><h3 className="mt-4 text-[17px] font-bold">No shifts for today</h3><p className="mx-auto mt-2 max-w-[340px] text-[13px] leading-6 text-muted">The academic coordinator can schedule your class from Institutions → Classroom setup.</p></div>}
      </div>
      <aside className="space-y-4">
        <div className="rounded-[22px] border border-[#D9E4F3] bg-white p-6"><div className="grid h-11 w-11 place-items-center rounded-[15px] bg-[#EDF4FF] text-brand"><ShieldCheck size={21}/></div><h3 className="mt-5 text-[16px] font-bold">Designed for shared boards</h3><p className="mt-2 text-[12px] leading-6 text-[#687D98]">No hardware pairing. No access to teacher libraries. Every shift opens only with approval from its assigned first teacher.</p><div className="mt-5 border-t border-line pt-4 text-[11px] text-muted">Signed in as a class, not a teacher.</div></div>
        <div className="rounded-[22px] bg-[#142D54] p-6 text-white"><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#ABC3E5]">Board safety</p><h3 className="mt-3 text-[17px] font-bold">Switching shifts?</h3><p className="mt-2 text-[12px] leading-6 text-[#C8D7ED]">Sign out of this class before signing in to the next stream or shift. Your class data stays separate.</p><button type="button" onClick={logOut} disabled={Boolean(busy)} className="focus-ring mt-5 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 text-[12px] font-bold text-[#17365D] hover:bg-[#EBF2FA]"><LogOut size={15}/> Sign out securely</button></div>
        {updatedAt && <p className="px-2 text-[10px] text-[#91A0B3]">Last sync: {updatedAt}</p>}
      </aside>
    </div>

    {challenge && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0C1C36]/80 p-4 backdrop-blur-sm" role="presentation">
      <section ref={qrDialogRef} role="dialog" aria-modal="true" aria-labelledby="shift-qr-heading" aria-describedby="shift-qr-instructions" className="w-full max-w-[460px] rounded-[25px] bg-white p-6 text-center shadow-2xl sm:p-8">
        <div className="flex items-start justify-between"><span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFF5FE] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#4A76AF]"><ShieldCheck size={13}/> One-time approval</span><button ref={qrCloseRef} type="button" onClick={() => setChallenge(null)} className="focus-ring rounded-lg p-2 text-muted hover:bg-subtle" aria-label="Close QR"><X size={20}/></button></div>
        <h2 id="shift-qr-heading" className="mt-5 text-[24px] font-extrabold tracking-tight text-[#172B49]">Open {challenge.shiftLabel}</h2>
        <p id="shift-qr-instructions" className="mx-auto mt-2 max-w-[330px] text-[13px] leading-6 text-muted">The first scheduled teacher scans this with their own phone, checks the class details and taps Approve.</p>
        {remaining > 0 ? <div className="mx-auto mt-6 inline-flex rounded-[20px] border border-[#E0E8F3] bg-white p-4 shadow-[0_10px_35px_rgba(18,48,95,0.06)]"><QRCodeSVG value={qrLink} size={224} marginSize={4} level="M" title="Scan to approve this class shift"/></div> : <div className="mx-auto mt-6 grid h-[260px] w-[260px] place-items-center rounded-[20px] border border-dashed border-line bg-[#F7F9FC]"><p className="px-7 text-[13px] font-semibold text-muted">QR expired. Generate a fresh one to continue.</p></div>}
        <p className="mt-3 font-mono text-[11px] font-semibold text-[#647B9A]">{remaining ? `Expires in ${remaining} seconds` : 'Expired'}</p>
        <p className="mt-2 text-[11px] text-[#73849D]">This QR cannot log a teacher into the smart board or unlock personal materials.</p>
        {localOnlyQr && <p className="mt-2 rounded-xl bg-[#FFF4E2] px-3 py-2 text-[11px] leading-5 text-[#805B29]">This board is on localhost. Other phones cannot open this QR until the site is served from a reachable, secure address.</p>}
        <div className="mt-6 flex gap-2"><button type="button" className={outline + ' flex-1'} onClick={() => setChallenge(null)}>Close</button><button type="button" className={button + ' flex-1'} disabled={Boolean(busy)} onClick={() => getChallenge({ id: challenge.shiftId, label: challenge.shiftLabel })}><RefreshCw size={15}/> New code</button></div>
      </section>
    </div>}
  </Shell>
}
