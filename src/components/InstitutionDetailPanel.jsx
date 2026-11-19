import { useEffect, useState } from 'react'
import {
  AlertCircle, BadgeCheck, CalendarDays, CirclePause, ShieldCheck,
  UserPlus, Users, X,
} from 'lucide-react'
import {
  addInstitutionTeacher, assignVerifiedInstitutionOwner,
  createAdminSubscription, removeInstitutionTeacher,
  updateAdminInstitution, updateAdminSubscription,
} from '../lib/adminApi'
import { institutionReadiness } from '../lib/institutionReadiness'

const input = 'focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-[13px] text-ink'
const subtleButton = 'focus-ring inline-flex min-h-10 items-center justify-center rounded-lg border border-line bg-white px-4 text-[12px] font-semibold text-ink hover:bg-subtle disabled:opacity-50'
const primaryButton = 'focus-ring inline-flex min-h-10 items-center justify-center rounded-lg bg-brand px-4 text-[12px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50'

function formattedDay(iso) {
  if (!iso) return 'Not specified'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'Invalid date' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function PermissionNotice({ children }) {
  return <p className="rounded-lg border border-line bg-[#F7F9FC] px-3 py-2.5 text-[12px] leading-5 text-[#526077]">{children}</p>
}

export default function InstitutionDetailPanel({ institution, subscriptions, busy, onAction }) {
  const [ownerEmail, setOwnerEmail] = useState('')
  const [ownerNote, setOwnerNote] = useState('')
  const [ownerConfirmed, setOwnerConfirmed] = useState(false)
  const [teacherId, setTeacherId] = useState('')
  const [grantFormOpen, setGrantFormOpen] = useState(false)
  const [plan, setPlan] = useState('pilot')
  const [seats, setSeats] = useState('5')
  const [days, setDays] = useState('30')
  const [editFormOpen, setEditFormOpen] = useState(false)
  const [editStatus, setEditStatus] = useState('active')
  const [editSeats, setEditSeats] = useState('1')
  const [editEnd, setEditEnd] = useState('')

  const health = institutionReadiness(institution, subscriptions)
  const grant = health.grant

  useEffect(() => {
    setOwnerEmail('')
    setOwnerNote('')
    setOwnerConfirmed(false)
    setTeacherId('')
    setGrantFormOpen(false)
    setEditFormOpen(false)
    setPlan('pilot')
    setSeats('5')
    setDays('30')
  }, [institution.id])

  useEffect(() => {
    setEditStatus(grant?.status || 'active')
    setEditSeats(String(grant?.teacher_seats || 1))
    setEditEnd(grant?.ends_at ? String(grant.ends_at).slice(0, 10) : '')
  }, [grant?.id, grant?.status, grant?.teacher_seats, grant?.ends_at])

  function assignOwner(event) {
    event.preventDefault()
    if (!ownerConfirmed || !ownerEmail.trim() || ownerNote.trim().length < 10) return
    if (!window.confirm('Make ' + ownerEmail.trim() +
      ' the institutional owner? This grants administrative access to this institution.')) return
    void onAction(
      () => assignVerifiedInstitutionOwner(institution.id, {
        owner_email: ownerEmail.trim(), authority_verified: true,
        review_note: ownerNote.trim(),
      }),
      'Verified owner assigned. This did not issue a subscription.',
    )
  }

  function issueGrant(event) {
    event.preventDefault()
    const seatNumber = Number(seats)
    const dayNumber = Number(days)
    if (!institution.owner || ['recorded', 'scheduled'].includes(health.accessKind) ||
        !Number.isInteger(seatNumber) || seatNumber < Math.max(1, health.teacherCount) ||
        seatNumber > 500 || !Number.isInteger(dayNumber) || dayNumber < 1 ||
        dayNumber > 365) return
    if (!window.confirm(
      'Issue a ' + plan + ' record for ' + institution.name + ' with ' +
      seatNumber + ' teacher seats for ' + dayNumber + ' days? This is a manual grant, NOT a payment.'
    )) return
    const until = new Date(Date.now() + dayNumber * 24 * 60 * 60 * 1000)
    void onAction(
      () => createAdminSubscription({
        target_type: 'institution', target_id: institution.id,
        plan, status: plan === 'pilot' ? 'trialing' : 'active',
        teacher_seats: seatNumber, ends_at: until.toISOString(),
        notes: 'Manually issued in institution operations. No payment processed.',
      }),
      'Plan record issued. Classroom access enforcement is not yet universal.',
    ).then((ok) => { if (ok) setGrantFormOpen(false) })
  }

  function saveGrant(event) {
    event.preventDefault()
    if (!grant) return
    const seatNumber = Number(editSeats)
    if (!Number.isInteger(seatNumber) || seatNumber < Math.max(1, health.teacherCount) ||
        seatNumber > 500) return
    const iso = editEnd ? new Date(editEnd + 'T23:59:59').toISOString() : null
    if (iso && new Date(iso) <= new Date(grant.starts_at)) return
    const patch = {
      status: editStatus, teacher_seats: seatNumber, ends_at: iso,
    }
    if (!window.confirm(
      'Update recorded plan for ' + institution.name + '? ' +
      'Status: ' + editStatus + '; seats: ' + seatNumber +
      '; end: ' + (editEnd || 'no end date') +
      '. Verify how this impacts members before saving.'
    )) return
    void onAction(
      () => updateAdminSubscription(grant.id, patch),
      'Institution plan record updated.',
    ).then((ok) => { if (ok) setEditFormOpen(false) })
  }

  function addTeacher(event) {
    event.preventDefault()
    if (!teacherId.trim() || !institution.owner || health.accessKind !== 'recorded' ||
        (health.seatCount !== null && health.teacherCount >= health.seatCount)) return
    void onAction(
      () => addInstitutionTeacher(institution.id, teacherId.trim()),
      'Teacher added to the institution roster.',
    ).then((ok) => { if (ok) setTeacherId('') })
  }

  function removeTeacher(teacher) {
    if (!window.confirm(
      'Remove ' + (teacher.name || teacher.username) +
      ' from this institution? Their institution classroom access may change.'
    )) return
    void onAction(
      () => removeInstitutionTeacher(institution.id, teacher.membership_id),
      'Teacher removed from institution roster.',
    )
  }

  function toggleInstitution() {
    const next = institution.active ? 'pause' : 'reactivate'
    if (!window.confirm(
      'Do you want to ' + next + ' ' + institution.name + '? This changes institution operating status, ' +
      'not the recorded plan or payment. Existing classroom access may be affected.'
    )) return
    void onAction(
      () => updateAdminInstitution(institution.id, { active: !institution.active }),
      'Institution operational status changed.',
    )
  }

  return (
    <section aria-labelledby="institution-detail-heading" className="min-w-0 rounded-2xl border border-line bg-white shadow-panel">
      <header className="border-b border-line px-5 py-5 sm:px-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand">Institution workspace</p>
        <h3 id="institution-detail-heading" className="mt-1 text-[21px] font-semibold tracking-tight text-ink">{institution.name}</h3>
        <p className="mt-1 break-all text-[12px] text-muted">
          {institution.code} · {institution.contact_email || 'No official contact email'}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className={'rounded-full px-3 py-1.5 text-[11px] font-semibold ' +
            (institution.active ? 'bg-success-soft text-success-strong' : 'bg-danger-soft text-danger')}>
            Organization {institution.active ? 'operating' : 'paused'}
          </span>
          <span className={'rounded-full px-3 py-1.5 text-[11px] font-semibold ' +
            (health.accessKind === 'recorded' ? 'bg-brand-soft text-brand' : 'bg-amber-50 text-amber-800')}>
            {health.accessLabel}
          </span>
        </div>
      </header>

      <div className="space-y-6 px-5 py-5 sm:px-6">
        <section aria-labelledby="owner-section">
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-brand"/>
            <h4 id="owner-section" className="text-[15px] font-semibold text-ink">1. Accountable owner</h4>
          </div>
          <p className="mt-1 text-[12px] leading-5 text-muted">The owner manages staff and institution classrooms. A plan record never assigns an owner by itself.</p>
          {institution.owner ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-subtle p-3 text-[13px]">
              <BadgeCheck size={18} className="text-brand"/>
              <span className="min-w-0 font-semibold text-ink">{institution.owner.name}</span>
              <span className="min-w-0 break-all text-[12px] text-muted">{institution.owner.email || 'No email'}</span>
            </div>
          ) : (
            <form className="mt-3 space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4" onSubmit={assignOwner}>
              <p className="flex items-center gap-2 text-[13px] font-semibold text-amber-900">
                <AlertCircle size={17}/> No institutional owner assigned
              </p>
              <p className="text-[12px] leading-5 text-amber-900">
                This legacy institution needs an accountable owner. Verify the representative
                independently before granting administrative control.
              </p>
              <label className="block text-[12px] font-semibold text-ink">
                Existing verified Kakshya account email
                <input className={input} type="email" required value={ownerEmail}
                  onChange={(event) => setOwnerEmail(event.target.value)}
                  placeholder="principal@institution.edu.np"/>
              </label>
              <label className="block text-[12px] font-semibold text-ink">
                Authority verification note
                <textarea className={input + ' min-h-[84px] py-2'} minLength={10} maxLength={500} required
                  value={ownerNote} onChange={(event) => setOwnerNote(event.target.value)}
                  placeholder="How was this person confirmed as an authorized representative?"/>
              </label>
              <label className="flex items-start gap-2 text-[12px] text-ink">
                <input className="mt-0.5" type="checkbox" checked={ownerConfirmed}
                  onChange={(event) => setOwnerConfirmed(event.target.checked)}/>
                I verified this person's authority through an independent channel.
              </label>
              <button type="submit" className={primaryButton} disabled={busy || !ownerConfirmed ||
                !ownerEmail.trim() || ownerNote.trim().length < 10}>
                Assign verified owner
              </button>
            </form>
          )}
        </section>

        <section className="border-t border-line pt-5" aria-labelledby="access-section">
          <div className="flex items-center gap-2">
            <CalendarDays size={18} className="text-brand"/>
            <h4 id="access-section" className="text-[15px] font-semibold text-ink">2. Access plan record</h4>
          </div>
          <p className="mt-1 text-[12px] leading-5 text-muted">
            This records the operator's grant decision. It is not a payment receipt,
            and subscription expiry is not yet enforced by every classroom endpoint.
          </p>
          {grant ? (
            <div className="mt-3 rounded-xl border border-line bg-subtle/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[14px] font-semibold text-ink">
                  {grant.plan === 'pilot' ? 'Pilot' : grant.plan === 'institution' ? 'Institution' : grant.plan}
                </p>
                <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-ink">{grant.status}</span>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-4 text-[12px] sm:grid-cols-3">
                <div><dt className="text-muted">Teacher seats</dt><dd className="mt-1 text-[16px] font-semibold text-ink">{health.teacherCount} / {grant.teacher_seats}</dd></div>
                <div><dt className="text-muted">Starts</dt><dd className="mt-1 font-semibold text-ink">{formattedDay(grant.starts_at)}</dd></div>
                <div><dt className="text-muted">Recorded end</dt><dd className="mt-1 font-semibold text-ink">{formattedDay(grant.ends_at)}</dd></div>
              </dl>
              <button type="button" onClick={() => setEditFormOpen((value) => !value)}
                className={subtleButton + ' mt-4'} disabled={busy}>
                {editFormOpen ? 'Cancel editing' : 'Edit recorded terms'}
              </button>
              {editFormOpen ? (
                <form onSubmit={saveGrant} className="mt-4 grid gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-3">
                  <label className="text-[12px] font-semibold text-ink">Recorded status
                    <select className={input} value={editStatus} onChange={(event) => setEditStatus(event.target.value)}>
                      {['trialing', 'active', 'paused', 'canceled', 'expired'].map((value) =>
                        <option key={value} value={value}>{value}</option>)}
                    </select>
                  </label>
                  <label className="text-[12px] font-semibold text-ink">Teacher seats
                    <input className={input} type="number" min={Math.max(1, health.teacherCount)} max="500"
                      required value={editSeats} onChange={(event) => setEditSeats(event.target.value)}/>
                  </label>
                  <label className="text-[12px] font-semibold text-ink">End date
                    <input className={input} type="date" value={editEnd}
                      onChange={(event) => setEditEnd(event.target.value)}/>
                  </label>
                  <div className="sm:col-span-3">
                    <button className={primaryButton} type="submit" disabled={busy}>Review and save terms</button>
                  </div>
                </form>
              ) : null}
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
              <p className="text-[13px] font-semibold text-amber-900">No institutional grant record</p>
              <p className="mt-1 text-[12px] leading-5 text-amber-900">
                This institution may still have active member accounts, because legacy
                classroom permission is not completely subscription-gated.
              </p>
            </div>
          )}
          <button type="button" onClick={() => setGrantFormOpen((value) => !value)}
            disabled={busy || !institution.owner || ['recorded', 'scheduled'].includes(health.accessKind)}
            className={subtleButton + ' mt-3'}>
            {grantFormOpen ? 'Cancel new grant' : grant ? 'Issue a new manual grant' : 'Issue manual grant'}
          </button>
          {!institution.owner ? <p className="mt-2 text-[11px] text-muted">Assign a verified owner first.</p> : null}
          {['recorded', 'scheduled'].includes(health.accessKind) ? (
            <p className="mt-2 text-[11px] text-muted">
              Edit the existing recorded terms instead of issuing overlapping access.
            </p>
          ) : null}
          {grantFormOpen ? (
            <form onSubmit={issueGrant} className="mt-3 grid gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-3">
              <label className="text-[12px] font-semibold text-ink">Plan
                <select className={input} value={plan} onChange={(event) => setPlan(event.target.value)}>
                  <option value="pilot">Pilot — trial</option>
                  <option value="institution">Institution — manual grant</option>
                </select>
              </label>
              <label className="text-[12px] font-semibold text-ink">Teacher seats
                <input className={input} type="number" min={Math.max(1, health.teacherCount)} max="500" step="1" required value={seats}
                  onChange={(event) => setSeats(event.target.value)}/>
              </label>
              <label className="text-[12px] font-semibold text-ink">Duration in days
                <input className={input} type="number" min="1" max="365" step="1" required value={days}
                  onChange={(event) => setDays(event.target.value)}/>
              </label>
              <div className="sm:col-span-3">
                <PermissionNotice>No invoice or payment will be created. Confirm the commercial agreement before issuing this manual record.</PermissionNotice>
                <button type="submit" className={primaryButton + ' mt-3'} disabled={busy}>Review and issue grant</button>
              </div>
            </form>
          ) : null}
        </section>

        <section className="border-t border-line pt-5" aria-labelledby="roster-section">
          <div className="flex items-center gap-2">
            <Users size={18} className="text-brand"/>
            <h4 id="roster-section" className="text-[15px] font-semibold text-ink">3. Teacher roster</h4>
          </div>
          <p className="mt-1 text-[12px] leading-5 text-muted">
            Manage institution membership here. Teaching assignments within specific
            classrooms are managed in the institution workspace.
          </p>
          <div className="mt-3 divide-y divide-line rounded-xl border border-line">
            {(institution.teachers || []).length ? institution.teachers.map((teacher) => (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3" key={teacher.membership_id}>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-ink">{teacher.name || teacher.username}</p>
                  <p className="break-all text-[11px] text-muted">{teacher.email || teacher.username}</p>
                </div>
                <button type="button" className={subtleButton} disabled={busy}
                  onClick={() => removeTeacher(teacher)} aria-label={'Remove ' + (teacher.name || teacher.username)}>
                  <X size={14} className="mr-1.5"/> Remove
                </button>
              </div>
            )) : (
              <p className="p-4 text-[12px] text-muted">No teachers assigned yet.</p>
            )}
          </div>
          <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={addTeacher}>
            <label className="min-w-0 flex-1 text-[12px] font-semibold text-ink">
              Add an existing teacher
              <input className={input} value={teacherId} onChange={(event) => setTeacherId(event.target.value)}
                placeholder="Email or username" required/>
            </label>
            <button type="submit" className={primaryButton + ' sm:self-end'}
              disabled={busy || !teacherId.trim() || !institution.owner ||
                health.accessKind !== 'recorded' ||
                (health.seatCount !== null && health.teacherCount >= health.seatCount)}>
              <UserPlus size={15} className="mr-1.5"/> Add teacher
            </button>
          </form>
          {(!institution.owner || health.accessKind !== 'recorded' ||
            (health.seatCount !== null && health.teacherCount >= health.seatCount)) ? (
            <p className="mt-2 text-[11px] text-amber-800">
              Assign an owner and confirm grant coverage with available seats before adding teachers.
              Existing backend membership rules do not yet universally enforce these conditions.
            </p>
          ) : null}
        </section>

        <section className="border-t border-line pt-5" aria-labelledby="operating-section">
          <div className="flex items-center gap-2">
            <CirclePause size={18} className="text-muted"/>
            <h4 id="operating-section" className="text-[15px] font-semibold text-ink">Organization operations</h4>
          </div>
          <p className="mt-1 text-[12px] leading-5 text-muted">
            Temporarily pause or reactivate this institution. This does not cancel or extend a subscription record.
          </p>
          <button type="button" className={subtleButton + ' mt-3'} disabled={busy}
            onClick={toggleInstitution}>
            {institution.active ? 'Pause institution' : 'Reactivate institution'}
          </button>
        </section>
      </div>
    </section>
  )
}
