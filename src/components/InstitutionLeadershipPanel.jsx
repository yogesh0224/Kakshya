import { ArrowRight, BookOpen, ShieldCheck, UserPlus, UsersRound } from 'lucide-react'

const primary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-[12px] font-semibold text-white hover:bg-brand-strong'
const quiet = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 text-[12px] font-semibold text-brand hover:bg-brand-soft'

function shortDate(value) {
  if (!value) return 'no end date recorded'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'date requires review' :
    date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export default function InstitutionLeadershipPanel({
  role, members = [], pendingInvitations = [], planRecord = null,
  classCount = 0, onInviteCoordinator, onOpenPeople, onOpenClasses,
  onOpenClassrooms, onCreateClass,
}) {
  const coordinators = members.filter((member) => member.role === 'coordinator' && member.active)
  const pending = pendingInvitations.filter((item) => item?.id && item?.email)

  if (role === 'owner') {
    return (
      <section aria-labelledby="school-leadership-heading"
        className="mt-5 rounded-xl border border-line bg-white p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
            <ShieldCheck size={19}/>
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-brand">Your role: Institution owner</p>
            <h2 id="school-leadership-heading" className="mt-1 text-[17px] font-semibold text-ink">
              Academic leadership
            </h2>
            <p className="mt-1 text-[12px] leading-5 text-muted">
              Appoint someone to run classes and teacher assignments.
              A principal can be the owner or an academic coordinator, depending on their responsibilities.
            </p>
          </div>
        </div>
        <div className="mt-4 rounded-lg border border-line bg-subtle/50 px-4 py-3">
          {coordinators.length ? (
            <>
              <p className="text-[12px] font-semibold text-ink">
                {coordinators.length === 1 ? 'Your academic coordinator' : 'Your academic coordinators'}
              </p>
              <p className="mt-1 text-[13px] text-ink">
                {coordinators.map((person) => person.name).join(', ')}
              </p>
            </>
          ) : (
            <>
              <p className="text-[13px] font-semibold text-ink">No academic coordinator has accepted access yet</p>
              <p className="mt-1 text-[12px] text-muted">
                Invite an existing Kakshya account. They must accept in their own Institutions workspace.
              </p>
            </>
          )}
          {pending.length ? (
            <div className="mt-3 border-t border-line pt-3">
              <p className="text-[12px] font-semibold text-ink">Waiting for acceptance</p>
              {pending.map((item) => (
                <p key={item.id} className="mt-1 break-all text-[12px] text-muted">
                  {item.name} · {item.email} · expires {shortDate(item.expires_at)}
                </p>
              ))}
            </div>
          ) : null}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={primary} onClick={onInviteCoordinator}>
            <UserPlus size={16}/> {coordinators.length ? 'Invite another coordinator' : 'Invite academic coordinator'}
          </button>
          {coordinators.length ? (
            <button type="button" className={quiet} onClick={onOpenPeople}>
              <UsersRound size={15}/> Manage people
            </button>
          ) : null}
        </div>
        <div className="mt-4 border-t border-line pt-3 text-[12px] text-muted">
          {planRecord ? (
            <p>
              <b className="text-ink">Subscription on file:</b> {planRecord.plan.replaceAll('_', ' ')} ·
              {' '}{planRecord.teacher_seats} teacher seats · ends {shortDate(planRecord.ends_at)}
            </p>
          ) : (
            <p><b className="text-ink">Subscription:</b> No plan record found for this institution.</p>
          )}
          <p className="mt-1 text-[11px]">
            Kakshya platform staff manage subscription terms. A plan record does not confirm payment or universally enforce expiry.
          </p>
        </div>
      </section>
    )
  }

  if (role === 'coordinator') {
    return (
      <section aria-labelledby="academic-operations-heading"
        className="mt-5 rounded-xl border border-line bg-white p-4 sm:p-5">
        <p className="text-[11px] font-semibold text-brand">Your role: Academic coordinator</p>
        <h2 id="academic-operations-heading" className="mt-1 text-[17px] font-semibold text-ink">
          Run academic operations
        </h2>
        <p className="mt-1 text-[12px] leading-5 text-muted">
          You can organize classes, assign teachers and students, and manage teaching operations.
          Only the institution owner appoints coordinators; Kakshya manages subscription records.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={primary} onClick={classCount ? onOpenClassrooms : onCreateClass}>
            {classCount ? <BookOpen size={16}/> : <UserPlus size={16}/>}
            {classCount ? "Open today's classrooms" : 'Create first class'} <ArrowRight size={14}/>
          </button>
          {classCount ? (
            <button type="button" className={quiet} onClick={onOpenClasses}>Manage classes</button>
          ) : null}
          <button type="button" className={quiet} onClick={onOpenPeople}>Manage people</button>
        </div>
      </section>
    )
  }

  return null
}
