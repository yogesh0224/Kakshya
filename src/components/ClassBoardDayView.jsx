import { CalendarDays, CheckCircle2, Clock3, LockKeyhole, Monitor, Users } from 'lucide-react'
import SharedBoardTeachingDesk from './SharedBoardTeachingDesk'

const primary = 'focus-ring inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-brand px-6 text-[15px] font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50'
const secondary = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[14px] font-semibold text-ink hover:bg-subtle disabled:opacity-50'
const title = (shift) => shift.class_name || 'Assigned class'

function ShiftHeading({ shift, timeLabel, compact = false }) {
  return <div>
    <p className="text-[12px] font-semibold text-muted">{shift.label} · {timeLabel(shift.opens_at)} – {timeLabel(shift.closes_at)}</p>
    <h2 className={(compact ? 'mt-1 text-[23px]' : 'mt-2 text-[30px]') + ' font-bold tracking-tight text-ink'}>{title(shift)}</h2>
    {shift.class_subject && <p className="mt-1 text-[14px] text-muted">{shift.class_subject}</p>}
  </div>
}

export default function ClassBoardDayView({
  view, busy, teacherEntry, setTeacherEntry, beginTeacher, finishTeacher,
  getChallenge, chooseShift, clearChoice, timeLabel,
  error = '', offline = false,
}) {
  const shift = view.shift
  const canChange = view.selectedFromMany === true

  if (view.mode === 'teaching') return <SharedBoardTeachingDesk
    key={shift.id + ':' + shift.current_teacher_id + ':' + shift.teaching_started_at}
    shift={shift} busy={busy} onFinish={finishTeacher}
    error={error} offline={offline}
  />

  if (view.mode === 'choose') return <section aria-label="Choose today's class" className="mx-auto max-w-[760px] rounded-2xl border border-line bg-surface p-5 sm:p-8">
    <p className="text-[12px] font-semibold text-brand">Room board</p>
    <h2 className="mt-1 text-[27px] font-bold text-ink">Which class is here now?</h2>
    <p className="mt-2 text-[14px] text-muted">Choose the class shown on your classroom timetable.</p>
    <div className="mt-6 grid gap-3">
      {view.options.map((item) => <button key={item.id} type="button" onClick={() => chooseShift(item.id)}
        className="focus-ring flex min-h-[76px] items-center justify-between gap-3 rounded-xl border border-line bg-white p-4 text-left hover:border-brand hover:bg-brand-soft">
        <span>
          <strong className="block text-[18px] text-ink">{title(item)}</strong>
          <span className="mt-1 block text-[13px] text-muted">{item.label} · {timeLabel(item.opens_at)} – {timeLabel(item.closes_at)}</span>
        </span>
        <span className="text-[13px] font-semibold text-brand">Select</span>
      </button>)}
    </div>
  </section>

  if (view.mode === 'handoff') {
    const roster = shift.teachers || []
    const remaining = roster.filter((teacher) => !teacher.used_today)
    const finished = roster.filter((teacher) => teacher.used_today)
    const selected = remaining.find((teacher) => teacher.id === teacherEntry.teacherId && teacherEntry.shiftId === shift.id)
    return <section className="mx-auto max-w-[820px] rounded-2xl border border-line bg-surface p-5 sm:p-8" aria-label="Next teacher">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <ShiftHeading shift={shift} timeLabel={timeLabel} compact/>
        {canChange && <button type="button" className={secondary} onClick={clearChoice}>Change class</button>}
      </div>
      <div className="mt-7 flex items-center gap-3">
        <Users size={21} className="text-brand"/>
        <h3 className="text-[22px] font-bold text-ink">'Choose your name'</h3>
      </div>
      {remaining.length ? <>
        <p className="mt-1 text-[13px] text-muted">'Opening approved. Select your name and enter your daily PIN to start your teaching session.'</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {remaining.map((teacher) => {
            const available = teacher.pin_issued
            const active = selected?.id === teacher.id
            return <button key={teacher.id} type="button" disabled={!available || Boolean(busy)}
              aria-pressed={active}
              onClick={() => setTeacherEntry({ shiftId: shift.id, teacherId: teacher.id, pin: '' })}
              className={'focus-ring min-h-[96px] rounded-xl border p-4 text-left transition-colors ' +
                (active ? 'border-brand bg-brand-soft ring-1 ring-brand' :
                  available ? 'border-line bg-white hover:border-brand' : 'border-line bg-subtle opacity-70')}>
              <strong className="block text-[17px] text-ink">{teacher.name}</strong>
              {Array.isArray(teacher.subjects) && teacher.subjects.length > 0 &&
                <span className="mt-1 block text-[13px] text-muted">{teacher.subjects.join(' · ')}</span>}
              {!available && <span className="mt-2 block text-[12px] font-medium text-muted">PIN needed · Open institution Home on your phone</span>}
            </button>
          })}
        </div>
        {selected && <form onSubmit={(event) => beginTeacher(event, shift)}
          className="mt-6 rounded-xl border border-line bg-[#F8FAFE] p-4 sm:p-6">
          <label htmlFor="board-teacher-pin" className="block text-[15px] font-semibold text-ink">
            {selected.name} · Enter your PIN
          </label>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <input id="board-teacher-pin" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4}
              autoComplete="off" autoFocus required disabled={shift.pin_locked} aria-label="Your four-digit daily PIN"
              className="focus-ring min-h-[56px] w-full max-w-[240px] rounded-xl border border-line bg-white px-4 text-center font-mono text-[24px] tracking-[0.35em] text-ink"
              value={teacherEntry.pin} onChange={(event) => setTeacherEntry((old) => ({
                ...old, pin: event.target.value.replace(/[^0-9]/g, '').slice(0, 4),
              }))}/>
            <button type="submit" disabled={Boolean(busy) || shift.pin_locked || teacherEntry.pin.length !== 4}
              className={primary}><LockKeyhole size={18}/>{busy === 'teacher-start' ? 'Checking…' : 'Start teaching'}</button>
          </div>
          {shift.pin_locked && <p role="alert" className="mt-3 text-[13px] text-danger-strong">Too many attempts. PIN entry is temporarily locked.</p>}
        </form>}
        {shift.pin_locked && !selected && <p role="alert" className="mt-4 text-[13px] text-danger-strong">PIN entry is temporarily locked.</p>}
      </> : <div className="mt-6 rounded-xl bg-subtle p-6 text-[15px] text-muted">
        'No teacher is available for this class. Ask the coordinator to check assignments and daily PIN readiness.'
      </div>}
      {finished.length > 0 && <div className="mt-5 flex items-center gap-2 text-[13px] text-muted">
        <CheckCircle2 size={17}/> {finished.length} teacher{finished.length === 1 ? '' : 's'} finished
      </div>}
      <p className="mt-5 text-[12px] text-muted">Your daily PIN grants this teaching turn access only to your own files attached to this class. It does not sign your personal account into the public board.</p>
    </section>
  }

  if (view.mode === 'await-coordinator') return <section className="mx-auto max-w-[760px] rounded-2xl border border-line bg-surface p-6 text-center sm:p-10" aria-label="Waiting for coordinator to launch class">
    <Clock3 className="mx-auto text-brand" size={34}/>
    <p className="mt-5 text-[12px] font-semibold text-brand">Scheduled for this room</p>
    <h2 className="mt-2 text-[28px] font-bold text-ink">{title(shift)}</h2>
    <p className="mt-2 text-[14px] text-muted">{shift.label} · {timeLabel(shift.opens_at)} – {timeLabel(shift.closes_at)}</p>
    <h3 className="mt-6 text-[20px] font-semibold text-ink">Waiting for the coordinator</h3>
    <p className="mt-2 text-[14px] text-muted">The coordinator opens this class from Institution → Classroom setup. Its opening QR and manual code will appear here automatically.</p>
    {canChange && <button type="button" onClick={clearChoice} className={secondary + ' mt-5'}>Choose another class</button>}
  </section>

  if (view.mode === 'opening') return <section className="mx-auto max-w-[760px] rounded-2xl border border-line bg-surface p-6 text-center sm:p-10">
    <Monitor className="mx-auto text-brand" size={32}/>
    <p className="mt-5 text-[12px] font-semibold text-brand">Coordinator launched this class</p>
    <h2 className="mt-2 text-[29px] font-bold text-ink">{title(shift)}</h2>
    {shift.class_subject && <p className="mt-1 text-[15px] text-muted">{shift.class_subject}</p>}
    <p className="mt-2 text-[14px] text-muted">{shift.label} · {timeLabel(shift.opens_at)} – {timeLabel(shift.closes_at)}</p>
    <button type="button" onClick={() => getChallenge(shift)} disabled={Boolean(busy)}
      className={primary + ' mt-7 w-full max-w-[350px]'}>{busy === 'qr' ? 'Preparing…' : 'Show opening QR / code'}</button>
    <p className="mt-4 text-[13px] text-muted">The QR/code appears automatically. An assigned teacher approves it in their personal account; then every assigned teacher can choose their name and use their daily PIN.</p>
    {canChange && <button type="button" onClick={clearChoice} className={secondary + ' mt-5'}>Change class</button>}
  </section>

  if (view.mode === 'transfer') return <section className="mx-auto max-w-[760px] rounded-2xl border border-line bg-surface p-6 text-center sm:p-10" aria-label="Move opened shift to this board">
    <Monitor className="mx-auto text-brand" size={32}/>
    <p className="mt-5 text-[12px] font-semibold text-brand">Class is ready to move</p>
    <h2 className="mt-2 text-[27px] font-bold text-ink">{title(shift)}</h2>
    <p className="mt-2 text-[14px] text-muted">
      This shift was opened on a previous board session. No active teaching lesson was detected, so an assigned teacher can approve using this board instead.
    </p>
    <p className="mt-2 text-[13px] text-muted">{shift.label} · {timeLabel(shift.opens_at)} – {timeLabel(shift.closes_at)}</p>
    <button type="button" onClick={() => getChallenge(shift)} disabled={Boolean(busy)}
      className={primary + ' mt-6 w-full max-w-[370px]'}>
      {busy === 'qr' ? 'Preparing approval…' : 'Move opening to this board'}
    </button>
    <p className="mt-3 text-[12px] text-muted">
      The teacher must approve the new QR or manual code in their personal account. Their four-digit daily PIN is entered only after the move is approved.
    </p>
    {canChange && <button type="button" onClick={clearChoice} className={secondary + ' mt-5'}>Choose another class</button>}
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
    <p className="mt-2 text-[14px] text-muted">{shift.label} begins at {timeLabel(shift.opens_at)}.</p>
    <p className="mt-3 text-[13px] text-muted">'The coordinator can launch this class shortly before it starts. The opening QR will appear on this paired board.'</p>
  </div>

  if (view.mode === 'finished') return <div className="mx-auto max-w-[720px] rounded-2xl border border-line bg-surface p-8 text-center">
    <Clock3 size={30} className="mx-auto text-muted"/>
    <h2 className="mt-3 text-[22px] font-bold text-ink">Today's teaching hours have ended</h2>
    <p className="mt-2 text-[14px] text-muted">{title(shift)} · {shift.label} ended at {timeLabel(shift.closes_at)}.</p>
    <p className="mt-3 text-[13px] text-muted">The academic coordinator can schedule another nonoverlapping shift if teaching continues today.</p>
  </div>

  return <div className="mx-auto max-w-[720px] rounded-2xl border border-line bg-surface p-8 text-center">
    <CalendarDays size={30} className="mx-auto text-muted"/>
    <h2 className="mt-3 text-[22px] font-bold text-ink">No classes scheduled for this room</h2>
    <p className="mt-2 text-[14px] text-muted">The coordinator should check both the teaching date and that this class is assigned to this room under Room boards. A schedule for another class will not appear here.</p>
  </div>
}
