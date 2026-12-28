import { adminDate, adminDay, endOfAdminDay } from '../lib/adminDates'
import { confirmAction } from '../lib/feedback.js'
import { useEffect, useState } from 'react'
import {
  addInstitutionTeacher, assignVerifiedInstitutionOwner,
  createAdminSubscription, removeInstitutionTeacher,
  updateAdminInstitution, updateAdminSubscription,
} from '../lib/adminApi'
import { Link, useLocation } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import InstitutionRoster from './InstitutionRoster'

const input = 'focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-[13px] text-ink'
const subtleButton = 'focus-ring inline-flex min-h-10 items-center justify-center rounded-lg border border-line bg-white px-4 text-[12px] font-semibold text-ink hover:bg-subtle disabled:opacity-50'
const primaryButton = 'focus-ring inline-flex min-h-10 items-center justify-center rounded-lg bg-brand px-4 text-[12px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50'

export default function InstitutionDetailPanel({ institution, subscriptions, busy, onAction, health, revision, refresh, ClassDirectory }) {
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
    setSeats(String(Math.max(5, health.teacherCount)))
    setDays('30')
  }, [institution.id])

  useEffect(() => {
    setEditStatus(grant?.status || 'active')
    setEditSeats(String(grant?.teacher_seats || 1))
    setEditEnd(adminDay(grant?.ends_at))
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
    const iso = endOfAdminDay(editEnd)
    if (iso && new Date(iso) <= new Date(grant.starts_at)) return
    const patch = {
      status: editStatus, teacher_seats: seatNumber,
      ...(editEnd !== adminDay(grant.ends_at) && { ends_at: iso }),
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
    if (!institution.active || !teacherId.trim() || !institution.owner || health.accessKind !== 'recorded' ||
        (health.seatCount !== null && health.teacherCount >= health.seatCount)) return
    void onAction(
      () => addInstitutionTeacher(institution.id, teacherId.trim()),
      'Teacher added to the institution roster.',
    ).then((ok) => { if (ok) { setTeacherId(''); setAdding(false) } })
  }

  async function removeTeacher(teacher) {
    if (!await confirmAction(
      'Remove ' + (teacher.name || teacher.username) +
      ' from this institution? This pauses their class assignments and revokes their institution PINs.'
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

  const { state } = useLocation()
  const [view, setView] = useState(state?.showPlans ? 'Subscription' : 'Overview')
  const [scope, setScope] = useState({})
  const [adding, setAdding] = useState(false)
  const remaining = health.seatCount === null ? null : health.seatCount - health.teacherCount
  const warning = !institution.active ? 'Institution paused' : !institution.owner ? 'Assign an owner first.'
    : health.accessKind !== 'recorded' ? 'A current subscription is required.' : full ? 'No teacher seats available.' : ''
  const planName = grant?.plan === 'pilot' ? 'Pilot plan' : grant ? 'Institution plan' : 'No subscription'
  const term = grant ? adminDate(grant.starts_at) + ' – ' + adminDate(grant.ends_at) : ''
  const history = subscriptions.filter(item => item.target?.id === institution.id && item.id !== grant?.id)
  const tabs = ['Overview', 'Teachers', 'Classes', 'Students', 'Subscription']
  function open(next, filter = {}) {
    setScope(filter)
    setView(next)
    setAdding(false)
    setEditFormOpen(false)
    setGrantFormOpen(false)
    const tab = document.getElementById('institution-' + next)
    const control = tab?.offsetWidth ? tab : document.getElementById('institution-section')
    control?.focus({ preventScroll: true })
    control?.scrollIntoView({ block: 'nearest' })
  }

  return <section className="institution-detail" aria-label={institution.name}>
    <div className="institution-meta">
      <strong data-active={institution.active}>{institution.active ? 'Operating' : 'Paused'}</strong>
      {[institution.code, institution.contact_email, institution.contact_phone].filter(Boolean).join(' · ')}
    </div>
    <select id="institution-section" aria-label="Institution section" value={view}
      disabled={busy} className={input} onChange={event => open(event.target.value)}>
      {tabs.map(tab => <option key={tab}>{tab}</option>)}
    </select>
    <div className="institution-tabs" role="group" aria-label="Institution sections">
      {tabs.map(tab => <button key={tab} id={'institution-' + tab} aria-pressed={view === tab}
        disabled={busy} onClick={() => open(tab)}>{tab}</button>)}
    </div>
    <div key={view} className="institution-pane">
      {view === 'Overview' && <>
        <div className="institution-metrics">
          {[
            ['Teachers', health.teacherCount, 'Teachers', {}],
            ['Classes', institution.classes, 'Classes', {}],
            ['Students', institution.student_count, 'Students', {}],
            ['Live now', institution.live, 'Classes', { status: 'live' }],
          ].map(([label, value, target, filter]) =>
            <button key={label} disabled={busy} onClick={() => open(target, filter)}>{label}
              <strong>{value}</strong></button>)}
        </div>
        <div className="institution-columns">
          <section className="institution-box">
            <h2>Class activity</h2>
            <button disabled={busy} onClick={() => open('Classes', { status: 'live' })}>
              Live classes <strong>{institution.live}</strong></button>
            <button disabled={busy} onClick={() => open('Classes', { unstaffed: true })}>
              Active without a teacher <strong>{institution.unstaffed}</strong></button>
            <button disabled={busy} onClick={() => open('Classes', { status: 'suspended' })}>
              Suspended classes <strong>{institution.suspended}</strong></button>
          </section>
          <section className="institution-box">
            <h2>{planName}</h2>
            <p>{grant ? health.accessLabel + ' · ' + term : 'No plan recorded'}</p>
            {health.seatCount !== null && <>
              <p>{health.teacherCount} of {health.seatCount} teacher seats used</p>
              <progress aria-label="Teacher seats used" max={health.seatCount} value={health.teacherCount} />
            </>}
            <button disabled={busy} onClick={() => open('Subscription')}>
              {grant ? 'Manage subscription' : 'Set up subscription'} <ChevronRight size={16} /></button>
          </section>
        </div>
        <section className="institution-box">
          <h2>{institution.owner ? 'Institution owner' : 'Next: Assign an owner'}</h2>
          {institution.owner && <Link to={'/staff-console-9f3c2a71/users/' + institution.owner.id}>
            {institution.owner.name} · {institution.owner.email || 'View account'}</Link>}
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


        </section>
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
      </>}
      {(view === 'Teachers' || view === 'Students') && <>
        {view === 'Teachers' && <div className="institution-add">
          <span>{warning || (remaining === 1 ? '1 seat available' : remaining + ' seats available')}</span>
          {warning ? <button className={subtleButton} disabled={busy}
            onClick={() => open(!institution.active || !institution.owner ? 'Overview' : 'Subscription')}>
            {!institution.active || !institution.owner ? 'Overview' : 'Review subscription'}</button>
            : <button className={primaryButton} disabled={busy} aria-expanded={adding}
              onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add teacher'}</button>}
          {adding && !warning && <form onSubmit={addTeacher}>
            <label>Email or username<input className={input} required value={teacherId} autoFocus
              onChange={e => setTeacherId(e.target.value)} /></label>
            <button className={primaryButton} disabled={busy || !teacherId.trim()}>Confirm teacher</button>
          </form>}
        </div>}
        <InstitutionRoster id={institution.id} role={view === 'Teachers' ? 'teacher' : 'student'}
          revision={revision} busy={busy} removeTeacher={removeTeacher}
          showClasses={person => open('Classes', { person })} />
      </>}
      {view === 'Classes' && <>
        {(scope.person || scope.unstaffed) && <div className="institution-add">
          <strong>{scope.person?.name || 'Active without a teacher'}</strong>
          <button className={subtleButton} onClick={() => open('Classes')}>All classes</button>
        </div>}
        <ClassDirectory key={JSON.stringify(scope)} embedded org={institution.id} member={scope.person?.membership_id}
          unstaffed={scope.unstaffed} initialFilter={scope.status} revision={revision} onChanged={refresh} />
      </>}
      {view === 'Subscription' && <>
        <section className="institution-box">
          <h2>{grant ? planName + ' · ' + grant.status : 'Next: Set up a subscription'}</h2>
          {grant && <p>{term} · Nepal time</p>}
          <p>{health.teacherCount} teachers{health.seatCount ? ' · ' + health.seatCount + ' seats' : ''}</p>
          {health.needsAttention && <p className="institution-warning">{health.problems.join(' · ')}</p>}
          {!institution.owner && <button onClick={() => open('Overview')}>Assign owner <ChevronRight size={16}/></button>}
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
        </section>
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
              <label className="text-[12px] font-semibold text-ink">End date (Nepal time)
                <input className={input} type="date" min={adminDay(grant.starts_at)} value={editEnd} onChange={(e) => setEditEnd(e.target.value)}/>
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


        {history.length > 0 && <section className="institution-box">
          <h2>Previous records</h2>
          {history.map(item => <p key={item.id}>{item.plan} · {item.status} · {item.teacher_seats} seats · {adminDate(item.starts_at)} – {adminDate(item.ends_at)}</p>)}
        </section>}
      </>}
    </div>
  </section>
}
