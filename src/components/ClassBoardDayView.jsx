import { CalendarDays, CheckCircle2, Clock3, LockKeyhole, Monitor, Users } from 'lucide-react'
import SharedBoardTeachingDesk from './SharedBoardTeachingDesk'
import { validTeacherPin, classroomCredentialError } from '../lib/classroomPairingCode'
import { QRCodeSVG } from 'qrcode.react'

const primary = 'focus-ring inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-brand px-6 text-[15px] font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50'
const secondary = 'focus-ring inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[14px] font-semibold text-ink hover:bg-subtle disabled:opacity-50'
const title = (shift) => shift.class_name || 'Assigned class'

// Older timetables inherited this default even for afternoon lessons.
const blockLabel = shift => shift.label === 'Morning classes' ? 'Class hours' : shift.label

function ShiftHeading({ shift, timeLabel, compact = false }) {
  return <div>
    <p className="text-[12px] font-semibold text-muted">{blockLabel(shift)} · {timeLabel(shift.opens_at)} – {timeLabel(shift.closes_at)}</p>
    <h2 className={(compact ? 'mt-1 text-[23px]' : 'mt-2 text-[30px]') + ' break-words font-bold tracking-tight text-ink'}>{title(shift)}</h2>
    {shift.class_subject && <p className="mt-1 text-[14px] text-muted">{shift.class_subject}</p>}
  </div>
}

export default function ClassBoardDayView({
  view, busy, teacherEntry, setTeacherEntry, beginTeacher, finishTeacher, onFinishPending,
  getChallenge, chooseShift, clearChoice, timeLabel,
  openingChallenge = null, openingQrLink = '', openingRemaining = 0,
  openingQrNotice = '', assignedClasses = [],
  error = '', offline = false,
}) {
  const shift = view.shift
  const canChange = view.selectedFromMany === true

  if (view.mode === 'teaching') return <SharedBoardTeachingDesk
    key={shift.id + ':' + shift.current_teacher_id + ':' + shift.teaching_started_at}
    shift={shift} busy={busy} onFinish={finishTeacher} onFinishPending={onFinishPending}
    error={error} offline={offline}
  />

  if (busy === 'teacher-start') return <section role="status" className="mx-auto max-w-[720px] rounded-2xl border border-line bg-surface p-8 text-center">
    <LockKeyhole size={36} className="mx-auto text-brand"/>
    <h2 className="mt-4 text-[26px] font-bold text-ink">Checking your teaching session</h2>
    <p className="mt-2 text-[15px] text-muted">The board is verifying your PIN and current classroom status.</p>
  </section>

  if (offline) return <section role="status" className="mx-auto max-w-[760px] rounded-2xl border border-line bg-surface p-8 text-center">
    <Monitor size={40} className="mx-auto text-muted"/>
    <h2 className="mt-4 text-[28px] font-bold text-ink">Waiting for connection</h2>
    <p className="mt-3 text-[16px] text-muted">The board updates automatically when classroom status is verified. No new lesson can start while disconnected.</p>
  </section>

  if (view.mode === 'choose') return <section aria-label="Choose today's class" className="mx-auto max-w-[760px] rounded-2xl border border-line bg-surface p-5 sm:p-8">
    <p className="text-[12px] font-semibold text-brand">Room board</p>
    <h2 className="mt-1 text-[27px] font-bold text-ink">Which class is here now?</h2>
    <p className="mt-2 text-[14px] text-muted">Choose the class shown on your classroom timetable.</p>
    <div className="mt-6 grid gap-3">
      {view.options.map((item) => <button key={item.id} type="button" disabled={Boolean(busy)} onClick={() => chooseShift(item.id)}
        className="focus-ring flex min-h-[76px] items-center justify-between gap-3 rounded-xl border border-line bg-white p-4 text-left hover:border-brand hover:bg-brand-soft">
        <span>
          <strong className="block text-[18px] text-ink">{title(item)}</strong>
          <span className="mt-1 block text-[13px] text-muted">{blockLabel(item)} · {timeLabel(item.opens_at)} – {timeLabel(item.closes_at)}</span>
        </span>
        <span className="text-[13px] font-semibold text-brand">Select</span>
      </button>)}
    </div>
  </section>

  if (view.mode === 'handoff') {
    const roster = shift.teachers || []
    const remaining = roster.filter((teacher) =>
      teacher.can_start_now === true ||
      (teacher.can_start_now === undefined &&
        !teacher.used_today && teacher.available_now !== false))
    const finished = roster.filter((teacher) => teacher.used_today)
    const upcoming = roster.filter((teacher) =>
      teacher.available_now === false && teacher.can_start_now !== true &&
      (teacher.upcoming_today === true ||
        (teacher.upcoming_today === undefined && !teacher.used_today)))
    const unavailable = Math.max(0, Number(shift.unavailable_teacher_count) || 0)
    const selected = remaining.find((teacher) => teacher.id === teacherEntry.teacherId && teacherEntry.shiftId === shift.id)
    return <section className="mx-auto max-w-[820px] rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-7" aria-label="Next teacher">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <ShiftHeading shift={shift} timeLabel={timeLabel} compact/>
        {canChange && <button type="button" disabled={Boolean(busy)} className={secondary} onClick={clearChoice}>Change class</button>}
      </div>
      {remaining.length ? <>
      <div className="mt-5 flex items-center gap-3 border-t border-line pt-5">
        <Users size={21} className="text-brand"/>
        <h3 className="text-[26px] font-bold text-ink">{selected ? 'Enter your daily PIN' : 'Choose your name'}</h3>
      </div>
        {!selected && <p className="mt-1 text-[13px] text-muted">{shift.status === 'planned' && shift.pin_open_ready
          ? 'This room was verified earlier today. No new QR is needed.'
          : 'Select your name, then enter your daily PIN.'}</p>}
        {!selected && <div className={'mt-5 grid gap-3 ' + (remaining.length > 1 ? 'sm:grid-cols-2' : '')}>
          {remaining.map((teacher) => {
            const available = teacher.pin_issued === true
            const active = selected?.id === teacher.id
            return <button key={teacher.id} type="button" disabled={!available || Boolean(busy)}
              aria-pressed={active}
              onClick={() => setTeacherEntry({ shiftId: shift.id, teacherId: teacher.id, pin: '' })}
              className={'focus-ring min-h-[72px] rounded-xl border p-4 text-left transition-colors ' +
                (active ? 'border-brand bg-brand-soft ring-1 ring-brand' :
                  available ? 'border-line bg-white hover:border-brand' : 'border-line bg-subtle opacity-70')}>
              <strong className="block text-[17px] text-ink">{teacher.name}</strong>
              {Array.isArray(teacher.subjects) && teacher.subjects.length > 0 &&
                <span className="mt-1 block text-[13px] text-muted">{teacher.subjects.join(' · ')}</span>}
              {!available && <span className="mt-2 block text-[12px] font-medium text-muted">PIN needed · Open institution Home on your phone</span>}
            </button>
          })}
        </div>}
        {selected && <form onSubmit={(event) => beginTeacher(event, shift)}
          className="mt-6 rounded-xl border border-line bg-[#F8FAFE] p-4 sm:p-6">
          <label htmlFor="board-teacher-pin" className="block text-[15px] font-semibold text-ink">
            {selected.name} · Enter your PIN
          </label>
          <div className="mt-3 grid max-w-[360px] gap-3 mx-auto">
            <input id="board-teacher-pin" type="password" inputMode="numeric" pattern="[0-9]{4}"
              autoComplete="off" autoFocus required disabled={Boolean(busy) || shift.pin_locked} aria-label="Your four-digit daily PIN"
              className="focus-ring min-h-[56px] w-full rounded-xl border border-line bg-white px-4 text-center font-mono text-[24px] tracking-[0.35em] text-ink"
              value={teacherEntry.pin} onChange={(event) => setTeacherEntry((old) => ({
                ...old, pin: event.target.value,
              }))}/>
            {classroomCredentialError(teacherEntry.pin, 'pin') && <p role="status" className="text-[12px] text-danger-strong">{classroomCredentialError(teacherEntry.pin, 'pin')}</p>}
            <div className="grid grid-cols-3 gap-2" aria-label="PIN keypad">
              {['1','2','3','4','5','6','7','8','9','Clear','0','Delete'].map(key => <button key={key} type="button" disabled={Boolean(busy) || shift.pin_locked || (/^[0-9]$/.test(key) && teacherEntry.pin.length >= 4)}
                aria-label={key === 'Delete' ? 'Delete last PIN digit' : key === 'Clear' ? 'Clear PIN' : key}
                onClick={() => setTeacherEntry(old => ({ ...old, pin: key === 'Clear' ? '' : key === 'Delete' ? old.pin.slice(0,-1) : (old.pin.length < 4 ? old.pin+key : old.pin) }))}
                className="focus-ring min-h-[58px] rounded-xl border border-line bg-white text-[20px] font-semibold text-ink hover:bg-subtle disabled:opacity-50">{key}</button>)}
            </div>
            <button type="submit" disabled={Boolean(busy) || shift.pin_locked || !validTeacherPin(teacherEntry.pin)}
              className={primary}><LockKeyhole size={18}/>{busy === 'teacher-start' ? 'Checking…' : 'Start teaching'}</button>
          </div>
          <button type="button" className={secondary + ' mt-3 w-full'} disabled={Boolean(busy)} onClick={() => setTeacherEntry({shiftId:'',teacherId:'',pin:''})}>Cancel PIN entry</button>
          {shift.pin_locked && <p role="alert" className="mt-3 text-[13px] text-danger-strong">Too many attempts. PIN entry is temporarily locked.</p>}
        </form>}
        {shift.pin_locked && !selected && <p role="alert" className="mt-4 text-[13px] text-danger-strong">PIN entry is temporarily locked.</p>}
      </> : <div role="status" className="mt-5 flex items-start gap-4 border-t border-line pt-5 text-[15px] text-muted">
        <span className="rounded-xl bg-brand-soft p-3 text-brand"><Clock3 size={24} aria-hidden="true"/></span>
        <div className="min-w-0">
        <h3 className="text-xl font-bold tracking-tight text-ink">
          {upcoming.length ? 'Waiting for the next lesson'
            : 'No teachers remaining for this shift'}
        </h3>
        <p className="mt-2">
          {upcoming.length ? 'Your name will appear here when you can start. Then enter your daily PIN.'
            : finished.length > 0
              ? 'All scheduled lessons for the available teachers have finished.'
              : 'There are no currently eligible teachers assigned to this class.'}
        </p>
        {unavailable > 0 && <p className="mt-2">
          {unavailable} other assigned teacher{unavailable === 1 ? ' is' : 's are'} not
          authorized for classroom teaching yet. The coordinator can review
          their access in Institutions → Classrooms → Teacher access.
        </p>}
        {unavailable === 0 && finished.length > 0 && !upcoming.length && <p className="mt-2">
          A teacher can return later only when another lesson is scheduled for them.
          Each new teaching turn requires a fresh PIN check and saved Class Memory.
        </p>}
        </div>
      </div>}
      {finished.length > 0 && <div className="mt-5 flex items-center gap-2 text-[13px] text-muted">
        <CheckCircle2 size={17}/> {finished.length} teacher{finished.length === 1 ? '' : 's'} finished
      </div>}
      {remaining.length > 0 && <details className="mt-4 text-[13px] text-muted">
        <summary className="focus-ring w-fit cursor-pointer rounded py-1 font-medium">What does my PIN unlock?</summary>
        <p className="mt-1">Your daily PIN grants this teaching turn access only to your own files attached to this class. It does not sign your personal account into the public board.</p>
      </details>}
    </section>
  }

  if (view.mode === 'await-coordinator') return <section className="mx-auto max-w-[760px] rounded-2xl border border-line bg-surface p-6 text-center sm:p-10" aria-label="Waiting for coordinator to launch class">
    <Clock3 className="mx-auto text-brand" size={34}/>
    <p className="mt-5 text-[12px] font-semibold text-brand">Scheduled for this room</p>
    <h2 className="mt-2 text-[28px] font-bold text-ink">{title(shift)}</h2>
    <p className="mt-2 text-[14px] text-muted">{blockLabel(shift)} · {timeLabel(shift.opens_at)} – {timeLabel(shift.closes_at)}</p>
    <h3 className="mt-6 text-[20px] font-semibold text-ink">Waiting for today's launch</h3>
    <p className="mt-2 text-[14px] text-muted">Ask the coordinator to prepare this opening from Classrooms → Today.</p>
    <p className="mt-2 text-[13px] text-muted">The board updates automatically. No teacher setup is needed here.</p>
    {canChange && <button type="button" disabled={Boolean(busy)} onClick={clearChoice} className={secondary + ' mt-5'}>Choose another class</button>}
  </section>

  if (view.mode === 'opening') return <section className="mx-auto max-w-[760px] rounded-2xl border border-line bg-surface p-6 text-center sm:p-10">
    <Monitor className="mx-auto text-brand" size={32}/>
    <p className="mt-5 text-[12px] font-semibold text-brand">Class ready for teacher approval</p>
    <h2 className="mt-2 text-[29px] font-bold text-ink">{title(shift)}</h2>
    {shift.class_subject && <p className="mt-1 text-[15px] text-muted">{shift.class_subject}</p>}
    <p className="mt-2 text-[14px] text-muted">{blockLabel(shift)} · {timeLabel(shift.opens_at)} – {timeLabel(shift.closes_at)}</p>
    {openingChallenge?.shiftId === shift.id && openingRemaining > 0 ? <div
      role="region" aria-label="Class opening QR and manual code"
      className="mx-auto mt-6 max-w-[460px] space-y-4 rounded-2xl border border-brand/20 bg-subtle p-5">
      <p className="text-[14px] font-semibold text-ink">1. Assigned teacher: approve this class opening</p>
      {openingQrLink && <div className="inline-flex rounded-xl border border-line bg-white p-3">
        <QRCodeSVG value={openingQrLink} size={256} marginSize={4} level="M"
          title="Scan to approve class opening"/>
      </div>}
      {openingChallenge.manual_code && <div className="rounded-xl bg-white px-3 py-3">
        <p className="text-[12px] text-muted">No camera? Use this code on your signed-in teacher device:</p>
        <p className="mt-2 select-all break-all font-mono text-[22px] font-bold tracking-[0.1em] text-ink"
          aria-label="Manual class opening code">{openingChallenge.manual_code}</p>
      </div>}
      <p className="text-[12px] text-muted">Expires in {openingRemaining} seconds. The code is only for opening the class; each teacher still uses their own daily PIN to teach.</p>
      {openingQrNotice && <p role="status" className="rounded-lg bg-attention-soft p-2 text-[12px] text-attention-strong">{openingQrNotice}</p>}
      <button type="button" className={secondary} disabled={Boolean(busy)}
        onClick={() => getChallenge(shift)}>New QR / code</button>
    </div> : <div className="mt-7">
      <p role="status" className="text-[14px] font-medium text-muted">Preparing the class opening QR and code…</p>
      <button type="button" className={secondary + ' mt-3'} disabled={Boolean(busy)}
        onClick={() => getChallenge(shift)}>{busy === 'qr' ? 'Preparing…' : 'Retry opening code'}</button>
    </div>}
    <p className="mt-4 text-[13px] text-muted">2. After a teacher approves the opening from their own account, this board shows all assigned teachers. The teacher taking the lesson selects their name and enters today's four-digit PIN.</p>
    {canChange && <button type="button" disabled={Boolean(busy)} onClick={clearChoice} className={secondary + ' mt-5'}>Change class</button>}
  </section>

  if (view.mode === 'transfer') return <section className="mx-auto max-w-[760px] rounded-2xl border border-line bg-surface p-6 text-center sm:p-10" aria-label="Move opened shift to this board">
    <Monitor className="mx-auto text-brand" size={32}/>
    <p className="mt-5 text-[12px] font-semibold text-brand">Class is ready to move</p>
    <h2 className="mt-2 text-[27px] font-bold text-ink">{title(shift)}</h2>
    <p className="mt-2 text-[14px] text-muted">
      This shift was opened on a previous board session. No active teaching lesson was detected, so an assigned teacher can approve using this board instead.
    </p>
    <p className="mt-2 text-[13px] text-muted">{blockLabel(shift)} · {timeLabel(shift.opens_at)} – {timeLabel(shift.closes_at)}</p>
    <button type="button" onClick={() => getChallenge(shift)} disabled={Boolean(busy)}
      className={primary + ' mt-6 w-full max-w-[370px]'}>
      {busy === 'qr' ? 'Preparing approval…' : 'Move opening to this board'}
    </button>
    <p className="mt-3 text-[12px] text-muted">
      The teacher must approve the new QR or manual code in their personal account. Their four-digit daily PIN is entered only after the move is approved.
    </p>
    {canChange && <button type="button" disabled={Boolean(busy)} onClick={clearChoice} className={secondary + ' mt-5'}>Choose another class</button>}
  </section>

  if (view.mode === 'blocked') return <div className="mx-auto max-w-[720px] rounded-2xl border border-line bg-surface p-8 text-center">
    <LockKeyhole size={30} className="mx-auto text-muted"/>
    <h2 className="mt-3 text-[21px] font-bold text-ink">This shift needs board recovery</h2>
    <p className="mt-2 text-[14px] text-muted">The shift is bound to a different board session, or a teaching lesson has not been finalized. This does not necessarily mean another class is running.</p>
    <p className="mt-3 text-[13px] text-muted">If teaching was interrupted, the original teacher must recover their saved Class Memory from their personal Institution Home. Otherwise, ask the coordinator to check the shift before starting a new one.</p>
  </div>

  if (view.mode === 'waiting') return <div className="mx-auto max-w-[720px] rounded-2xl border border-line bg-surface p-8 text-center">
    <Clock3 className="mx-auto text-brand" size={30}/>
    <h2 className="mt-3 text-[23px] font-bold text-ink">Next class: {title(shift)}</h2>
    <p className="mt-2 text-[14px] text-muted">{blockLabel(shift)} begins at {timeLabel(shift.opens_at)}.</p>
    <p className="mt-3 text-[15px] text-muted">Wait until the opening window. The board will show the next action automatically.</p>
  </div>

  if (view.mode === 'finished') return <div className="mx-auto max-w-[720px] rounded-2xl border border-line bg-surface p-8 text-center">
    <Clock3 size={30} className="mx-auto text-muted"/>
    <h2 className="mt-3 text-[22px] font-bold text-ink">Today's teaching hours have ended</h2>
    <p className="mt-2 text-[14px] text-muted">{title(shift)} · {blockLabel(shift)} ended at {timeLabel(shift.closes_at)}.</p>
    <p className="mt-3 text-[13px] text-muted">The academic coordinator can schedule another nonoverlapping shift if teaching continues today.</p>
  </div>

  if (view.mode === 'cancelled') return <div role="status" className="mx-auto max-w-[720px] rounded-2xl border border-line bg-surface p-8 text-center">
    <CalendarDays size={36} className="mx-auto text-muted"/>
    <h2 className="mt-3 text-[26px] font-bold text-ink">Today's classroom openings were cancelled</h2>
    <p className="mt-2 text-[15px] text-muted">Ask the coordinator if the timetable has changed.</p>
  </div>

  return <div className="mx-auto max-w-[720px] rounded-2xl border border-line bg-surface p-8 text-center">
    <CalendarDays size={30} className="mx-auto text-muted"/>
    <h2 className="mt-3 text-[22px] font-bold text-ink">No classes scheduled for this room today</h2>
    {assignedClasses.length > 0 && <p className="mt-3 text-[14px] text-ink">
      This board is assigned to: <strong>{assignedClasses.map((item) => item.name).join(' · ')}</strong>.
    </p>}
    <p className="mt-2 text-[14px] text-muted">
      The coordinator must schedule today's teaching hours for one of these classes and launch it on this exact room. A shift scheduled for a different class or date will not appear here.
    </p>
  </div>
}
