import { ArrowRight, CalendarDays, BookOpen, MonitorUp, UserPlus, UsersRound } from 'lucide-react'

const action = 'focus-ring flex min-h-[78px] w-full items-center gap-3 rounded-xl border border-line bg-white p-4 text-left transition-colors hover:border-brand/40 hover:bg-subtle'

function shortDate(value) {
  if (!value) return 'No end date'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Check date' :
    new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function SchoolAction({ title, detail, icon: Icon, onClick }) {
  return (
    <button type="button" aria-label={title} onClick={onClick} className={action}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
        <Icon size={19} aria-hidden="true"/>
      </span>
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-[12px] text-muted">{detail}</span>
      </span>
    </button>
  )
}

export default function InstitutionLeadershipPanel({
  role, setupGuide, members = [], pendingInvitations = [], planRecord = null,
  classCount = 0, actionsDisabled = false, onInviteCoordinator, onOpenPeople, onOpenClasses,
  onOpenClassrooms, classes = [], onTimetable, onRoster,
}) {
  const coordinators = members.filter((person) => person.role === 'coordinator' && person.active && person.is_active === true)
  const unavailableCoordinators = members.filter((person) => person.role === 'coordinator' && person.active && person.is_active !== true)
  const pending = pendingInvitations.filter((item) => item?.id)
  const teacherCount = members.filter((person) => person.role === 'teacher' && person.active).length

  if (role === 'owner') {
    return (
      <>
        {classCount > 0 && setupGuide}
        <div className="institution-home mt-5" aria-label="School home">
          {classCount === 0 ? setupGuide : (
            <section aria-label="Manage school" className="overflow-hidden rounded-xl border border-line bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                <div>
                  <h2 className="ui-section-title text-ink">Class overview</h2>
                  <p className="mt-1 text-[13px] text-muted">
                    {classCount} {classCount === 1 ? 'class' : 'classes'} · {members.length} {members.length === 1 ? 'member' : 'members'}
                  </p>
                </div>
                <button type="button" className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white" onClick={onOpenClassrooms}>
                  <MonitorUp size={16}/> Today’s classes
                </button>
              </div>
              {classes.slice(0, 3).map(item =>
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="rounded-lg bg-brand-soft p-2.5 text-brand"><BookOpen size={18}/></span>
                    <div className="min-w-0">
                      <h3 className="break-words text-sm font-semibold text-ink">{item.name}</h3>
                      <p className="mt-1 text-[13px] text-muted">{item.status !== 'active' ? 'Archived · ' : ''}{item.teachers.length} {item.teachers.length === 1 ? 'teacher' : 'teachers'} · {item.student_count} {item.student_count === 1 ? 'student' : 'students'}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className="focus-ring min-h-11 rounded-lg px-3 text-[13px] font-semibold text-brand hover:bg-brand-soft" onClick={() => onRoster(item.id)}>View roster</button>
                    {item.status === 'active' && <button type="button" disabled={actionsDisabled} onClick={() => onTimetable(item.id)}
                      className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink disabled:opacity-50"><CalendarDays size={15}/> Timetable</button>}
                  </div>
                </div>)}
              {classCount > 3 && <button type="button" onClick={onOpenClasses} className="focus-ring flex w-full items-center justify-center gap-2 border-t border-line py-3 text-[13px] font-semibold text-brand">View all classes <ArrowRight size={15}/></button>}
            </section>
          )}

          <div className="min-w-0 overflow-hidden rounded-xl border border-line bg-white">
            <section className="p-4 sm:p-5" aria-labelledby="academic-team-heading">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 w-full">
                  <h2 id="academic-team-heading" className="ui-section-title text-ink">Academic leadership</h2>
                  {coordinators.length ? <p className="mt-1 break-words text-[13px] text-ink"><strong>{coordinators.map((person) => person.name).join(', ')}</strong></p>
                    : <p className="mt-1 text-[13px] text-muted">No academic coordinator yet.<span className="sr-only"> You can manage the school yourself.</span></p>}
                  {pending.length > 0 && <p className="mt-1 text-[12px] text-muted">Invitation pending. Access starts after acceptance.</p>}
                  {unavailableCoordinators.length > 0 && <p className="mt-1 text-[12px] text-muted">{unavailableCoordinators.length} coordinator account{unavailableCoordinators.length === 1 ? ' needs' : 's need'} review. <button type="button" onClick={onOpenPeople} className="font-semibold text-brand underline">View People</button></p>}
                </div>
                <button type="button" onClick={onInviteCoordinator} disabled={actionsDisabled} className="focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line px-3 text-[13px] font-semibold text-brand hover:bg-brand-soft disabled:opacity-50">
                  <UserPlus size={15} aria-hidden="true"/>
                  {coordinators.length || pending.length ? 'Invite another coordinator' : 'Invite coordinator'}
                </button>
              </div>
              {pending.length > 0 && <details className="mt-3 border-t border-line pt-3 text-[12px] text-muted">
                <summary className="focus-ring cursor-pointer font-medium text-brand">View pending invitations ({pending.length}{pending.length === 25 ? '+' : ''})</summary>
                <div className="mt-2 space-y-2">
                  {pending.map((item) => <p key={item.id} className="break-words">{item.email || 'Earlier invitation'} · Expires {shortDate(item.expires_at)}</p>)}
                  {pending.length === 25 && <p>Showing up to 25 recent pending invitations.</p>}
                </div>
              </details>}
            </section>

            <details className="border-t border-line px-4 sm:px-5">
              <summary className="focus-ring cursor-pointer py-3.5 text-sm font-semibold text-ink">
                Subscription details
              </summary>
              <div className="pb-4 text-[13px] leading-5 text-ink">
                {planRecord ? (
                  <p>
                    {String(planRecord.plan || 'Institution').replaceAll('_', ' ')} ·
                    {' '}{planRecord.teacher_seats} teacher seats ·
                    {' '}{planRecord.status} · Ends {shortDate(planRecord.ends_at)}
                  </p>
                ) : (
                  <p>No subscription record found.</p>
                )}
                <p className="mt-2 text-[12px] leading-5 text-muted">
                  Kakshya staff manage subscription terms. Recorded status does not confirm payment or enforce access expiry.
                </p>
              </div>
            </details>
          </div>
        </div>
      </>
    )
  }

  if (role === 'coordinator') {
    return (
      <>
        {setupGuide}
        <section aria-labelledby="academic-operations-heading"
          className="mt-5 space-y-3">
          <h2 id="academic-operations-heading" className="sr-only">Academic coordinator</h2>
          <div className="institution-shortcuts">
            {classCount > 0 && <SchoolAction title="Classrooms" detail="Today’s teaching"
              icon={MonitorUp} onClick={onOpenClassrooms}/>}
            <SchoolAction title="People" detail={teacherCount + (teacherCount === 1 ? ' teacher' : ' teachers')}
              icon={UsersRound} onClick={onOpenPeople}/>
            <SchoolAction title="Classes" detail={classCount + (classCount === 1 ? ' class' : ' classes')}
              icon={BookOpen} onClick={onOpenClasses}/>
          </div>
          <p className="text-[12px] text-muted">
            Only the institution owner appoints coordinators.
          </p>
        </section>
      </>
    )
  }

  return null
}
