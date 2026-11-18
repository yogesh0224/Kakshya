import { useEffect, useState } from 'react'
import { Building2, Check, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import {
  fetchAdminInstitutionAccessRequests,
  reviewAdminInstitutionAccessRequest,
} from '../lib/adminApi'

const input = 'focus-ring h-10 w-full min-w-0 rounded-lg border border-line bg-white px-3 text-[12px] text-ink'

function ApplicationReviewCard({ item, busy, onReview }) {
  const [plan, setPlan] = useState('pilot')
  const [seats, setSeats] = useState(String(item.requested_teacher_seats || 1))
  const [days, setDays] = useState('30')
  const [note, setNote] = useState('')
  const [authorityVerified, setAuthorityVerified] = useState(false)
  const valid = note.trim().length >= 10 && note.trim().length <= 500

  async function decide(action) {
    if (busy || !valid) return
    if (action === 'approve') {
      if (!authorityVerified || !item.requester?.email_verified || !item.requester?.is_active) return
      if (!window.confirm(
        'Issue manual institutional access to ' + item.institution_name +
        '? This creates an owner membership and subscription immediately. ' +
        'It does NOT collect payment or automatically stop access at expiry.'
      )) return
    } else if (!window.confirm('Decline the application from ' + item.institution_name + '?')) return
    await onReview(item.id, action, {
      review_note: note.trim(),
      ...(action === 'approve' ? {
        authority_verified: true, plan,
        teacher_seats: Number(seats), duration_days: Number(days),
      } : {}),
    })
  }

  return (
    <article className="rounded-xl border border-line bg-white p-4 sm:p-5" aria-label={'Review ' + item.institution_name}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-ink">{item.institution_name}</h3>
          <p className="mt-1 text-[12px] text-muted">
            Requested {item.requested_teacher_seats} teacher seats · {item.contact_email}
          </p>
          <p className="mt-1 text-[12px] text-[#42516A]">
            Applicant: {item.requester?.name || 'Unknown'} · {item.requester?.email || 'No email'}
          </p>
          {item.message ? <p className="mt-2 whitespace-pre-wrap break-words text-[12px] text-[#42516A]">{item.message}</p> : null}
        </div>
        <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand">
          {item.status === 'pending' ? 'Pending verification' : item.status}
        </span>
      </div>

      {item.status !== 'pending' ? (
        <p className="mt-3 rounded-lg bg-subtle p-3 text-[12px] text-muted">
          {item.review_note || 'Review completed.'}
        </p>
      ) : (
        <>
          {!item.requester?.email_verified || !item.requester?.is_active ? (
            <p className="mt-3 rounded-lg border border-danger/20 bg-danger-soft p-3 text-[12px] text-danger">
              Applicant account is inactive or its email is unverified. Do not approve until resolved.
            </p>
          ) : null}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-[12px] font-semibold text-ink">
              Access type
              <select className={input + ' mt-1'} value={plan} onChange={(event) => setPlan(event.target.value)}>
                <option value="pilot">Pilot — trial</option>
                <option value="institution">Institution — manual grant</option>
              </select>
            </label>
            <label className="text-[12px] font-semibold text-ink">
              Teacher seats
              <input type="number" min="1" max="500" step="1" className={input + ' mt-1'}
                value={seats} onChange={(event) => setSeats(event.target.value)} />
            </label>
            <label className="text-[12px] font-semibold text-ink">
              Access duration (days)
              <input type="number" min="1" max="365" step="1" className={input + ' mt-1'}
                value={days} onChange={(event) => setDays(event.target.value)} />
            </label>
          </div>
          <label className="mt-3 block text-[12px] font-semibold text-ink">
            Review evidence / reason (10–500 characters)
            <textarea rows={2} minLength={10} maxLength={500}
              className="focus-ring mt-1 min-h-[80px] w-full rounded-lg border border-line p-3 text-[12px]"
              placeholder="Describe the independent institution/representative verification performed. Do not record secrets."
              value={note} onChange={(event) => setNote(event.target.value)}/>
          </label>
          <label className="mt-3 flex items-start gap-2.5 rounded-lg border border-line bg-subtle p-3 text-[12px] text-ink">
            <input type="checkbox" checked={authorityVerified}
              onChange={(event) => setAuthorityVerified(event.target.checked)}
              className="mt-1" />
            <span>
              I independently verified this applicant can represent the institution.
              Creating this grant is an operator authorization decision, not proof of payment.
            </span>
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={busy || !valid || !authorityVerified ||
                !item.requester?.email_verified || !item.requester?.is_active ||
                !Number.isInteger(Number(seats)) || Number(seats) < 1 || Number(seats) > 500 ||
                !Number.isInteger(Number(days)) || Number(days) < 1 || Number(days) > 365}
              onClick={() => decide('approve')}
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-4 text-[12px] font-semibold text-white disabled:opacity-50">
              <Check size={15}/> Approve and issue access
            </button>
            <button type="button" disabled={busy || !valid} onClick={() => decide('decline')}
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-4 text-[12px] font-semibold text-danger disabled:opacity-50">
              <X size={15}/> Decline
            </button>
          </div>
        </>
      )}
    </article>
  )
}

export default function InstitutionAccessReviewPanel({ onProcessed }) {
  const [operatorId, setOperatorId] = useState(() => getAuthSession()?.userId || '')
  const [records, setRecords] = useState([])
  const [filter, setFilter] = useState('pending')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => subscribeToAuthChanges(() => {
    setOperatorId(getAuthSession()?.userId || '')
  }), [])

  async function reload(value = filter) {
    const accountId = operatorId
    if (!accountId) return
    setLoading(true)
    try {
      const payload = await fetchAdminInstitutionAccessRequests(value)
      if (getAuthSession()?.userId !== accountId) return
      setRecords(Array.isArray(payload.results) ? payload.results : [])
      setError('')
    } catch (err) {
      if (getAuthSession()?.userId === accountId) {
        setError(err.message || 'Could not load institutional requests.')
      }
    } finally {
      if (getAuthSession()?.userId === accountId) setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    setRecords([])
    setError('')
    setNotice('')
    setBusy(false)
    setLoading(Boolean(operatorId))
    if (operatorId) {
      fetchAdminInstitutionAccessRequests(filter).then((payload) => {
        if (!active || getAuthSession()?.userId !== operatorId) return
        setRecords(Array.isArray(payload.results) ? payload.results : [])
        setError('')
      }).catch((err) => {
        if (active && getAuthSession()?.userId === operatorId) {
          setError(err.message || 'Could not load institutional applications.')
        }
      }).finally(() => {
        if (active && getAuthSession()?.userId === operatorId) setLoading(false)
      })
    }
    return () => { active = false }
  }, [filter, operatorId])

  async function decide(id, action, values) {
    const accountId = operatorId
    if (busy || !accountId || getAuthSession()?.userId !== accountId) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await reviewAdminInstitutionAccessRequest(id, action, values)
      if (getAuthSession()?.userId !== accountId) return
      setNotice(action === 'approve'
        ? 'Institution owner and manual access grant issued together. No payment was charged.'
        : 'Institution access request declined and recorded.')
      await reload(filter)
      if (getAuthSession()?.userId === accountId) await onProcessed?.()
    } catch (err) {
      if (getAuthSession()?.userId === accountId) {
        setError(err.message || 'Review could not be saved.')
      }
    } finally {
      if (getAuthSession()?.userId === accountId) setBusy(false)
    }
  }

  return (
    <section aria-labelledby="institution-requests-heading"
      className="mt-4 rounded-[14px] border border-brand/20 bg-[#F8FAFD] p-4 shadow-panel sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-brand"><ShieldCheck size={16}/> Operator approval</p>
          <h2 id="institution-requests-heading" className="mt-1 text-[17px] font-semibold text-ink">Institution access requests</h2>
          <p className="mt-1 max-w-[650px] text-[12px] leading-5 text-muted">
            Verify the representative outside Kakshya, then issue a single audited owner
            assignment and time-bounded grant. The record does not collect payment,
            and current legacy classroom endpoints are not all subscription-gated.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select aria-label="Filter institution requests" className={input}
            value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="pending">Pending</option>
            <option value="all">All</option>
            <option value="approved">Approved</option>
            <option value="declined">Declined</option>
          </select>
          <button type="button" onClick={() => reload()} disabled={loading || busy}
            aria-label="Refresh institution requests"
            className="focus-ring rounded-lg border border-line bg-white p-2 text-brand disabled:opacity-50">
            <RefreshCw size={16}/>
          </button>
        </div>
      </div>
      {error ? <p role="alert" className="mt-3 rounded-lg border border-danger/25 bg-danger-soft p-3 text-[12px] text-danger">{error}</p> : null}
      {notice ? <p role="status" className="mt-3 rounded-lg bg-success-soft p-3 text-[12px] text-success-strong">{notice}</p> : null}
      {loading ? <p role="status" className="mt-4 text-[12px] text-muted">Checking applications…</p> : null}
      {!loading && !records.length && !error ? (
        <div className="mt-4 rounded-lg border border-dashed border-line bg-white p-5 text-center">
          <Building2 size={20} className="mx-auto text-muted"/>
          <p className="mt-2 text-[13px] font-semibold text-ink">No matching applications</p>
          <p className="mt-1 text-[12px] text-muted">
            Institution representatives can request a review from their Institutions workspace.
          </p>
        </div>
      ) : null}
      {!loading && records.length ? (
        <div className="mt-4 grid gap-3">
          {records.map((item) => <ApplicationReviewCard
            key={item.id} item={item} busy={busy} onReview={decide}/>)}
        </div>
      ) : null}
    </section>
  )
}
