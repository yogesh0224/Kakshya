import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Building2, CheckCircle2, ChevronDown, Clock3, RefreshCw } from 'lucide-react'
import { listMyInstitutionAccessRequests, requestInstitutionAccess } from '../lib/institutionApi'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'

const fieldClass = 'focus-ring mt-1.5 h-11 w-full min-w-0 rounded-lg border border-line bg-white px-3 text-[14px] text-ink placeholder:text-muted'

function requestDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}

export default function InstitutionAccessRequestPanel({ onApproved }) {
  const [accountId, setAccountId] = useState(() => getAuthSession()?.userId || '')
  const [history, setHistory] = useState([])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [seats, setSeats] = useState('5')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [statusError, setStatusError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => subscribeToAuthChanges(() => {
    setAccountId(getAuthSession()?.userId || '')
  }), [])

  function applyStatus(result) {
    if (!result.ok) {
      setHistory([])
      setStatusError(result.error || 'We could not check your institution request. Please retry.')
      return
    }
    if (!Array.isArray(result.data?.results)) {
      setHistory([])
      setStatusError('The institution service returned an unexpected response. Please retry later.')
      return
    }
    setHistory(result.data.results)
    setStatusError('')
  }

  async function refresh() {
    const userId = accountId
    if (!userId) return
    setLoading(true)
    setStatusError('')
    const result = await listMyInstitutionAccessRequests()
    if (getAuthSession()?.userId !== userId) return
    applyStatus(result)
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    // Institution names and contacts must not linger when a shared browser
    // changes accounts. Ignore stale responses from the previous account.
    setHistory([])
    setName('')
    setEmail('')
    setSeats('5')
    setMessage('')
    setNotice('')
    setStatusError('')
    setSubmitError('')
    setBusy(false)
    setLoading(Boolean(accountId))
    if (accountId) {
      listMyInstitutionAccessRequests().then((result) => {
        if (!active || getAuthSession()?.userId !== accountId) return
        applyStatus(result)
        setLoading(false)
      })
    }
    return () => { active = false }
  }, [accountId])

  async function submit(event) {
    event.preventDefault()
    const userId = accountId
    const seatCount = Number(seats)
    if (busy || loading || statusError || !userId ||
        getAuthSession()?.userId !== userId ||
        !name.trim() || !email.trim() ||
        !Number.isInteger(seatCount) || seatCount < 1 || seatCount > 500) return

    setBusy(true)
    setSubmitError('')
    setNotice('')
    const result = await requestInstitutionAccess({
      institution_name: name.trim(),
      contact_email: email.trim(),
      requested_teacher_seats: seatCount,
      message: message.trim(),
    })
    if (getAuthSession()?.userId !== userId) return
    setBusy(false)
    if (!result.ok) {
      // A second tab may have submitted an application already. Check the
      // server before encouraging another attempt.
      if (result.status === 409) {
        await refresh()
        return
      }
      setSubmitError(result.error || 'We could not send your request. Please try again.')
      return
    }
    setHistory((current) => [result.data, ...current.filter((item) => item.id !== result.data.id)])
    setNotice('Request sent. We will review it before enabling institution access.')
  }

  const pending = history.find((item) => item.status === 'pending')
  const latest = history[0]
  const showForm = !loading && !statusError && Boolean(accountId) &&
    !pending && latest?.status !== 'approved'
  const validSeats = Number.isInteger(Number(seats)) && Number(seats) >= 1 && Number(seats) <= 500

  return (
    <section aria-labelledby="request-institution-access-heading"
      className="mt-4 w-full max-w-[740px] overflow-hidden rounded-2xl border border-line bg-white shadow-panel">
      <div className="px-5 py-5 sm:px-7 sm:py-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand" aria-hidden="true">
            <Building2 size={20}/>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-brand">For schools and colleges</p>
            <h2 id="request-institution-access-heading" className="mt-0.5 text-[19px] font-semibold tracking-tight text-ink sm:text-[21px]">
              Request institution access
            </h2>
            <p className="mt-1 text-[13px] leading-5 text-muted">
              Tell us about your institution. Our team reviews every request before access is enabled.
            </p>
          </div>
        </div>

        {loading ? (
          <p role="status" className="mt-6 text-[13px] text-muted">Checking your application status…</p>
        ) : null}

        {!accountId && !loading ? (
          <p role="status" className="mt-5 rounded-lg bg-subtle p-4 text-[13px] text-ink">
            Sign in to your Kakshya account to request institution access.
          </p>
        ) : null}

        {!loading && statusError ? (
          <div role="alert" className="mt-5 rounded-xl border border-danger/25 bg-danger-soft p-4">
            <p className="text-[13px] font-semibold text-ink">We couldn't check your request status</p>
            <p className="mt-1 text-[13px] leading-5 text-muted">{statusError}</p>
            <p className="mt-2 text-[12px] text-muted">
              The application form is paused until we can check for an existing request.
            </p>
            <button type="button" onClick={refresh}
              className="focus-ring mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-white px-4 text-[13px] font-semibold text-brand">
              <RefreshCw size={15}/> Try again
            </button>
          </div>
        ) : null}

        {!loading && !statusError && pending ? (
          <div role="status" className="mt-5 rounded-xl border border-brand/20 bg-brand-soft p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <Clock3 size={19} className="mt-0.5 shrink-0 text-brand"/>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-ink">Awaiting review</p>
                <p className="mt-1 text-[13px] text-ink">{pending.institution_name}</p>
                <p className="mt-1 text-[12px] text-muted">
                  {pending.requested_teacher_seats} estimated teachers
                  {requestDate(pending.created_at) ? ' · Submitted ' + requestDate(pending.created_at) : ''}
                </p>
                <p className="mt-2 text-[12px] leading-5 text-muted">
                  No action needed right now. Your institution is not active until the review is complete.
                </p>
              </div>
            </div>
            <button type="button" onClick={refresh} disabled={busy}
              className="focus-ring mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg border border-brand/20 bg-white px-4 text-[12px] font-semibold text-brand disabled:opacity-50">
              <RefreshCw size={15}/> Check status
            </button>
          </div>
        ) : null}

        {!loading && !statusError && !pending && latest?.status === 'approved' ? (
          <div role="status" className="mt-5 rounded-xl border border-success/20 bg-success-soft p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 size={20} className="shrink-0 text-success-strong"/>
              <div>
                <p className="text-[14px] font-semibold text-ink">Your institution is approved</p>
                <p className="mt-1 text-[13px] text-muted">{latest.institution_name}</p>
              </div>
            </div>
            <button type="button" onClick={() => onApproved?.()}
              className="focus-ring mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white">
              Open institution workspace <ArrowRight size={16}/>
            </button>
          </div>
        ) : null}

        {showForm ? (
          <form onSubmit={submit} className="mt-6 space-y-4">
            {latest?.status === 'declined' ? (
              <div className="rounded-lg border border-line bg-subtle p-3 text-[12px] leading-5 text-muted">
                Your previous request was declined. You can submit corrected details below,
                or <Link className="font-semibold text-brand underline" to="/support">contact support</Link>.
              </div>
            ) : null}

            <label className="block text-[13px] font-semibold text-ink">
              Institution name
              <input className={fieldClass} required minLength={2} maxLength={180}
                autoComplete="organization" value={name} onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Everest Academy"/>
            </label>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)]">
              <label className="block min-w-0 text-[13px] font-semibold text-ink">
                Institution contact email
                <input className={fieldClass} type="email" required maxLength={254}
                  autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)}
                  placeholder="office@school.edu.np"/>
              </label>
              <label className="block min-w-0 text-[13px] font-semibold text-ink">
                Estimated teachers
                <input className={fieldClass} type="number" min="1" max="500" step="1" required
                  value={seats} onChange={(event) => setSeats(event.target.value)}/>
              </label>
            </div>

            <details className="group rounded-lg border border-line">
              <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3.5 text-[13px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                Add a note <span className="font-normal text-muted">(optional)</span>
                <ChevronDown size={16} aria-hidden="true" className="ml-auto shrink-0 text-muted transition-transform group-open:rotate-180"/>
              </summary>
              <div className="border-t border-line px-3.5 pb-3.5 pt-2">
                <label htmlFor="institution-request-note" className="block text-[12px] text-muted">
                  Website, background, or how you plan to use Kakshya
                </label>
                <textarea id="institution-request-note" className={fieldClass + ' min-h-[84px] py-2'}
                  maxLength={1000} value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Tell us anything useful for the review."/>
              </div>
            </details>

            {submitError ? (
              <div role="alert" className="rounded-lg border border-danger/25 bg-danger-soft p-3 text-[12px] text-danger">
                {submitError}
                {submitError.toLowerCase().includes('verify') ? (
                  <p className="mt-1"><Link className="font-semibold underline" to="/settings/profile">Verify your account email in Settings</Link></p>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 pt-1">
              <button type="submit" disabled={busy || !name.trim() || !email.trim() || !validSeats}
                className="focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-5 text-[13px] font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50">
                {busy ? 'Sending request…' : 'Request review — no payment'}
                {!busy ? <ArrowRight size={16} aria-hidden="true"/> : null}
              </button>
              <p className="max-w-[290px] text-[12px] leading-5 text-muted">
                Your Kakshya account email must be verified.{' '}
                <Link className="font-semibold text-brand underline" to="/settings/profile">Check email verification</Link>
              </p>
            </div>
            <p className="text-[12px] leading-5 text-muted">
              We review applications manually. Submitting does not create an institution or charge you.
            </p>
          </form>
        ) : null}

        {notice ? <p role="status" className="mt-4 flex items-center gap-2 text-[12px] text-success-strong">
          <CheckCircle2 size={16}/>{notice}
        </p> : null}
      </div>
    </section>
  )
}
