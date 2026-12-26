import FeedbackToast from './FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle, ArrowRight, BadgeCheck, Check,
  Phone, RefreshCw, Search, ShieldCheck, X,
} from 'lucide-react'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import {
  fetchAdminInstitutionAccessRequests,
  reviewAdminInstitutionAccessRequest,
} from '../lib/adminApi'

const input = 'focus-ring mt-1.5 min-h-10 w-full rounded-lg border border-line bg-white px-3 text-[13px] text-ink'
const primary = 'focus-ring inline-flex min-h-10 items-center justify-center rounded-lg bg-brand px-4 text-[12px] font-semibold text-white hover:bg-brand-strong disabled:opacity-60'
const secondary = 'focus-ring inline-flex min-h-10 items-center justify-center rounded-lg border border-line bg-white px-4 text-[12px] font-semibold text-ink hover:bg-subtle disabled:opacity-60'

function ReviewDetail({ item, busy, onReview }) {
  const [plan, setPlan] = useState('pilot')
  const [seats, setSeats] = useState(String(item.requested_teacher_seats || 1))
  const [days, setDays] = useState('30')
  const [note, setNote] = useState('')
  const [authorityVerified, setAuthorityVerified] = useState(false)

  useEffect(() => {
    setPlan('pilot')
    setSeats(String(item.requested_teacher_seats || 1))
    setDays('30')
    setNote('')
    setAuthorityVerified(false)
  }, [item.id, item.requested_teacher_seats])

  const validNote = note.trim().length >= 10 && note.trim().length <= 500
  const seatNumber = Number(seats)
  const dayNumber = Number(days)
  const validSeats = Number.isInteger(seatNumber) && seatNumber >= 1 && seatNumber <= 500
  const validDays = Number.isInteger(dayNumber) && dayNumber >= 1 && dayNumber <= 365
  const applicantVerified = item.requester?.email_verified && item.requester?.is_active

  async function review(action) {
    if (busy || !validNote) return
    if (action === 'approve') {
      if (!authorityVerified || !applicantVerified || !validSeats || !validDays) return
      if (!await confirmAction(
        'Issue institutional access for ' + item.institution_name + ' to ' +
        (item.requester?.email || 'this applicant') + '? ' +
        'It does NOT collect payment or automatically stop access at expiry.'
      )) return
    } else if (!await confirmAction('Decline the request from ' + item.institution_name + '?')) return
    void onReview(item.id, action, {
      review_note: note.trim(),
      ...(action === 'approve' ? {
        authority_verified: true, plan,
        teacher_seats: seatNumber, duration_days: dayNumber,
      } : {}),
    })
  }

  return (
    <article className="min-w-0 overflow-hidden rounded-2xl border border-line bg-white shadow-panel"
      aria-labelledby="review-detail-heading">
      <header className="border-b border-line px-5 py-5 sm:px-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand">Selected application</p>
        <h3 id="review-detail-heading" className="mt-1 text-[21px] font-semibold tracking-tight text-ink">
          {item.institution_name}
        </h3>
        <p className="mt-2 break-all text-[13px] text-[#475569]">
          School email: <a href={'mailto:' + item.contact_email}
            className="font-semibold text-brand underline-offset-2 hover:underline">{item.contact_email}</a>
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
          <Phone size={15} className="shrink-0 text-brand" aria-hidden="true"/>
          <span className="font-medium text-[#475569]">School phone:</span>
          {item.contact_phone ? (
            <a href={'tel:' + item.contact_phone}
              className="font-semibold text-brand underline-offset-2 hover:underline">{item.contact_phone}</a>
          ) : (
            <span className="text-[#475569]">Not provided on this earlier request</span>
          )}
        </div>
        <p className="mt-2 text-[12px] leading-5 text-[#475569]">
          Confirm the number and authority independently before approving.
        </p>
      </header>
      <div className="space-y-5 px-5 py-5 sm:px-6">
        <section aria-label="Applicant identity" className="rounded-xl bg-subtle p-4">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck size={17} className="text-brand"/>
            <h4 className="text-[14px] font-semibold text-ink">Representative</h4>
          </div>
          <p className="mt-2 text-[13px] font-semibold text-ink">
            {item.requester?.name || 'Unknown applicant'}
          </p>
          <p className="mt-1 break-all text-[12px] text-muted">{item.requester?.email || 'No account email'}</p>
          <p className={'mt-2 flex items-center gap-1.5 text-[12px] font-medium ' +
            (applicantVerified ? 'text-success-strong' : 'text-danger')}>
            {applicantVerified ? <BadgeCheck size={15}/> : <AlertCircle size={15}/>}
            {applicantVerified ? 'Account email verified' : 'Account requires verification'}
          </p>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            Account email verification does not establish authority to represent the institution.
          </p>
        </section>

        <section aria-label="Institution request">
          <h4 className="text-[14px] font-semibold text-ink">Requested access</h4>
          <dl className="mt-2 grid grid-cols-2 gap-3 rounded-xl border border-line p-4 text-[12px]">
            <div><dt className="text-muted">Teacher seats requested</dt>
              <dd className="mt-1 text-[18px] font-semibold tabular-nums text-ink">
                {item.requested_teacher_seats}
              </dd>
            </div>
            <div><dt className="text-muted">Review status</dt>
              <dd className="mt-1 text-[13px] font-semibold capitalize text-ink">{item.status}</dd>
            </div>
          </dl>
          {item.message ? (
            <div className="mt-3">
              <p className="text-[12px] font-semibold text-ink">Applicant's explanation</p>
              <p className="mt-1 whitespace-pre-wrap break-words rounded-lg border border-line bg-white p-3 text-[12px] leading-5 text-muted">
                {item.message}
              </p>
            </div>
          ) : null}
        </section>

        {item.status !== 'pending' ? (
          <section className="rounded-xl border border-line bg-subtle p-4">
            <p className="text-[13px] font-semibold text-ink">This application has been reviewed</p>
            <p className="mt-1 text-[12px] leading-5 text-muted">
              {item.review_note || 'No internal review note available.'}
            </p>
          </section>
        ) : (
          <>
            <section className="border-t border-line pt-5" aria-labelledby="grant-title">
              <h4 id="grant-title" className="text-[15px] font-semibold text-ink">
                1. Choose the proposed access
              </h4>
              <p className="mt-1 text-[12px] text-muted">
                The plan, seats and duration can be adjusted during review. Nothing is issued until approval.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="text-[12px] font-semibold text-ink">Access type
                  <select className={input} value={plan} onChange={(event) => setPlan(event.target.value)}>
                    <option value="pilot">Pilot — trial</option>
                    <option value="institution">Institution — manual grant</option>
                  </select>
                </label>
                <label className="text-[12px] font-semibold text-ink">Teacher seats
                  <input className={input} type="number" min="1" max="500" step="1"
                    value={seats} onChange={(event) => setSeats(event.target.value)}/>
                </label>
                <label className="text-[12px] font-semibold text-ink">Term (days)
                  <input className={input} type="number" min="1" max="365" step="1"
                    value={days} onChange={(event) => setDays(event.target.value)}/>
                </label>
              </div>
            </section>

            <section className="border-t border-line pt-5" aria-labelledby="authority-title">
              <h4 id="authority-title" className="text-[15px] font-semibold text-ink">
                2. Verify institutional authority
              </h4>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                Confirm the applicant with an independent school channel before issuing credentials
                or giving access to classroom administration.
              </p>
              <label className="mt-3 block text-[12px] font-semibold text-ink">
                Internal review evidence (10–500 characters)
                <textarea className={input + ' min-h-[100px] py-2'} rows={3}
                  minLength={10} maxLength={500} value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Record how you verified the school and representative. Never store passwords or sensitive identity documents here."/>
              </label>
              <label className="mt-3 flex items-start gap-3 rounded-xl border border-line bg-subtle p-4 text-[12px] text-ink">
                <input type="checkbox" className="mt-1" checked={authorityVerified}
                  onChange={(event) => setAuthorityVerified(event.target.checked)}/>
                <span>
                  I independently verified this applicant can represent the institution.
                  This records an operator authorization, not a payment.
                </span>
              </label>
            </section>

            <section className="border-t border-line pt-5" aria-labelledby="decision-title">
              <h4 id="decision-title" className="text-[15px] font-semibold text-ink">
                3. Record the decision
              </h4>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                Approval creates the institution, assigns its owner and records a dated grant
                in one audited transaction. Declining creates no institutional privileges.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className={primary + ' gap-2'}
                  disabled={busy || !validNote || !authorityVerified || !applicantVerified ||
                    !validSeats || !validDays}
                  onClick={() => review('approve')}>
                  <Check size={16}/> Approve and issue access
                </button>
                <button type="button" className={secondary + ' gap-2'}
                  disabled={busy || !validNote} onClick={() => review('decline')}>
                  <X size={16}/> Decline
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </article>
  )
}

export default function InstitutionAccessReviewPanel({ onProcessed }) {
  const [operatorId, setOperatorId] = useState(() => getAuthSession()?.userId || '')
  const [records, setRecords] = useState([])
  const [filter, setFilter] = useState('pending')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => subscribeToAuthChanges(() => {
    setOperatorId(getAuthSession()?.userId || '')
  }), [])

  async function reload(statusFilter = filter) {
    const accountId = operatorId
    if (!accountId) return
    setLoading(true)
    try {
      const payload = await fetchAdminInstitutionAccessRequests(statusFilter)
      if (getAuthSession()?.userId !== accountId) return
      setRecords(Array.isArray(payload.results) ? payload.results : [])
      setError('')
    } catch (err) {
      if (getAuthSession()?.userId === accountId) {
        setError(err.message || 'Could not load institution applications.')
      }
    } finally {
      if (getAuthSession()?.userId === accountId) setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    setRecords([])
    setSelectedId('')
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
          setError(err.message || 'Could not load institution applications.')
        }
      }).finally(() => {
        if (active && getAuthSession()?.userId === operatorId) setLoading(false)
      })
    }
    return () => { active = false }
  }, [filter, operatorId])

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    return records.filter((item) => !term || [
      item.institution_name, item.contact_email, item.contact_phone,
      item.requester?.email, item.requester?.name,
    ].some((value) => String(value || '').toLowerCase().includes(term)))
  }, [records, query])
  const selected = visible.find((item) => item.id === selectedId) || visible[0] || null

  async function decide(id, action, values) {
    const accountId = operatorId
    if (busy || !accountId || getAuthSession()?.userId !== accountId) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await reviewAdminInstitutionAccessRequest(id, action, values)
      if (getAuthSession()?.userId !== accountId) return
      setSelectedId('')
      setNotice(action === 'approve'
        ? 'Institution and owner created, and a dated manual grant recorded. No payment was charged.'
        : 'The request was declined without issuing access.')
      await reload(filter)
      if (getAuthSession()?.userId === accountId) await onProcessed?.()
    } catch (err) {
      if (getAuthSession()?.userId === accountId) {
        setError(err.message || 'Institution review could not be completed.')
      }
    } finally {
      if (getAuthSession()?.userId === accountId) setBusy(false)
    }
  }

  return (
    <section aria-label="Review institution access requests">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-muted">
          {loading ? 'Loading requests…' : error ? 'Could not verify requests' :
            records.length + ' ' + (records.length === 1 ? 'request' : 'requests')}
        </p>
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="application-status">Review status</label>
          <select id="application-status" aria-label="Filter request status" value={filter}
            onChange={(e) => setFilter(e.target.value)} className={secondary + ' px-3'}>
            <option value="pending">Awaiting review</option>
            <option value="all">All requests</option>
            <option value="approved">Approved</option>
            <option value="declined">Declined</option>
          </select>
          <button type="button" onClick={() => reload()} className={secondary}
            disabled={busy || loading} aria-label="Refresh institution requests">
            <RefreshCw size={15}/>
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="mb-4 rounded-lg border border-danger/20 bg-danger-soft p-4 text-[12px] text-danger">
          {error} <button type="button" onClick={() => reload()} className="ml-2 underline">Retry</button>
        </p>
      ) : null}
      {notice ? <FeedbackToast message={notice} onDismiss={() => setNotice('')} /> : null}
      {loading ? <p role="status" className="rounded-lg border border-line bg-white p-5 text-[12px] text-muted">Loading requests…</p> : null}
      {!loading && !error && records.length === 0 ? (
        <div className="rounded-xl border border-line bg-white px-6 py-10 text-center">
          <ShieldCheck size={26} className="mx-auto text-brand"/>
          <h2 className="mt-3 text-[16px] font-semibold text-ink">
            {filter === 'pending' ? 'No requests waiting' : 'No requests in this category'}
          </h2>
          <p className="mx-auto mt-2 max-w-[460px] text-[12px] leading-6 text-muted">
            A school representative submits a request from their Institutions workspace.
            Once submitted, it appears here for your verification and decision.
          </p>
        </div>
      ) : null}
      {!loading && !error && records.length > 0 ? (
        <>
          <label className="relative mb-4 block">
            <Search size={16} className="pointer-events-none absolute left-3 top-3 text-muted"/>
            <span className="sr-only">Find a request</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              className="focus-ring min-h-10 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-[13px]"
              placeholder="Find a school or representative…"/>
          </label>
          {visible.length ? (
            <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(250px,0.75fr)_minmax(0,1.4fr)]">
              <div className="space-y-2" aria-label="Requests">
                {visible.map((item) => (
                  <button key={item.id} type="button" onClick={() => setSelectedId(item.id)}
                    aria-pressed={selected?.id === item.id}
                    className={'focus-ring flex w-full items-start justify-between rounded-xl border p-4 text-left ' +
                      (selected?.id === item.id ? 'border-brand bg-brand-soft/40' :
                        'border-line bg-white hover:border-brand/40')}>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold text-ink">{item.institution_name}</span>
                      <span className="mt-1 block truncate text-[12px] text-muted">
                        {item.requester?.name || item.requester?.email || 'Representative'}
                      </span>
                      <span className="mt-2 block text-[12px] font-medium text-brand">
                        {item.status === 'pending' ? 'Needs review' : item.status}
                      </span>
                    </span>
                    <ArrowRight size={16} className="mt-1 shrink-0 text-brand"/>
                  </button>
                ))}
              </div>
              <ReviewDetail key={selected.id} item={selected} busy={busy} onReview={decide}/>
            </div>
          ) : (
            <div className="rounded-xl border border-line bg-white p-6">
              <p className="text-[13px] font-semibold text-ink">No matching requests</p>
              <button className="focus-ring mt-2 text-[12px] font-semibold text-brand underline"
                type="button" onClick={() => setQuery('')}>Clear search</button>
            </div>
          )}
        </>
      ) : null}
    </section>
  )
}
