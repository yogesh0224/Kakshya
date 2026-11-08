import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, BookOpen, CalendarDays, Check, ChevronRight, Clock3, Copy,
  KeyRound, LockKeyhole, MonitorUp, Plus, RefreshCw, ShieldCheck,
  UsersRound, X, Loader2, AlertCircle,
} from 'lucide-react'
import {
  createClassPeriod, createClassShift, issueClassCredential, issueDailyTeacherPin,
  loadClassShifts, nepalDate, nepalIso, nepalTime, revokeDailyTeacherPin,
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
  if (!secret) return null
  const text = secret.type === 'pin'
    ? secret.value : `Class login: ${secret.name}\nPassword: ${secret.value}`
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch { setCopied(false) }
  }
  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0A1530]/65 p-4 backdrop-blur-sm" role="presentation">
    <section role="dialog" aria-modal="true" aria-labelledby="issued-secret-title" className="w-full max-w-[430px] rounded-[24px] border border-white/30 bg-white p-6 shadow-2xl sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#EDF3FF] text-brand"><KeyRound size={21}/></div>
        <button type="button" className="focus-ring rounded-lg p-2 text-muted hover:bg-subtle" aria-label="Close secret" onClick={onClose}><X size={19}/></button>
      </div>
      <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.15em] text-brand">One-time credential</p>
      <h2 id="issued-secret-title" className="mt-1 text-[21px] font-bold tracking-tight text-ink">
        {secret.type === 'pin' ? 'Today’s teacher PIN' : 'Classroom sign-in details'}
      </h2>
      <p className="mt-2 text-[13px] leading-6 text-muted">
        {secret.type === 'pin'
          ? 'For ' + secret.owner + ' · ' + secret.date + '. This code is only for their scheduled periods.'
          : 'Keep these details secure. Rotating the password invalidates existing class-board sessions.'}
      </p>
      {secret.type === 'credential' && <p className="mt-6 rounded-xl border border-line bg-[#F8FAFD] p-3 font-mono text-[12px] break-all text-[#344054]">{secret.name}</p>}
      <div className="mt-3 rounded-2xl border border-[#CFE0FE] bg-[#F3F7FF] px-5 py-5 text-center">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#60718C]">{secret.type === 'pin' ? '4-digit PIN' : 'Password'}</p>
        <p className={'mt-2 select-all break-all font-mono font-bold tracking-[0.07em] text-[#142650] ' + (secret.type === 'pin' ? 'text-[38px] tracking-[0.25em]' : 'text-[17px]')}>{secret.value}</p>
      </div>
      <p className="mt-4 text-[12px] leading-5 text-[#67572B]">
        {secret.type === 'pin'
          ? 'Private institution-channel delivery is not available yet. Share with the intended teacher privately, never in the group feed.'
          : 'This password is shown only now. Save it securely before closing.'}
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
  const [view, setView] = useState('timetable')
  const [secret, setSecret] = useState(null)
  const [editor, setEditor] = useState('')
  const [date, setDate] = useState(nepalDate)
  const [shift, setShift] = useState({ label: 'Morning shift', start: '06:30', end: '11:10' })
  const [period, setPeriod] = useState({ position: '', teacherId: '', subject: '', start: '', end: '' })
  const dayShifts = shifts.filter((item) => item.local_date === date)
  const currentShift = dayShifts.find((item) => item.id === shiftId) || dayShifts[0] || null
  const teachers = selected?.teachers || []
  const setupStep = !selected
    ? { title: 'Create your first class', detail: 'An institution class is the starting point for its timetable and portable board login.', action: 'Go to classes', target: 'classes' }
    : !teachers.length
      ? { title: 'Assign the teaching team', detail: 'Add at least one teacher to this class before preparing their periods.', action: 'Manage teachers', target: 'classes' }
      : !dayShifts.length
        ? { title: 'Create a teaching shift', detail: 'Choose the day and set the start and end times for this class.', action: 'Add a shift', target: 'shift' }
        : currentShift && !currentShift.periods?.length
          ? { title: 'Schedule the first period', detail: 'Assign the opening teacher and subject. The first teacher will approve the board QR.', action: 'Add first period', target: 'period' }
          : { title: 'Timetable ready for a board pilot', detail: 'Issue a class login and the assigned teachers’ daily PINs. PIN-based teaching access is still unavailable.', action: 'Open class board', target: 'board' }
  const periodCount = currentShift?.periods?.length || 0

  function goToNextStep() {
    if (setupStep.target === 'classes') { onOpenClasses?.(); return }
    if (setupStep.target === 'board') { window.open('/classroom', '_blank', 'noopener,noreferrer'); return }
    if (setupStep.target === 'shift') {
      setView('timetable')
      setEditor('shift')
      document.getElementById('classroom-shift-setup')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    if (setupStep.target === 'period') {
      setView('timetable')
      setEditor('period')
      setPeriod((prev) => ({ ...prev, position: String(periodCount + 1) }))
      document.getElementById('classroom-shift-setup')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  useEffect(() => {
    if (!selected?.id || !orgId) {
      setShifts([]); setShiftId(''); return undefined
    }
    let alive = true
    setLoading(true); setAvailability('loading'); setError(''); setShifts([]); setShiftId(''); setEditor('')
    loadClassShifts(orgId, selected.id).then((result) => {
      if (!alive) return
      setLoading(false)
      setDisabled(!result.ok && result.kind === 'disabled')
      setAvailability(result.ok ? 'ready' : result.kind || 'error')
      if (!result.ok) { setError(result.error); return }
      const next = result.data?.shifts || []
      setShifts(next)
      setShiftId(next.find((s) => s.local_date === date)?.id || next[0]?.id || '')
    })
    return () => { alive = false }
  }, [orgId, selected?.id])

  async function refresh(prefer) {
    if (!selected) return
    const result = await loadClassShifts(orgId, selected.id)
    if (!result.ok) {
      setAvailability(result.kind || 'error')
      setDisabled(result.kind === 'disabled')
      setError(result.error)
      return
    }
    const next = result.data?.shifts || []
    setShifts(next)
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
    if (key !== 'credential' && key !== 'pin' && key !== 'revoke') await refresh(preferShift?.(result.data))
    return result.data
  }
  async function credential() {
    if (!selected || !window.confirm('Issue a new class password? If this class already has one, its current board sessions will be invalidated.')) return
    const issued = await act('credential', () => issueClassCredential(orgId, selected.id))
    if (issued) setSecret({ type: 'credential', name: issued.login_name, value: issued.password })
  }
  async function pinFor(teacher) {
    const issued = await act('pin', () => issueDailyTeacherPin(orgId, teacher.id, date))
    if (issued) setSecret({ type: 'pin', owner: teacher.name, date, value: issued.pin })
  }
  async function revokeFor(teacher) {
    if (!window.confirm('Revoke ' + teacher.name + '’s PIN for ' + date + '? It will no longer unlock authorized periods.')) return
    await act('revoke', () => revokeDailyTeacherPin(orgId, teacher.id, date), 'PIN revoked for ' + teacher.name + '.')
  }
  async function addShift(event) {
    event.preventDefault()
    if (!selected) return
    const made = await act('shift', () => createClassShift(orgId, selected.id, {
      label: shift.label, local_date: date,
      opens_at: nepalIso(date, shift.start), closes_at: nepalIso(date, shift.end),
      timezone_name: 'Asia/Kathmandu',
    }), 'Shift added. Allocate teaching periods below.', (value) => value?.id)
    if (made) setEditor('')
  }
  async function addPeriod(event) {
    event.preventDefault()
    if (!currentShift || !selected) return
    const day = currentShift.local_date
    const made = await act('period', () => createClassPeriod(orgId, selected.id, currentShift.id, {
      position: Number(period.position), teacher_id: period.teacherId,
      subject: period.subject.trim(),
      starts_at: nepalIso(day, period.start),
      ends_at: nepalIso(day, period.end),
    }), 'Period added to ' + currentShift.label + '.')
    if (made) { setEditor(''); setPeriod({ position: '', teacherId: '', subject: '', start: '', end: '' }) }
  }

  return <section className="mt-5" aria-label="Classroom operations">
    <div className="overflow-hidden rounded-[22px] border border-[#D8E4F4] bg-gradient-to-r from-[#F4F8FF] via-white to-white p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#CCDAF3] bg-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#315BA3]"><MonitorUp size={13}/> Classroom operations</span>
          <h2 className="mt-4 text-[23px] font-bold tracking-[-0.045em] text-[#142650] sm:text-[27px]">One class. Every teaching period.</h2>
          <p className="mt-2 text-[13px] leading-6 text-[#60718C]">Set up the board login, arrange a shift and issue teachers’ daily PINs. The room or board never needs registration.</p>
        </div>
        <Link to="/classroom" target="_blank" rel="noopener noreferrer" className={outline}><MonitorUp size={17}/> Open class board <ArrowRight size={15}/></Link>
      </div>
    </div>

    {error && <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-[#F3C5C4] bg-[#FFF6F5] p-3.5 text-[12px] text-[#9A2727]"><AlertCircle size={16} className="shrink-0"/>{error}</div>}
    {notice && <p role="status" className="mt-4 flex items-center gap-2 text-[12px] font-semibold text-[#167448]"><Check size={16}/>{notice}</p>}
    {disabled && <p className="mt-2 text-[12px] leading-5 text-muted">To use these controls in development, enable both Kakshya classroom-access backend flags and run the reviewed migrations in a dedicated development database. The UI cannot override a disabled API.</p>}

    <div className="mt-4 flex flex-col gap-4 rounded-[18px] border border-[#D5E2F5] bg-white p-4 shadow-[0_8px_25px_rgba(26,70,126,0.035)] sm:flex-row sm:items-center sm:justify-between sm:p-5" role="region" aria-label="Recommended next step">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-[#EBF2FF] text-[#155EEF]"><ChevronRight size={21}/></span>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#597CA9]">Suggested next step · {date}</p>
          <h3 className="mt-1 text-[16px] font-bold tracking-tight text-[#182D4A]">{setupStep.title}</h3>
          <p className="mt-1 max-w-[600px] text-[12px] leading-5 text-[#61758E]">{loading ? 'Checking the current class timetable…' : setupStep.detail}</p>
        </div>
      </div>
      <button type="button" onClick={goToNextStep} disabled={Boolean(busy) || loading || (disabled && setupStep.target !== 'classes' && setupStep.target !== 'board')}
        className={button + ' w-full shrink-0 sm:w-auto'}>{setupStep.action} <ArrowRight size={16}/></button>
    </div>

    <div className="mt-5 grid items-start gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="overflow-hidden rounded-[18px] border border-line bg-white" aria-label="Choose a class">
        <div className="border-b border-line px-4 py-4">
          <div className="flex items-center justify-between gap-3"><h3 className="text-[13px] font-bold text-ink">Institution classes</h3><span className="text-[11px] font-medium text-muted">{classes.length}</span></div>
          <p className="mt-1 text-[11px] text-muted">Choose a class to configure</p>
        </div>
        <nav className="max-h-[440px] space-y-1 overflow-y-auto p-2">
          {classes.map((item) => <button type="button" key={item.id} onClick={() => { setClassId(item.id); setNotice(''); setSecret(null) }}
            aria-current={selected?.id === item.id ? 'true' : undefined}
            className={'focus-ring flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors ' +
              (selected?.id === item.id ? 'bg-[#EBF2FF] text-[#1B4FA0]' : 'text-[#475467] hover:bg-[#F7F9FC]')}>
            <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[12px] font-bold ' + (selected?.id === item.id ? 'bg-white text-brand' : 'bg-[#F2F5FA] text-[#526175]')}>{item.name?.slice(0, 1)?.toUpperCase() || 'C'}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[12px] font-bold">{item.name}</span><span className="mt-0.5 block truncate text-[11px] opacity-70">{item.teachers.length} teachers assigned</span></span>
            {selected?.id === item.id && <ChevronRight size={15} aria-hidden="true"/>}
          </button>)}
          {!classes.length && <p className="px-3 py-5 text-[12px] text-muted">No institution classes yet.</p>}
        </nav>
        <div className="border-t border-line p-3">
          <button type="button" onClick={onOpenClasses} className="focus-ring flex min-h-9 w-full items-center justify-between rounded-lg px-2 text-[12px] font-semibold text-brand hover:bg-brand-soft"><span>Manage classes & teachers</span><ArrowRight size={15}/></button>
        </div>
      </aside>

      <div className="min-w-0 space-y-4">
        {!selected ? <div className="rounded-[18px] border border-line bg-white p-8 text-center text-[13px] text-muted">Create a class in the Classes section first.</div> : <>
          <div className="rounded-[18px] border border-line bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-[11px] font-bold uppercase tracking-[0.13em] text-muted">Selected classroom</p><h3 className="mt-1 text-[20px] font-bold tracking-[-0.03em] text-ink">{selected.name}</h3><p className="mt-1 text-[12px] text-muted">{teachers.length} assigned teachers · {selected.status}</p></div>
              <button type="button" onClick={credential} disabled={Boolean(busy) || loading || disabled} className={outline}><LockKeyhole size={16}/> {busy === 'credential' ? 'Generating…' : 'Issue / rotate class login'}</button>
            </div>
            <div className="mt-5 flex items-start gap-3 rounded-xl border border-[#E5EBF4] bg-[#F8FAFD] px-4 py-3">
              <ShieldCheck size={19} className="mt-0.5 shrink-0 text-[#4570B3]"/>
              <div><p className="text-[12px] font-semibold text-ink">Private class identity</p><p className="mt-0.5 text-[11px] leading-5 text-muted">The class password is issued once and cannot be recovered here. Generating it again rotates the password. Teachers continue to use their personal Kakshya accounts.</p></div>
            </div>
          </div>

          <div id="classroom-shift-setup" className="scroll-mt-24 rounded-[18px] border border-line bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h3 className="flex items-center gap-2 text-[16px] font-bold text-ink"><CalendarDays size={18} className="text-brand"/> Class shifts & timetable</h3><p className="mt-1 text-[12px] text-muted">Each shift has its own ordered teaching periods.</p></div>
              <button type="button" onClick={() => void refresh()} disabled={Boolean(busy) || loading || disabled} className={outline} aria-label="Refresh shifts"><RefreshCw size={15}/>{loading ? 'Loading…' : 'Refresh'}</button>
            </div>
            <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
              <Field label="Teaching date (Nepal time)"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input + ' max-w-[210px]'}/></Field>
              <button type="button" disabled={Boolean(busy) || disabled} className={button} onClick={() => setEditor(editor === 'shift' ? '' : 'shift')}><Plus size={15}/> New shift</button>
            </div>

            {editor === 'shift' && <form onSubmit={addShift} className="mt-4 rounded-2xl border border-[#C9D9F7] bg-[#F5F8FE] p-4">
              <div className="flex items-center justify-between"><h4 className="text-[13px] font-bold">Add a shift</h4><button type="button" onClick={() => setEditor('')} aria-label="Close shift form"><X size={16}/></button></div>
              <div className="mt-3 flex flex-wrap gap-2">
                {[{ label: 'Morning preset', name: 'Morning shift', start: '06:30', end: '11:10' }, { label: 'Day preset', name: 'Day shift', start: '11:45', end: '17:15' }].map((preset) =>
                  <button key={preset.label} type="button" className="focus-ring rounded-lg border border-[#CCDAF2] bg-white px-3 py-2 text-[11px] font-semibold text-[#48648E] hover:border-brand" onClick={() => setShift({ label: preset.name, start: preset.start, end: preset.end })}>{preset.label}</button>)}
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr]">
                <Field label="Shift name"><input className={input} value={shift.label} onChange={(e) => setShift({ ...shift, label: e.target.value })} maxLength={80} required /></Field>
                <Field label="Starts"><input className={input} type="time" value={shift.start} onChange={(e) => setShift({ ...shift, start: e.target.value })} required /></Field>
                <Field label="Ends"><input className={input} type="time" value={shift.end} onChange={(e) => setShift({ ...shift, end: e.target.value })} required /></Field>
              </div>
              <p className="mt-2 text-[11px] text-muted">Times use Nepal Standard Time (UTC+05:45). No overlapping shifts in this class.</p>
              <div className="mt-4 flex justify-end"><button className={button} type="submit" disabled={Boolean(busy)}>{busy === 'shift' ? <Loader2 className="animate-spin" size={16}/> : <Check size={16}/>} Save shift</button></div>
            </form>}

            <div className="mt-5">
              {loading ? <p role="status" className="flex items-center gap-2 py-8 text-[12px] text-muted"><Loader2 size={16} className="animate-spin"/> Loading class timetable…</p> : dayShifts.length ? <>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Choose shift">
                  {dayShifts.map((item) => <button type="button" key={item.id} onClick={() => { setShiftId(item.id); setEditor('') }}
                    aria-pressed={currentShift?.id === item.id}
                    className={'focus-ring rounded-xl border px-3.5 py-2.5 text-left transition-colors ' + (currentShift?.id === item.id ? 'border-[#94B9F5] bg-[#ECF3FF] text-[#174A9B]' : 'border-line bg-white text-[#526175] hover:bg-subtle')}>
                    <span className="block text-[12px] font-bold">{item.label}</span>
                    <span className="mt-0.5 block text-[10px]">{item.local_date} · {item.status}</span>
                  </button>)}
                </div>
                {currentShift && <div className="mt-4 rounded-xl border border-[#E5EBF4]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                    <div><p className="text-[12px] font-bold">{currentShift.label} · {currentShift.local_date}</p><p className="mt-0.5 text-[11px] text-muted">{nepalTime(currentShift.opens_at)} – {nepalTime(currentShift.closes_at)} · {currentShift.status}</p></div>
                    <button type="button" className={outline} disabled={Boolean(busy) || disabled || currentShift.status !== 'planned'} onClick={() => { setEditor(editor === 'period' ? '' : 'period'); setPeriod((prev) => ({ ...prev, position: String((currentShift.periods?.length || 0) + 1) })) }}><Plus size={14}/> Add period</button>
                  </div>
                  {editor === 'period' && <form onSubmit={addPeriod} className="border-b border-line bg-[#F8FAFD] p-4">
                    <div className="grid gap-3 sm:grid-cols-[80px_minmax(0,1fr)]">
                      <Field label="Period #"><input type="number" min="1" max="30" required className={input} value={period.position} onChange={(e) => setPeriod({ ...period, position: e.target.value })}/></Field>
                      <Field label="Teacher"><select className={input} required value={period.teacherId} onChange={(e) => setPeriod({ ...period, teacherId: e.target.value })}><option value="">Choose assigned teacher</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr]">
                      <Field label="Subject"><input required maxLength={180} className={input} placeholder="e.g. Business Studies" value={period.subject} onChange={(e) => setPeriod({ ...period, subject: e.target.value })}/></Field>
                      <Field label="From"><input type="time" required className={input} value={period.start} onChange={(e) => setPeriod({ ...period, start: e.target.value })}/></Field>
                      <Field label="To"><input type="time" required className={input} value={period.end} onChange={(e) => setPeriod({ ...period, end: e.target.value })}/></Field>
                    </div>
                    {!teachers.length && <p className="mt-2 text-[11px] text-[#9A5727]">Assign a teacher to this class first.</p>}
                    <div className="mt-4 flex justify-end gap-2"><button className={outline} type="button" onClick={() => setEditor('')}>Cancel</button><button disabled={Boolean(busy) || !teachers.length} className={button} type="submit">Save period</button></div>
                  </form>}
                  {currentShift.periods?.length ? <ol className="divide-y divide-line">
                    {currentShift.periods.map((item) => <li key={item.id} className="flex items-center gap-3 px-4 py-3.5">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#F2F6FC] font-mono text-[12px] font-bold text-[#65748A]">{String(item.position).padStart(2, '0')}</span>
                      <div className="min-w-0 flex-1"><p className="truncate text-[12px] font-bold text-ink">{item.subject}</p><p className="mt-0.5 truncate text-[11px] text-muted">{item.teacher_name}</p></div>
                      <div className="shrink-0 text-right"><p className="text-[11px] font-semibold text-[#475467]">{nepalTime(item.effective_start_at)}</p><p className="mt-0.5 text-[11px] text-muted">{nepalTime(item.effective_end_at)}</p></div>
                    </li>)}
                  </ol> : <div className="px-5 py-7 text-center"><BookOpen className="mx-auto text-[#91A4C1]" size={22}/><p className="mt-2 text-[12px] font-semibold">No periods allocated yet</p><p className="mt-1 text-[11px] text-muted">Add the first teacher’s period to prepare QR activation.</p></div>}
                </div>}
              </> : <div className="rounded-xl border border-dashed border-[#D7E1F0] bg-[#FBFCFF] px-5 py-9 text-center"><CalendarDays size={23} className="mx-auto text-[#91A4C1]"/><p className="mt-3 text-[13px] font-bold text-ink">Start with a shift</p><p className="mt-1 text-[12px] text-muted">No shifts are scheduled for {date}. Morning and day classes remain independent even on one board.</p></div>}
            </div>
          </div>

          <div className="rounded-[18px] border border-line bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="flex items-center gap-2 text-[16px] font-bold"><KeyRound size={18} className="text-brand"/> Teacher PINs</h3><p className="mt-1 text-[12px] leading-5 text-muted">One four-digit PIN per teacher, per institution, per day. The same PIN works for separately authorized class periods.</p></div><span className="rounded-lg bg-[#F0F5FF] px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#345A92]">{date}</span></div>
            {teachers.length ? <div className="mt-4 divide-y divide-line">
              {teachers.map((teacher) => <div key={teacher.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#EEF3FB] text-[12px] font-bold text-[#45648E]">{teacher.name?.slice(0,1) || 'T'}</span><div><p className="text-[12px] font-bold text-ink">{teacher.name}</p><p className="mt-0.5 text-[11px] text-muted">Assigned teacher</p></div></div>
                <div className="flex gap-2"><button type="button" className={outline + ' !min-h-9 !px-3'} disabled={Boolean(busy) || disabled} onClick={() => revokeFor(teacher)} aria-label={'Revoke daily PIN for ' + teacher.name}>Revoke</button><button type="button" className={button + ' !min-h-9 !px-3'} disabled={Boolean(busy) || disabled} onClick={() => pinFor(teacher)}><KeyRound size={14}/> Issue / rotate</button></div>
              </div>)}
            </div> : <div className="mt-4 flex items-center gap-3 rounded-xl bg-[#F8FAFD] p-4 text-[12px] text-muted"><UsersRound size={18}/> Assign teachers in Classes before issuing PINs.</div>}
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-[#F8FAFD] px-3 py-3 text-[11px] leading-5 text-muted"><ShieldCheck size={16} className="mt-0.5 shrink-0"/> PINs are secondary unlock codes, not personal passwords. Private in-app delivery and teaching unlock are still being built.</div>
          </div>
        </>}
      </div>
    </div>
    <SecretDialog secret={secret} onClose={() => setSecret(null)}/>
  </section>
}
