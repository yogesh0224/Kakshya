import { confirmAction } from '../lib/feedback.js'
import { useEffect, useState } from 'react'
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
  const full = health.seatCount !== null && health.teacherCount >= health.seatCount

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

  async function assignOwner(event) {
    event.preventDefault()
    if (!ownerConfirmed || !ownerEmail.trim() || ownerNote.trim().length < 10) return
    if (!await confirmAction('Make ' + ownerEmail.trim() +
      ' the institutional owner? This grants administrative access to this institution.')) return
    void onAction(
      () => assignVerifiedInstitutionOwner(institution.id, {
        owner_email: ownerEmail.trim(), authority_verified: true,
        review_note: ownerNote.trim(),
      }),
      'Verified owner assigned. This did not issue a subscription.',
    )
  }

  async function issueGrant(event) {
    event.preventDefault()
    const seatNumber = Number(seats)
    const dayNumber = Number(days)
    if (!institution.owner || ['recorded', 'scheduled'].includes(health.accessKind) ||
        !Number.isInteger(seatNumber) || seatNumber < Math.max(1, health.teacherCount) ||
        seatNumber > 500 || !Number.isInteger(dayNumber) || dayNumber < 1 ||
        dayNumber > 365) return
    if (!await confirmAction(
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

  async function saveGrant(event) {
    event.preventDefault()
    if (!grant) return
    const seatNumber = Number(editSeats)
    if (!Number.isInteger(seatNumber) || seatNumber < Math.max(1, health.teacherCount) ||
        seatNumber > 500) return
    const iso = editEnd ? new Date(editEnd + 'T23:59:59').toISOString() : null
    if (iso && new Date(iso) <= new Date(grant.starts_at)) return
    const patch = {
      status: editStatus, teacher_seats: seatNumber,
      ...(editEnd !== (grant.ends_at || '').slice(0, 10) && { ends_at: iso }),
    }
    if (!await confirmAction(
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

  async function removeTeacher(teacher) {
    if (!await confirmAction(
      'Remove ' + (teacher.name || teacher.username) +
      ' from this institution? Their institution classroom access may change.'
    )) return
    void onAction(
      () => removeInstitutionTeacher(institution.id, teacher.membership_id),
      'Teacher removed from institution roster.',
    )
  }

  async function toggleInstitution() {
    const next = institution.active ? 'pause' : 'reactivate'
    if (!await confirmAction(
      'Do you want to ' + next + ' ' + institution.name + '? This changes institution operating status, ' +
      'not the recorded plan or payment. Existing classroom access may be affected.'
    )) return
    void onAction(
      () => updateAdminInstitution(institution.id, { active: !institution.active }),
      'Institution operational status changed.',
    )
  }

  return (
    <section aria-labelledby="institution-detail-heading" className="min-w-0 overflow-hidden rounded-xl border border-line bg-white shadow-panel">
      <header className="border-b border-line p-5">
        <h2 id="institution-detail-heading" className="text-[20px] font-semibold text-ink">{institution.name}</h2>
        <p className="mt-1 break-all text-[12px] text-muted">{[institution.code, institution.contact_email, institution.contact_phone].filter(Boolean).join(' · ')}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div><p className="text-[11px] text-muted">Owner</p>
            <p className="mt-1 text-[13px] font-semibold text-ink">{institution.owner?.name || 'Not assigned'}</p></div>
          <div><p className="text-[11px] text-muted">Teacher seats</p>
            <p className="mt-1 text-[13px] font-semibold text-ink">{health.teacherCount}{health.seatCount ? ' / ' + health.seatCount : ''}</p></div>
          <div><p className="text-[11px] text-muted">Status</p>
            <p className="mt-1 text-[13px] font-semibold text-ink">{institution.active ? 'Operating' : 'Paused'}</p></div>
        </div>
      </header>

      <div className="space-y-4 p-5">
        <div className={'rounded-lg border p-4 ' +
          (health.needsAttention ? 'border-amber-200 bg-amber-50/60' : 'border-line bg-subtle')}>
          <h3 className="text-[14px] font-semibold text-ink">
            {!institution.owner ? 'Next: Assign an owner'
              : health.accessKind !== 'recorded'
                ? (grant ? 'Review this subscription' : 'Next: Set up a subscription')
                : health.problems[0] || 'Subscription recorded'}
          </h3>
          <p className="mt-1 text-[12px] leading-5 text-[#526077]">
            {!institution.owner
              ? 'Confirm the authorized school representative before granting management access.'
              : health.accessKind === 'recorded'
                ? (grant.plan || health.accessLabel) + ' · ' + grant.status + (grant.ends_at ? ' · Ends ' + formattedDay(grant.ends_at) : ' · No end date')
                : health.accessLabel + '. A subscription record is not proof of payment or enforced access.'}
          </p>
          {institution.owner ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {grant ? (
                <button type="button" className={primaryButton} disabled={busy}
                  aria-expanded={editFormOpen} onClick={() => { setEditFormOpen((v) => !v); setGrantFormOpen(false) }}>
                  {editFormOpen ? 'Cancel' : 'Edit subscription'}
                </button>
              ) : null}
              {!['recorded', 'scheduled'].includes(health.accessKind) ? (
                <button type="button" className={grant ? subtleButton : primaryButton}
                  aria-expanded={grantFormOpen} disabled={busy} onClick={() => { setGrantFormOpen((v) => !v); setEditFormOpen(false) }}>
                  {grantFormOpen ? 'Cancel' : grant ? 'Issue new plan' : 'Set up subscription'}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {!institution.owner ? (
          <form onSubmit={assignOwner} className="space-y-3 rounded-lg border border-line p-4">
            <h3 className="text-[13px] font-semibold text-ink">Assign a verified owner</h3>
            <label className="block text-[12px] font-semibold text-ink">Existing Kakshya account email
              <input className={input} type="email" required placeholder="principal@school.edu.np"
                value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)}/>
            </label>
            <label className="block text-[12px] font-semibold text-ink">How did you verify their authority?
              <textarea className={input + ' min-h-[76px] py-2'} minLength={10} maxLength={500} required
                value={ownerNote} onChange={(e) => setOwnerNote(e.target.value)}/>
            </label>
            <label className="flex items-start gap-2 text-[12px] text-ink">
              <input type="checkbox" className="mt-0.5" checked={ownerConfirmed}
                onChange={(e) => setOwnerConfirmed(e.target.checked)}/>
              I verified the school's representative independently.
            </label>
            <button type="submit" className={primaryButton} disabled={busy || !ownerConfirmed ||
              !ownerEmail.trim() || ownerNote.trim().length < 10}>Assign verified owner</button>
          </form>
        ) : null}

        {editFormOpen && grant && institution.owner ? (
          <form onSubmit={saveGrant} className="space-y-3 rounded-lg border border-line p-4">
            <h3 className="text-[13px] font-semibold text-ink">Edit subscription record</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[12px] font-semibold text-ink">Status
                <select className={input} value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                  {['trialing', 'active', 'paused', 'canceled', 'expired'].map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
              <label className="text-[12px] font-semibold text-ink">Teacher seats
                <input className={input} type="number" min={Math.max(1, health.teacherCount)} max="500" step="1"
                  value={editSeats} onChange={(e) => setEditSeats(e.target.value)} required/>
              </label>
              <label className="text-[12px] font-semibold text-ink">End date
                <input className={input} type="date" value={editEnd} onChange={(e) => setEditEnd(e.target.value)}/>
              </label>
            </div>
            <p className="text-[11px] text-muted">This changes a recorded grant, not payment or every classroom permission.</p>
            <button type="submit" className={primaryButton} disabled={busy}>Review and save terms</button>
          </form>
        ) : null}

        {grantFormOpen && institution.owner ? (
          <form onSubmit={issueGrant} className="space-y-3 rounded-lg border border-line p-4">
            <h3 className="text-[13px] font-semibold text-ink">New manual subscription</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-[12px] font-semibold text-ink">Type
                <select className={input} value={plan} onChange={(e) => setPlan(e.target.value)}>
                  <option value="pilot">Pilot</option><option value="institution">Institution</option>
                </select>
              </label>
              <label className="text-[12px] font-semibold text-ink">Teacher seats
                <input className={input} type="number" min={Math.max(1, health.teacherCount)} max="500" step="1" required
                  value={seats} onChange={(e) => setSeats(e.target.value)}/>
              </label>
              <label className="text-[12px] font-semibold text-ink">Days
                <input className={input} type="number" min="1" max="365" step="1" required
                  value={days} onChange={(e) => setDays(e.target.value)}/>
              </label>
            </div>
            <p className="text-[11px] text-muted">No invoice or payment is created by this action.</p>
            <button type="submit" className={primaryButton} disabled={busy}>Review and issue plan</button>
          </form>
        ) : null}

        <details className="rounded-lg border border-line">
          <summary className="focus-ring cursor-pointer px-4 py-3 text-[13px] font-semibold text-ink">
            Teachers ({health.teacherCount}) · Manage
          </summary>
          <div className="space-y-3 border-t border-line p-4">
            {(institution.teachers || []).length ? (
              <div className="divide-y divide-line rounded-lg border border-line">
                {institution.teachers.map((teacher) => (
                  <div key={teacher.membership_id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div><p className="text-[12px] font-semibold text-ink">{teacher.name || teacher.username}</p>
                      <p className="text-[11px] text-muted">{teacher.email || teacher.username}</p></div>
                    <button type="button" className={subtleButton} disabled={busy}
                      onClick={() => removeTeacher(teacher)}>Remove</button>
                  </div>
                ))}
              </div>
            ) : <p className="text-[12px] text-muted">No teachers added.</p>}
            {health.teacherCount > institution.teachers?.length && <p>Showing {institution.teachers.length} of {health.teacherCount} teachers.</p>}
            <form onSubmit={addTeacher} className="flex flex-wrap items-end gap-2">
              <label className="min-w-[170px] flex-1 text-[12px] font-semibold text-ink">
                Add by email or username
                <input className={input} required value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)} placeholder="teacher@example.com"/>
              </label>
              <button type="submit" className={primaryButton}
                disabled={busy || !teacherId.trim() || !institution.owner ||
                  health.accessKind !== 'recorded' ||
                  full}>
                Add teacher
              </button>
            </form>
            {health.accessKind !== 'recorded' ? (
              <p className="text-[11px] text-amber-800">A current subscription is required.</p>
            ) : !institution.owner ? <p>Assign an owner first.</p> : full ? <p>No teacher seats available.</p> : null}
          </div>
        </details>

        <details className="rounded-lg border border-line">
          <summary className="focus-ring cursor-pointer px-4 py-3 text-[13px] font-semibold text-ink">Institution status</summary>
          <div className="space-y-2 border-t border-line p-4">
            <p className="text-[12px] text-muted">
              Pause or reactivate the institution. This does not change the subscription record.
            </p>
            <button type="button" className={subtleButton} disabled={busy} onClick={toggleInstitution}>
              {institution.active ? 'Pause institution' : 'Reactivate institution'}
            </button>
          </div>
        </details>
      </div>
    </section>
  )
}
