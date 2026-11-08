import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, CalendarDays, Check, Copy, KeyRound, LockKeyhole,
  MonitorUp, Plus, RefreshCw, X, Loader2, AlertCircle,
} from 'lucide-react'
import {
  createClassShift, issueClassCredential, loadClassShifts,
  nepalDate, nepalIso, nepalTime,
} from '../lib/classroomAccessApi'

const input = 'focus-ring min-h-11 w-full rounded-xl border border-[#DDE5F0] bg-white px-3.5 text-[13px] font-medium text-ink placeholder:text-[#9CA8B8] focus:border-brand'
const button = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#155EEF] px-4 text-[12px] font-semibold text-white transition-colors hover:bg-[#0E4DCF] disabled:cursor-not-allowed disabled:opacity-50'
const outline = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[12px] font-semibold text-[#344054] transition-colors hover:bg-[#F5F8FE] disabled:cursor-not-allowed disabled:opacity-50'

function Field({ label, children, help }) {
  return <label className="block min-w-0">
    <span className="mb-1.5 block text-[12px] font-semibold text-[#475467]">{label}</span>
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
  const text = `Class login: ${secret.name}\nPassword: ${secret.value}`
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch { setCopied(false) }
  }
  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0A1530]/65 p-4 backdrop-blur-sm" role="presentation">
    <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="issued-secret-title" className="w-full max-w-[430px] rounded-[24px] border border-white/30 bg-white p-6 shadow-2xl sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#EDF3FF] text-brand"><KeyRound size={21}/></div>
        <button ref={closeRef} type="button" className="focus-ring rounded-lg p-2 text-muted hover:bg-subtle" aria-label="Close secret" onClick={onClose}><X size={19}/></button>
      </div>
      <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.15em] text-brand">One-time credential</p>
      <h2 id="issued-secret-title" className="mt-1 text-[21px] font-bold tracking-tight text-ink">
        Classroom sign-in details
      </h2>
      <p className="mt-2 text-[13px] leading-6 text-muted">
        Keep these details secure. Rotating the password invalidates existing class-board sessions.
      </p>
      <p className="mt-6 rounded-xl border border-line bg-[#F8FAFD] p-3 font-mono text-[12px] break-all text-[#344054]">{secret.name}</p>
      <div className="mt-3 rounded-2xl border border-[#CFE0FE] bg-[#F3F7FF] px-5 py-5 text-center">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#60718C]">Password</p>
        <p className="mt-2 select-all break-all font-mono text-[17px] font-bold tracking-[0.07em] text-[#142650]">{secret.value}</p>
      </div>
      <p className="mt-4 text-[12px] leading-5 text-[#67572B]">
        This password is shown only now. Save it securely before closing.
      </p>
      <div className="mt-6 flex gap-2">
        <button type="button" className={outline + ' flex-1'} onClick={copy}>{copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? 'Copied' : 'Copy securely'}</button>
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
  const [view, setView] = useState('shifts')
  const loadVersionRef = useRef(0)
  const [secret, setSecret] = useState(null)
  const [editor, setEditor] = useState('')
  const [date, setDate] = useState(nepalDate)
  const [shift, setShift] = useState({ label: 'Morning shift', start: '06:30', end: '11:10' })
  const dayShifts = shifts.filter((item) => item.local_date === date)
  const currentShift = dayShifts.find((item) => item.id === shiftId) || dayShifts[0] || null
  const teachers = selected?.teachers || []
  const requestedKey = selected && orgId ? orgId + '/' + selected.id : ''
  const ready = availability === 'ready' && loadedKey === requestedKey
  useEffect(() => {
    const version = ++loadVersionRef.current
    if (!selected?.id || !orgId) {
      setShifts([]); setShiftId(''); setLoadedKey(''); setAvailability('ready'); return undefined
    }
    setLoading(true); setLoadedKey(''); setAvailability('loading'); setError(''); setShifts([]); setShiftId(''); setEditor('')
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
    const result = await action()
    setBusy('')
    if (!result.ok) { setError(result.error); return null }
    if (success) setNotice(success)
    if (key === 'shift') await refresh(preferShift?.(result.data))
    return result.data
  }
  async function credential() {
    if (!selected || !window.confirm('Issue a new class password? If this class already has one, its current board sessions will be invalidated.')) return
    const issued = await act('credential', () => issueClassCredential(orgId, selected.id))
    if (issued) setSecret({ type: 'credential', name: issued.login_name, value: issued.password })
  }
  async function addShift(event) {
    event.preventDefault()
    if (!selected) return
    const made = await act('shift', () => createClassShift(orgId, selected.id, {
      label: shift.label, local_date: date,
      opens_at: nepalIso(date, shift.start), closes_at: nepalIso(date, shift.end),
      timezone_name: 'Asia/Kathmandu',
    }), 'Shift created. Any assigned teacher can open it by QR.', (value) => value?.id)
    if (made) setEditor('')
  }
  return <section className="mt-4 space-y-4 font-sans" aria-label="Classroom setup">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-[23px] font-bold tracking-tight text-ink sm:text-[26px]">Classroom setup</h2>
        <p className="mt-1 text-[13px] text-muted">Teaching team, shifts and board access</p>
      </div>
      {ready && <Link to="/classroom" target="_blank" rel="noopener noreferrer" className={outline}>
        <MonitorUp size={16}/> Open class board <ArrowRight size={15}/>
      </Link>}
    </header>

    <div className="flex flex-wrap items-end justify-between gap-3 rounded-panel border border-line bg-surface p-4">
      <div className="min-w-0 flex-1 sm:max-w-[360px]">
        <p className="mb-1 text-[12px] font-semibold text-muted">Class</p>
        {classes.length > 1
          ? <select aria-label="Select classroom" className={input} value={selected?.id || ''} onChange={(e) => {
            setClassId(e.target.value); setLoadedKey(''); setAvailability('loading'); setNotice(''); setSecret(null); setView('shifts')
          }}>
            {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          : <h3 className="truncate text-[18px] font-bold text-ink">{selected?.name || 'No classes yet'}</h3>}
        {selected && <p className="mt-1 text-[12px] text-muted">{teachers.length} assigned {teachers.length === 1 ? 'teacher' : 'teachers'}</p>}
      </div>
      <button type="button" onClick={onOpenClasses} className={outline}>
        Manage classes <ArrowRight size={15}/>
      </button>
    </div>

    {notice && <p role="status" className="flex items-center gap-2 text-[13px] font-medium text-success-strong"><Check size={16}/>{notice}</p>}
    {(loading || (selected && availability === 'loading') || (selected && availability === 'ready' && !ready)) && <p role="status" className="flex items-center gap-2 rounded-panel border border-line bg-white p-5 text-[13px] text-muted">
      <Loader2 className="animate-spin" size={18}/> Loading shifts…
    </p>}
    {!loading && !selected && <div className="rounded-panel border border-line bg-white p-6 text-center">
      <p className="text-[15px] font-semibold text-ink">No classroom yet</p>
      <button type="button" className={button + ' mt-4'} onClick={onOpenClasses}>Create a class <ArrowRight size={15}/></button>
    </div>}
    {!loading && selected && availability !== 'ready' && availability !== 'loading' && <div role="alert" className="rounded-panel border border-line bg-white px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center gap-3">
        <AlertCircle size={19} className="shrink-0 text-attention-strong"/>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14px] font-bold text-ink">
            {availability === 'disabled' ? 'Classroom setup is off' : availability === 'forbidden' ? 'Access restricted' : 'Unable to load classroom'}
          </h3>
          <p className="mt-0.5 text-[12px] leading-5 text-muted">{error}</p>
        </div>
        <button type="button" className={outline + ' !min-h-9'} onClick={() => void refresh()}><RefreshCw size={15}/> Retry</button>
      </div>
      {availability === 'disabled' && <details className="mt-3 border-t border-line pt-3 text-[12px] text-muted">
        <summary className="focus-ring cursor-pointer font-semibold text-brand">Local testing guide</summary>
        <div className="mt-2 space-y-2 leading-5">
          <p>Check this backend with <code className="font-mono">python scripts/classroom_local_doctor.py</code>. It makes no database changes.</p>
          <p>For functional testing, use a disposable database or verified clone. Enable <code className="font-mono">KAKSHYA_CLASSROOM_ACCESS_ENABLED=1</code> and <code className="font-mono">KAKSHYA_CLASSROOM_LOBBY_ENABLED=1</code> in that server process after reviewed migrations.</p>
        </div>
      </details>}
    </div>}

    {!loading && selected && ready && <>
      {error && <div role="alert" className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft p-3 text-[13px] text-danger-strong"><AlertCircle size={16}/>{error}</div>}
      <div className="overflow-hidden rounded-panel border border-line bg-white">
        <div role="tablist" aria-label="Classroom settings" className="flex gap-6 border-b border-line px-5" onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          event.preventDefault()
          const next = view === 'shifts' ? 'access' : 'shifts'
          setView(next); setEditor('')
          document.getElementById(next === 'shifts' ? 'classroom-shifts-tab' : 'classroom-access-tab')?.focus()
        }}>
          <button type="button" role="tab" id="classroom-shifts-tab" tabIndex={view === 'shifts' ? 0 : -1} aria-selected={view === 'shifts'} aria-controls="classroom-shifts-panel"
            onClick={() => { setView('shifts'); setEditor('') }}
            className={'focus-ring -mb-px flex min-h-[52px] items-center gap-2 border-b-2 px-1 text-[14px] font-semibold ' + (view === 'shifts' ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink')}>
            <CalendarDays size={17}/> Shifts
          </button>
          <button type="button" role="tab" id="classroom-access-tab" tabIndex={view === 'access' ? 0 : -1} aria-selected={view === 'access'} aria-controls="classroom-access-panel"
            onClick={() => { setView('access'); setEditor('') }}
            className={'focus-ring -mb-px flex min-h-[52px] items-center gap-2 border-b-2 px-1 text-[14px] font-semibold ' + (view === 'access' ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink')}>
            <KeyRound size={17}/> Board access
          </button>
        </div>

        <div hidden={view !== 'shifts'} role="tabpanel" id="classroom-shifts-panel" aria-labelledby="classroom-shifts-tab" className="p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-xl bg-subtle p-4">
            <div>
              <p className="text-[13px] font-semibold text-ink">Teaching team</p>
              <p className="mt-1 text-[12px] text-muted">Any assigned teacher may open a shift. The teaching order is flexible.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {teachers.map((teacher) => <span key={teacher.id} className="rounded-lg border border-line bg-white px-3 py-2 text-[12px] font-medium text-ink">{teacher.name}</span>)}
                {!teachers.length && <span className="text-[12px] text-muted">No teachers assigned</span>}
              </div>
            </div>
            <button type="button" className={outline} onClick={onOpenClasses}>Manage teachers</button>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field label="Teaching date">
              <input type="date" value={date} className={input + ' max-w-[210px]'} onChange={(e) => { setDate(e.target.value); setShiftId(''); setEditor('') }}/>
            </Field>
            {dayShifts.length > 0 && <button className={button} type="button" disabled={Boolean(busy)} onClick={() => setEditor(editor === 'shift' ? '' : 'shift')}>
              <Plus size={15}/> New shift
            </button>}
          </div>
          {editor === 'shift' && <form onSubmit={addShift} className="mt-4 rounded-xl border border-line bg-subtle p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-[15px] font-semibold text-ink">New shift</h3>
              <button type="button" className="focus-ring rounded-lg p-2 text-muted" aria-label="Close shift form" onClick={() => setEditor('')}><X size={17}/></button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {[{ label: 'Morning', name: 'Morning shift', start: '06:30', end: '11:10' },
                { label: 'Afternoon', name: 'Day shift', start: '11:45', end: '17:15' }].map((preset) =>
                <button key={preset.label} type="button" className={outline + ' !min-h-9'} onClick={() => setShift({ label: preset.name, start: preset.start, end: preset.end })}>{preset.label}</button>)}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr]">
              <Field label="Name"><input className={input} required maxLength={80} value={shift.label} onChange={(e) => setShift({ ...shift, label: e.target.value })}/></Field>
              <Field label="From"><input className={input} type="time" required value={shift.start} onChange={(e) => setShift({ ...shift, start: e.target.value })}/></Field>
              <Field label="To"><input className={input} type="time" required value={shift.end} onChange={(e) => setShift({ ...shift, end: e.target.value })}/></Field>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button className={outline} type="button" onClick={() => setEditor('')}>Cancel</button>
              <button className={button} disabled={Boolean(busy)} type="submit">{busy === 'shift' ? 'Saving…' : 'Save shift'}</button>
            </div>
          </form>}

          {dayShifts.length ? <>
            <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Choose shift">
              {dayShifts.map((item) => <button type="button" key={item.id} aria-pressed={currentShift?.id === item.id}
                onClick={() => { setShiftId(item.id); setEditor('') }}
                className={'focus-ring rounded-lg border px-4 py-2 text-[13px] font-semibold ' + (currentShift?.id === item.id ? 'border-brand bg-brand-soft text-brand' : 'border-line text-muted hover:bg-subtle')}>
                {item.label}
              </button>)}
            </div>
            {currentShift && <div className="mt-4 rounded-xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-[15px] font-bold text-ink">{currentShift.label}</h3>
                  <p className="mt-1 text-[12px] text-muted">{nepalTime(currentShift.opens_at)} – {nepalTime(currentShift.closes_at)} · {currentShift.status}</p>
                </div>
                <span className="rounded-lg bg-brand-soft px-3 py-2 text-[12px] font-semibold text-brand">
                  {currentShift.status === 'planned' ? 'Ready for QR' : currentShift.status}
                </span>
              </div>
              <p className="mt-3 text-[12px] text-muted">The first available teacher scans the class board QR. Other assigned teachers may follow in any order.</p>
            </div>}
          </> : editor !== 'shift' && <div className="mt-6 flex flex-col items-center rounded-xl border border-dashed border-line bg-subtle px-4 py-9 text-center">
            <CalendarDays size={24} className="text-muted"/>
            <h3 className="mt-3 text-[15px] font-semibold text-ink">No shifts for this date</h3>
            <p className="mt-1 text-[13px] text-muted">Create a shift to enable QR opening for this class.</p>
            <button type="button" className={button + ' mt-4'} onClick={() => setEditor('shift')}><Plus size={15}/> Create shift</button>
          </div>}
        </div>

        <div hidden={view !== 'access'} role="tabpanel" id="classroom-access-panel" aria-labelledby="classroom-access-tab" className="space-y-5 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[16px] font-bold text-ink">Class sign-in</h3>
              <p className="mt-1 text-[12px] text-muted">Credentials appear once. Rotation ends existing board sessions.</p>
            </div>
            <button type="button" className={outline} disabled={Boolean(busy) || disabled} onClick={credential}>
              <LockKeyhole size={15}/>{busy === 'credential' ? 'Generating…' : 'Issue / rotate login'}
            </button>
          </div>
          <div className="border-t border-line pt-5">
            <h3 className="text-[16px] font-bold text-ink">Shared class PIN</h3>
            <p className="mt-2 text-[13px] text-muted">One PIN for this class per day, shared by authorized teachers. Coordinator issuance and teaching handoff are being built.</p>
            <p className="mt-2 text-[12px] text-muted">No PIN currently unlocks teaching sessions or personal files.</p>
          </div>
        </div>
      </div>
    </>}
    <SecretDialog secret={secret} onClose={() => setSecret(null)}/>
  </section>
}
