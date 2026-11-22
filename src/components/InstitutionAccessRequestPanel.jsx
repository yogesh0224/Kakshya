import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Building2, CheckCircle2, ChevronDown, Clock3, RefreshCw } from 'lucide-react'
import { listMyInstitutionAccessRequests, requestInstitutionAccess } from '../lib/institutionApi'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'

const inputClass = 'focus-ring mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-line bg-white px-3.5 text-[14px] text-ink placeholder:text-muted'
const labelClass = 'block text-[13px] font-semibold text-ink'
const helpClass = 'mt-1.5 text-[12px] leading-5 text-muted'

function requestDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}

function ReviewSteps() {
  return (
    <div className="mt-7">
      <h2 className="text-[14px] font-semibold text-ink">What happens after you submit?</h2>
      <ol className="mt-3 space-y-3 text-[13px] leading-5 text-muted">
        <li className="flex items-start gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[12px] font-semibold text-brand">1</span>
          <span>You send your school's contact details.</span>
        </li>
        <li className="flex items-start gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[12px] font-semibold text-brand">2</span>
          <span>Our team reviews the school and your authority to represent it.</span>
        </li>
        <li className="flex items-start gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[12px] font-semibold text-brand">3</span>
          <span>If approved, your institution workspace appears here.</span>
        </li>
      </ol>
      <p className="mt-5 text-[12px] leading-5 text-muted">
        Joining a school that already uses Kakshya? Ask its administrator to invite your existing account instead.
      </p>
    </div>
  )
}

export default function InstitutionAccessRequestPanel({ onApproved }) {
  const [accountId, setAccountId] = useState(() => getAuthSession()?.userId || '')
  const [emailVerified, setEmailVerified] = useState(() => getAuthSession()?.emailVerified)
  const [history, setHistory] = useState([])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [seats, setSeats] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [statusError, setStatusError] = useState('')
  const [submitError, setSubmitError] = useState('')

  useEffect(() => subscribeToAuthChanges(() => {
    const session = getAuthSession()
    setAccountId(session?.userId || '')
    setEmailVerified(session?.emailVerified)
  }), [])

  function applyStatus(result) {
    if (!result.ok) {
      setHistory([])
      setStatusError(result.error || 'Your application status could not be checked.')
      return
    }
    if (!Array.isArray(result.data?.results)) {
      setHistory([])
      setStatusError('We could not read the application status. Please try again.')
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
    // A shared device must never show the prior account's institution details.
    setHistory([])
    setName('')
    setEmail('')
    setSeats('')
    setMessage('')
    setSubmitError('')
    setStatusError('')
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
    const teacherCount = Number(seats)
    if (busy || loading || statusError || !userId || emailVerified === false ||
        getAuthSession()?.userId !== userId ||
        name.trim().length < 2 || !email.trim() || !seats.trim() ||
        !Number.isInteger(teacherCount) || teacherCount < 1 || teacherCount > 500) return

    setBusy(true)
    setSubmitError('')
    const result = await requestInstitutionAccess({
      institution_name: name.trim(),
      contact_email: email.trim(),
      requested_teacher_seats: teacherCount,
      message: message.trim(),
    })
    if (getAuthSession()?.userId !== userId) return
    setBusy(false)
    if (!result.ok) {
      if (result.status === 409) {
        // Another tab may already have submitted. Recheck rather than
        // allowing duplicate applications.
        await refresh()
        return
      }
      setSubmitError(result.error || 'We could not send the application. Please retry.')
      return
    }
    setHistory((current) => [result.data, ...current.filter((item) => item.id !== result.data.id)])
  }

  const pending = history.find((item) => item.status === 'pending')
  const latest = history[0]
  const showForm = !loading && !statusError && Boolean(accountId) &&
    !pending && latest?.status !== 'approved'
  return (
    <section aria-labelledby="request-institution-access-heading"
      className="w-full max-w-[1080px]">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.1fr)] lg:gap-10">
        <div className="lg:pt-5">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand" aria-hidden="true">
            <Building2 size={22}/>
          </span>
          <p className="mt-4 text-[12px] font-semibold text-brand">For schools and colleges</p>
          <h1 id="request-institution-access-heading"
            className="mt-2 text-[27px] font-semibold leading-tight tracking-tight text-ink sm:text-[31px]">
            Bring your school to Kakshya
          </h1>
          <p className="mt-3 text-[14px] leading-6 text-muted">
            For principals, owners or staff authorized to represent a school.
            Share your school's details to request access for your team.
          </p>
          <div className="hidden lg:block">
            <ReviewSteps/>
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-panel">
          <div className="p-5 sm:p-7">
        {loading ? (
          <p role="status" className="mt-6 text-[13px] text-muted">Checking for an existing application…</p>
        ) : null}

        {!accountId && !loading ? (
          <p role="status" className="mt-5 rounded-lg bg-subtle p-4 text-[13px] text-ink">
            Sign in with your Kakshya account before applying.
          </p>
        ) : null}

        {!loading && statusError ? (
          <div role="alert" className="mt-5 rounded-xl border border-danger/25 bg-danger-soft p-4">
            <p className="text-[14px] font-semibold text-ink">We can't check your application right now</p>
            <p className="mt-1 text-[13px] leading-5 text-muted">{statusError}</p>
            <p className="mt-2 text-[12px] leading-5 text-muted">
              We have paused new submissions to avoid duplicate applications.
              Your saved requests have not been changed.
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
              <Clock3 size={20} className="mt-0.5 shrink-0 text-brand"/>
              <div className="min-w-0 flex-1">
                <h2 className="text-[16px] font-semibold text-ink">Application received — awaiting review</h2>
                <p className="mt-1 text-[13px] text-ink">{pending.institution_name}</p>
                <p className="mt-1 text-[12px] text-muted">
                  {pending.requested_teacher_seats} estimated teachers
                  {requestDate(pending.created_at) ? ' · Sent ' + requestDate(pending.created_at) : ''}
                </p>
                <p className="mt-2 text-[13px] leading-5 text-muted">
                  Your school is not active yet. Check this page for an update.
                  If details need correcting, <Link to="/support" className="font-semibold text-brand underline">contact support</Link>.
                </p>
              </div>
            </div>
            <button type="button" onClick={refresh} disabled={busy}
              className="focus-ring mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg border border-brand/20 bg-white px-4 text-[13px] font-semibold text-brand disabled:opacity-50">
              <RefreshCw size={15}/> Check application status
            </button>
          </div>
        ) : null}

        {!loading && !statusError && !pending && latest?.status === 'approved' ? (
          <div role="status" className="mt-5 rounded-xl border border-success/20 bg-success-soft p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 size={20} className="shrink-0 text-success-strong"/>
              <div>
                <h2 className="text-[16px] font-semibold text-ink">Your institution has been approved</h2>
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
          <form onSubmit={submit} className="space-y-4">
            <h2 className="text-[17px] font-semibold text-ink">School details</h2>
            <p className="text-[12px] leading-5 text-muted">
              Complete these three fields. We will review the information before enabling access.
            </p>
            {latest?.status === 'declined' ? (
              <div className="rounded-lg border border-line bg-subtle p-3 text-[13px] leading-5 text-muted">
                Your previous application was declined. You may correct the details and apply again,
                or <Link className="font-semibold text-brand underline" to="/support">contact support</Link> for help.
              </div>
            ) : null}

            <div>
              <label htmlFor="institution-request-name" className={labelClass}>School or college name</label>
              <input id="institution-request-name" className={inputClass}
                required minLength={2} maxLength={180} autoComplete="organization"
                value={name} onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Everest Academy"/>
            </div>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1.45fr)_minmax(0,0.8fr)]">
            <div className="min-w-0">
              <label htmlFor="institution-request-email" className={labelClass}>Official school contact email</label>
              <input id="institution-request-email" className={inputClass}
                type="email" required maxLength={254} autoComplete="off"
                value={email} onChange={(event) => setEmail(event.target.value)}
                placeholder="e.g. office@school.edu.np"
                aria-describedby="institution-email-help"/>
              <p id="institution-email-help" className={helpClass}>
                Use an email your institution can receive messages at. It can be different
                from your personal Kakshya login email.
              </p>
            </div>

            <div className="min-w-0">
              <label htmlFor="institution-request-teachers" className={labelClass}>Number of teachers</label>
              <input id="institution-request-teachers"
                className={inputClass}
                type="number" min="1" max="500" step="1" required
                value={seats} onChange={(event) => setSeats(event.target.value)}
                placeholder="e.g. 10" aria-describedby="institution-teachers-help"/>
              <p id="institution-teachers-help" className={helpClass}>
                Estimate only (1–500); no purchase.
              </p>
            </div>

            </div>

            <details className="group rounded-lg border border-line">
              <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center gap-3 px-3.5 text-[13px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                Add your school website or a short note
                <span className="text-[12px] font-normal text-muted">(optional)</span>
                <ChevronDown size={16} aria-hidden="true"
                  className="ml-auto shrink-0 text-muted transition-transform group-open:rotate-180"/>
              </summary>
              <div className="border-t border-line px-3.5 pb-3.5 pt-2">
                <label htmlFor="institution-request-note" className="block text-[12px] text-muted">
                  Anything else our team should know
                </label>
                <textarea id="institution-request-note"
                  className={inputClass + ' min-h-[88px] py-2'}
                  maxLength={1000} value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Website, background, or how you plan to use Kakshya."/>
              </div>
            </details>

            {emailVerified === false ? (
              <p role="status" className="rounded-lg border border-line bg-subtle px-3.5 py-3 text-[13px] leading-5 text-ink">
                Before submitting, verify the email on your Kakshya account.{' '}
                <Link to="/settings/profile" className="font-semibold text-brand underline">
                  Verify your account email in Settings
                </Link>.
              </p>
            ) : null}

            {submitError ? (
              <div role="alert" className="rounded-lg border border-danger/25 bg-danger-soft p-3 text-[13px] text-danger">
                {submitError}
                {submitError.toLowerCase().includes('verify') ? (
                  <p className="mt-2">
                    <Link className="font-semibold underline" to="/settings/profile">
                      Verify your account email in Settings
                    </Link>
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="border-t border-line pt-5">
              <button type="submit"
                disabled={busy || emailVerified === false}
                className="focus-ring inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand px-5 text-[14px] font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
                {busy ? 'Sending application…' : 'Submit for review'}
                {!busy ? <ArrowRight size={16} aria-hidden="true"/> : null}
              </button>
              <p className="mt-3 text-[12px] leading-5 text-muted">
                No payment and no immediate activation. Your Kakshya account email must be verified.
              </p>
            </div>
          </form>
        ) : null}
          </div>
        </div>
      </div>
      <div className="lg:hidden">
        <ReviewSteps/>
      </div>
    </section>
  )
}
