import { BookOpen, MonitorUp, UserPlus, UsersRound } from 'lucide-react'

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
  role, members = [], pendingInvitations = [], planRecord = null,
  classCount = 0, actionsDisabled = false, onInviteCoordinator, onOpenPeople, onOpenClasses,
  onOpenClassrooms, onCreateClass,
}) {
  const coordinators = members.filter((person) => person.role === 'coordinator' && person.active && person.is_active === true)
  const unavailableCoordinators = members.filter((person) => person.role === 'coordinator' && person.active && person.is_active !== true)
  const pending = pendingInvitations.filter((item) => item?.id && item?.email)
  const teacherCount = members.filter((person) => person.role === 'teacher' && person.active).length

  if (role === 'owner') {
    return (
      <div className="mt-5 space-y-5" aria-label="School home">
        <section aria-label="Manage school">
          <h2 className="mb-3 text-[16px] font-semibold text-ink">Manage school</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <SchoolAction title="People" detail={members.length + ' members'} icon={UsersRound}
              onClick={onOpenPeople}/>
            <SchoolAction title="Classes" detail={classCount + (classCount === 1 ? ' class' : ' classes')}
              icon={BookOpen} onClick={onOpenClasses}/>
            <SchoolAction title="Classrooms" detail="Teaching & schedules"
              icon={MonitorUp} onClick={onOpenClassrooms}/>
          </div>
        </section>

        <section className="rounded-xl border border-line bg-white p-4" aria-labelledby="academic-team-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 id="academic-team-heading" className="text-[15px] font-semibold text-ink">Academic leadership</h2>
              {coordinators.length ? <p className="mt-1 break-words text-[13px] text-ink">Academic coordinator: <strong>{coordinators.map((person) => person.name).join(', ')}</strong></p>
                : <p className="mt-1 text-[13px] text-muted">No academic coordinator yet. You can manage the school yourself or delegate classroom operations.</p>}
              {pending.length > 0 && <p className="mt-1 text-[12px] text-muted">Invitation pending · Access starts only after acceptance in Kakshya.</p>}
              {unavailableCoordinators.length > 0 && <p className="mt-1 text-[12px] text-muted">{unavailableCoordinators.length} coordinator account{unavailableCoordinators.length === 1 ? ' needs' : 's need'} review. <button type="button" onClick={onOpenPeople} className="font-semibold text-brand underline">View People</button></p>}
            </div>
            <button type="button" onClick={onInviteCoordinator} disabled={actionsDisabled} className="focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-[12px] font-semibold text-brand hover:bg-brand-soft disabled:opacity-50">
              <UserPlus size={15} aria-hidden="true"/>
              {coordinators.length || pending.length ? 'Invite another coordinator' : 'Invite coordinator'}
            </button>
          </div>
          {pending.length > 0 && <details className="mt-3 border-t border-line pt-3 text-[12px] text-muted">
            <summary className="focus-ring cursor-pointer font-medium text-brand">View pending invitations ({pending.length}{pending.length === 25 ? '+' : ''})</summary>
            <div className="mt-2 space-y-2">
              {pending.map((item) => <p key={item.id} className="break-words">{item.email} · Expires {shortDate(item.expires_at)}</p>)}
              {pending.length === 25 && <p>Showing up to 25 recent pending invitations.</p>}
            </div>
          </details>}
        </section>

        <details className="rounded-xl border border-line bg-white px-4 py-3">
          <summary className="focus-ring cursor-pointer text-[13px] font-semibold text-ink">
            Subscription details
          </summary>
          <div className="mt-3 border-t border-line pt-3 text-[13px] text-ink">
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
    )
  }

  if (role === 'coordinator') {
    return (
      <section aria-labelledby="academic-operations-heading"
        className="mt-5 space-y-4 rounded-xl border border-line bg-white p-5">
        <div>
          <p className="text-[12px] font-medium text-brand">Academic coordinator</p>
          <h2 id="academic-operations-heading" className="mt-1 text-[17px] font-semibold text-ink">
            Manage your school day
          </h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <SchoolAction title={classCount ? 'Classrooms' : 'Create first class'}
            detail={classCount ? 'Today’s teaching' : 'Start with one class'}
            icon={BookOpen} onClick={classCount ? onOpenClassrooms : onCreateClass}/>
          <SchoolAction title="People" detail={teacherCount + ' teachers'}
            icon={UsersRound} onClick={onOpenPeople}/>
          <SchoolAction title="Classes" detail={classCount + (classCount === 1 ? ' class' : ' classes')}
            icon={MonitorUp} onClick={onOpenClasses}/>
        </div>
        <p className="text-[12px] text-muted">
          Only the institution owner appoints coordinators. Kakshya staff manage subscription terms.
        </p>
      </section>
    )
  }

  return null
}
