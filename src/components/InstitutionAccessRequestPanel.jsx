import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, ChevronDown,
  Clock3, RefreshCw, ShieldCheck, UsersRound,
} from 'lucide-react'
import { listMyInstitutionAccessRequests, requestInstitutionAccess } from '../lib/institutionApi'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { getInstitutionApplicantState, validateInstitutionDraft } from '../lib/institutionOnboardingFlow'

const inputClass = 'focus-ring mt-2 block min-h-12 w-full rounded-xl border border-[#D9E2EF] bg-white px-4 text-[14px] text-ink placeholder:text-[#8B99AD] focus:border-brand'
const labelClass = 'block text-[13px] font-semibold text-ink'
const helpClass = 'mt-1.5 text-[12px] leading-5 text-muted'
const primaryClass = 'focus-ring inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-[14px] font-semibold text-white transition-colors hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50'
const secondaryClass = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[13px] font-semibold text-ink hover:bg-subtle disabled:opacity-50'

function requestDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}

function ApplicationProgress({ step }) {
  return (
    <nav aria-label="Application progress" className="border-b border-line px-5 py-4 sm:px-8">
      <div role="list" className="flex items-center gap-3 sm:gap-5">
        <div role="listitem" className="flex min-w-0 flex-1 items-center gap-2.5" aria-current={step === 'details' ? 'step' : undefined}>
          <span className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ' +
            (step === 'review' ? 'bg-brand text-white' : 'bg-brand-soft text-brand')}>
            {step === 'review' ? <Check size={16} aria-hidden="true"/> : '1'}
          </span>
          <span className={'truncate text-[13px] font-semibold ' + (step === 'details' ? 'text-ink' : 'text-muted')}>
            School details
          </span>
        </div>
        <span className="h-px w-5 shrink-0 bg-line sm:w-12" aria-hidden="true"/>
        <div role="listitem" className="flex min-w-0 flex-1 items-center gap-2.5" aria-current={step === 'review' ? 'step' : undefined}>
          <span className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ' +
            (step === 'review' ? 'bg-brand text-white' : 'bg-subtle text-muted')}>2</span>
          <span className={'truncate text-[13px] font-semibold ' + (step === 'review' ? 'text-ink' : 'text-muted')}>
            Review & send
          </span>
        </div>
      </div>
    </nav>
  )
}

function RequestStatus({ record, onRefresh, onApproved, working }) {
  const approved = record.status === 'approved'
  return (
    <div className="px-5 py-7 sm:px-8 sm:py-9">
      <span className={'flex h-12 w-12 items-center justify-center rounded-2xl ' +
        (approved ? 'bg-success-soft text-success-strong' : 'bg-brand-soft text-brand')}>
        {approved ? <CheckCircle2 size={24}/> : <Clock3 size={24}/>}
      </span>
      <p className="mt-5 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
        {approved ? 'Approved' : 'Awaiting review'}
      </p>
      <h2 className="mt-1 text-[22px] font-semibold tracking-tight text-ink">
        {approved ? 'Your school is ready' : 'Your application is with our team'}
      </h2>
      <p className="mt-2 text-[14px] leading-6 text-muted">
        {approved
          ? 'Your institution has been approved. Open your workspace to get started.'
          : 'We received your request. Access will only be enabled after the review is complete.'}
      </p>
      <div className="mt-6 rounded-xl border border-line bg-subtle px-4 py-3.5">
        <p className="text-[14px] font-semibold text-ink">{record.institution_name}</p>
        <p className="mt-1 text-[12px] text-muted">
          {record.requested_teacher_seats} estimated teacher seats
          {requestDate(record.created_at) ? ' · Submitted ' + requestDate(record.created_at) : ''}
        </p>
      </div>
      {approved ? (
        <button type="button" onClick={() => onApproved?.()} className={primaryClass + ' mt-6'}>
          Open school workspace <ArrowRight size={17}/>
        </button>
      ) : (
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <button type="button" onClick={onRefresh} disabled={working} className={secondaryClass}>
            <RefreshCw size={16}/> Check status
          </button>
          <Link className="focus-ring text-[13px] font-semibold text-brand hover:underline" to="/support">
            Need to correct your request?
          </Link>
        </div>
      )}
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
  const [step, setStep] = useState('start')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [statusError, setStatusError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [formErrors, setFormErrors] = useState({})
  const sequenceRef = useRef(0)
  const reviewHeadingRef = useRef(null)
  const startHeadingRef = useRef(null)
  const firstInputRef = useRef(null)
  const submissionInFlightRef = useRef(false)
  const emailInputRef = useRef(null)
  const seatsInputRef = useRef(null)
  const returnFocusRef = useRef(false)

  useEffect(() => subscribeToAuthChanges(() => {
    const session = getAuthSession()
    setAccountId(session?.userId || '')
    setEmailVerified(session?.emailVerified)
  }), [])

  useEffect(() => {
    if (step === 'review') {
      reviewHeadingRef.current?.focus()
    } else if (returnFocusRef.current) {
      returnFocusRef.current = false
      if (step === 'start') startHeadingRef.current?.focus()
      if (step === 'details') firstInputRef.current?.focus()
    }
  }, [step])

  function backToOptions() {
    returnFocusRef.current = true
    setSubmitError('')
    setFormErrors({})
    setStep('start')
  }

  function applyStatus(result) {
    if (!result.ok) {
      setHistory([])
      setStatusError(result.error || 'Your application status could not be checked.')
      return
    }
    if (!Array.isArray(result.data?.results) ||
        !result.data.results.every((item) => item && typeof item === 'object' &&
          ['pending', 'approved', 'declined'].includes(item.status))) {
      setHistory([])
      setStatusError('The application status response was incomplete. Please retry.')
      return
    }
    setHistory(result.data.results)
    setStatusError('')
  }

  async function refresh() {
    const userId = accountId
    if (!userId) return
    const sequence = ++sequenceRef.current
    setLoading(true)
    setStatusError('')
    const result = await listMyInstitutionAccessRequests()
    if (sequence !== sequenceRef.current || getAuthSession()?.userId !== userId) return
    applyStatus(result)
    setLoading(false)
  }

  useEffect(() => {
    let active = true
    const sequence = ++sequenceRef.current
    // A shared browser must never retain a prior account's school details.
    setHistory([])
    setName('')
    setEmail('')
    setSeats('')
    setMessage('')
    setStep('start')
    setSubmitError('')
    setFormErrors({})
    setStatusError('')
    setBusy(false)
    submissionInFlightRef.current = false
    setLoading(Boolean(accountId))
    if (accountId) {
      listMyInstitutionAccessRequests().then((result) => {
        if (!active || sequence !== sequenceRef.current ||
            getAuthSession()?.userId !== accountId) return
        applyStatus(result)
        setLoading(false)
      })
    }
    return () => { active = false }
  }, [accountId])

  function showReview(event) {
    event.preventDefault()
    const check = validateInstitutionDraft({ name, email, seats, message })
    if (!check.ok) {
      setFormErrors(check.errors)
      if (check.errors.name) firstInputRef.current?.focus()
      else if (check.errors.email) emailInputRef.current?.focus()
      else if (check.errors.seats) seatsInputRef.current?.focus()
      return
    }
    setFormErrors({})
    setSubmitError('')
    setStep('review')
  }

  function editDetails() {
    returnFocusRef.current = true
    setSubmitError('')
    setStep('details')
  }

  async function submit() {
    const userId = accountId
    const check = validateInstitutionDraft({ name, email, seats, message })
    if (!check.ok) {
      setFormErrors(check.errors)
      editDetails()
      return
    }
    if (busy || submissionInFlightRef.current || loading || statusError ||
        emailVerified === false || step !== 'review' ||
        !userId || getAuthSession()?.userId !== userId) return
    // React state updates do not guard two clicks in the same event frame.
    submissionInFlightRef.current = true
    const sequence = ++sequenceRef.current
    setBusy(true)
    setSubmitError('')
    const result = await requestInstitutionAccess(check.values)
    if (sequence !== sequenceRef.current || getAuthSession()?.userId !== userId) return
    submissionInFlightRef.current = false
    setBusy(false)
    if (!result.ok) {
      if (result.status === 409) {
        await refresh()
        return
      }
      setSubmitError(result.error || 'The request could not be submitted. Try again.')
      return
    }
    if (!result.data || typeof result.data.id !== 'string' ||
        !['pending', 'approved'].includes(result.data.status)) {
      // A successful write with malformed output must never fabricate a
      // confirmation. Recheck Django rather than submitting again.
      await refresh()
      return
    }
    setHistory((current) => [result.data, ...current.filter((item) => item.id !== result.data.id)])
  }

  const pending = history.find((item) => item.status === 'pending')
  const latest = history[0]
  const state = getInstitutionApplicantState({ loading, error: statusError, history })
  const showForm = !loading && !statusError && Boolean(accountId) && state === 'applying'

  return (
    <section aria-labelledby="request-institution-access-heading" className="mx-auto w-full max-w-[820px] pb-8">
      <header className="mb-7">
        <div className="flex items-center gap-2 text-[12px] font-semibold text-brand">
          <Building2 size={16} aria-hidden="true"/>
          <span>Institutions on Kakshya</span>
        </div>
        <h1 id="request-institution-access-heading"
          ref={startHeadingRef} tabIndex={-1}
          className="mt-3 text-[29px] font-semibold leading-tight tracking-[-0.035em] text-ink focus:outline-none sm:text-[36px]">
          {showForm && (step === 'start' || step === 'join')
            ? 'How will you use Kakshya with your school?'
            : 'Request access for your school'}
        </h1>
        <p className="mt-2 max-w-[630px] text-[14px] leading-6 text-muted">
          {showForm && (step === 'start' || step === 'join')
            ? 'Choose the right path. Your school may already have access.'
            : 'For principals, owners and authorized school representatives. Applications are reviewed before access is granted.'}
        </p>
      </header>

      <div className="overflow-hidden rounded-[20px] border border-[#DEE6F1] bg-white shadow-[0_16px_48px_rgba(27,49,87,0.055)]">
        {showForm && (step === 'details' || step === 'review')
          ? <ApplicationProgress step={step}/> : null}

        {loading ? (
          <p role="status" className="px-6 py-9 text-[14px] text-muted sm:px-9">
            Checking for existing applications…
          </p>
        ) : null}

        {!accountId && !loading ? (
          <div className="px-6 py-8 sm:px-9">
            <h2 className="text-[18px] font-semibold text-ink">Sign in to continue</h2>
            <p className="mt-2 text-[13px] text-muted">
              You need a Kakshya account to request access for your school.
            </p>
          </div>
        ) : null}

        {!loading && statusError ? (
          <div role="alert" className="px-6 py-8 sm:px-9">
            <h2 className="text-[19px] font-semibold text-ink">Applications are temporarily unavailable</h2>
            <p className="mt-2 text-[13px] leading-6 text-muted">{statusError}</p>
            <p className="mt-2 text-[13px] text-muted">
              We have paused new submissions to avoid duplicate applications.
              Check the status before attempting to send a request.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={refresh} className={primaryClass}>
                <RefreshCw size={16}/> Try again
              </button>
              <Link to="/support" className={secondaryClass}>Contact support</Link>
            </div>
          </div>
        ) : null}

        {!loading && !statusError && pending ? (
          <RequestStatus record={pending} onRefresh={refresh} working={loading || busy}/>
        ) : null}

        {!loading && !statusError && !pending && latest?.status === 'approved' ? (
          <RequestStatus record={latest} onApproved={onApproved}/>
        ) : null}

        {showForm && step === 'start' ? (
          <div className="px-5 py-6 sm:px-9 sm:py-8">
            <h2 className="text-[18px] font-semibold tracking-tight text-ink">What would you like to do?</h2>
            <p className="mt-1 text-[13px] leading-6 text-muted">Choose one option to continue.</p>
            <div className="mt-5 grid gap-3">
              <button type="button" onClick={() => setStep('details')}
                className="focus-ring group flex w-full items-start gap-4 rounded-2xl border border-brand/25 bg-[#F4F8FF] p-4 text-left transition-colors hover:border-brand/60 hover:bg-[#EDF4FF] sm:p-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-brand shadow-sm">
                  <Building2 size={22} aria-hidden="true"/>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink">Set up my school or college</span>
                  <span className="mt-1 block text-[13px] leading-6 text-muted">
                    I'm a principal, owner or authorized representative applying for school access.
                  </span>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand">
                    Start school application <ArrowRight size={16} aria-hidden="true"/>
                  </span>
                </span>
              </button>
              <button type="button" onClick={() => setStep('join')}
                className="focus-ring group flex w-full items-start gap-4 rounded-2xl border border-line bg-white p-4 text-left transition-colors hover:border-[#B9C9E4] hover:bg-subtle sm:p-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-subtle text-[#475467]">
                  <UsersRound size={21} aria-hidden="true"/>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink">Join a school already on Kakshya</span>
                  <span className="mt-1 block text-[13px] leading-6 text-muted">
                    I'm a teacher or staff member joining a school that already uses Kakshya.
                  </span>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#344054]">
                    See how invitations work <ArrowRight size={16} aria-hidden="true"/>
                  </span>
                </span>
              </button>
            </div>
            <p className="mt-5 text-[12px] leading-5 text-muted">
              School access is reviewed by Kakshya. You won't be charged by choosing either path.
            </p>
          </div>
        ) : null}

        {showForm && step === 'join' ? (
          <div className="px-5 py-6 sm:px-9 sm:py-8">
            <button type="button" onClick={backToOptions}
              className="focus-ring inline-flex items-center gap-2 text-[13px] font-semibold text-brand hover:underline">
              <ArrowLeft size={16} aria-hidden="true"/> Back to choices
            </button>
            <span className="mt-7 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <UsersRound size={24} aria-hidden="true"/>
            </span>
            <h2 className="mt-5 text-[22px] font-semibold tracking-tight text-ink">Get invited by your school</h2>
            <p className="mt-2 text-[14px] leading-6 text-muted">
              You don't need to submit a school application. Your school's owner or coordinator
              can invite the Kakshya account you already use.
            </p>
            <ol className="mt-6 space-y-4 border-l-2 border-[#DCE7F8] pl-5 text-[13px] leading-6 text-ink">
              <li><span className="font-semibold">1. Share your Kakshya login email</span> with your school administrator.</li>
              <li><span className="font-semibold">2. Ask them to send an invitation</span> from their institution's People section.</li>
              <li><span className="font-semibold">3. Return here to accept it.</span> Invitations appear on your Institutions page once issued.</li>
            </ol>
            <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-line pt-5">
              <Link className={secondaryClass} to="/settings/profile">
                Check my account email
              </Link>
              <button type="button" onClick={backToOptions}
                className="focus-ring text-[13px] font-semibold text-brand hover:underline">
                Choose another path
              </button>
            </div>
          </div>
        ) : null}

        {showForm && step === 'details' ? (
          <form onSubmit={showReview} className="px-5 py-6 sm:px-9 sm:py-8">
            <button type="button" onClick={backToOptions}
              className="focus-ring mb-6 inline-flex items-center gap-2 text-[13px] font-semibold text-brand hover:underline">
              <ArrowLeft size={16} aria-hidden="true"/> Back to choices
            </button>
            <div className="mb-6">
              <h2 className="text-[20px] font-semibold tracking-tight text-ink">Tell us about your school</h2>
              <p className="mt-1 text-[13px] leading-5 text-muted">Three details to get started. No payment required.</p>
            </div>
            {emailVerified === false ? (
              <div role="status" className="mb-6 flex items-start gap-3 rounded-xl border border-[#DCE6F6] bg-[#F6F9FE] p-4">
                <ShieldCheck size={19} className="mt-0.5 shrink-0 text-brand"/>
                <div className="text-[13px] leading-5 text-ink">
                  <p className="font-semibold">Before you apply, verify your Kakshya account email.</p>
                  <p className="mt-1 text-muted">This is separate from the school's contact email below.</p>
                  <Link to="/settings/profile" className="focus-ring mt-2 inline-block font-semibold text-brand underline">
                    Verify your account email in Settings
                  </Link>
                </div>
              </div>
            ) : null}
            {latest?.status === 'declined' ? (
              <div role="status" className="mb-6 rounded-xl border border-line bg-subtle p-4 text-[13px] leading-6 text-muted">
                Your previous request was declined. You can apply again with corrected details,
                or <Link to="/support" className="font-semibold text-brand underline">contact support</Link>.
              </div>
            ) : null}

            <div className="space-y-5">
              <div>
                <label htmlFor="institution-request-name" className={labelClass}>School or college name</label>
                <input ref={firstInputRef} id="institution-request-name" className={inputClass}
                  type="text" required minLength={2} maxLength={180} autoComplete="organization"
                  placeholder="e.g. Everest Academy" value={name}
                  aria-invalid={Boolean(formErrors.name)} aria-describedby={formErrors.name ? 'school-name-error' : undefined}
                  onChange={(event) => { setName(event.target.value); setFormErrors((old) => ({ ...old, name: '' })) }}/>
                {formErrors.name ? <p role="alert" id="school-name-error" className="mt-1 text-[12px] text-danger">{formErrors.name}</p> : null}
              </div>

              <div className="grid gap-5 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,0.9fr)]">
                <div className="min-w-0">
                  <label htmlFor="institution-request-email" className={labelClass}>School contact email</label>
                  <input ref={emailInputRef} id="institution-request-email" className={inputClass}
                    type="email" required maxLength={254} autoComplete="off"
                    placeholder="e.g. office@school.edu.np" value={email}
                    aria-invalid={Boolean(formErrors.email)}
                    aria-describedby={formErrors.email ? 'school-email-help school-email-error' : 'school-email-help'}
                    onChange={(event) => { setEmail(event.target.value); setFormErrors((old) => ({ ...old, email: '' })) }}/>
                  <p id="school-email-help" className={helpClass}>
                    An address where your school can receive messages. It can differ from your Kakshya login email.
                  </p>
                  {formErrors.email ? <p role="alert" id="school-email-error" className="mt-1 text-[12px] text-danger">{formErrors.email}</p> : null}
                </div>
                <div className="min-w-0">
                  <label htmlFor="institution-request-teachers" className={labelClass}>Number of teachers</label>
                  <input ref={seatsInputRef} id="institution-request-teachers" className={inputClass}
                    type="number" min="1" max="500" step="1" required
                    placeholder="e.g. 12" value={seats}
                    aria-invalid={Boolean(formErrors.seats)}
                    aria-describedby={formErrors.seats ? 'teacher-help teacher-error' : 'teacher-help'}
                    onChange={(event) => { setSeats(event.target.value); setFormErrors((old) => ({ ...old, seats: '' })) }}/>
                  <p id="teacher-help" className={helpClass}>Estimate only (1–500). No payment now.</p>
                  {formErrors.seats ? <p role="alert" id="teacher-error" className="mt-1 text-[12px] text-danger">{formErrors.seats}</p> : null}
                </div>
              </div>
            </div>

            <details className="group mt-6 rounded-xl border border-line">
              <summary className="focus-ring flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-[13px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                Add your school's website or a note
                <span className="text-[12px] font-normal text-muted">(optional)</span>
                <ChevronDown size={16} aria-hidden="true" className="ml-auto shrink-0 text-muted transition-transform group-open:rotate-180"/>
              </summary>
              <div className="border-t border-line p-4">
                <label className={labelClass} htmlFor="institution-request-note">Anything else we should know?</label>
                <textarea id="institution-request-note" className={inputClass + ' min-h-[92px] py-3'}
                  value={message} maxLength={1000}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Website, background or how your school plans to use Kakshya."/>
              </div>
            </details>

            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <p className="text-[12px] text-muted">Step 1 of 2</p>
              <button type="submit" className={primaryClass + ' w-full sm:w-auto'}>
                Continue to review <ArrowRight size={17}/>
              </button>
            </div>
          </form>
        ) : null}

        {showForm && step === 'review' ? (
          <div className="px-5 py-6 sm:px-9 sm:py-8">
            <h2 tabIndex={-1} ref={reviewHeadingRef}
              className="focus:outline-none text-[20px] font-semibold tracking-tight text-ink">
              Review your request
            </h2>
            <p className="mt-1 text-[13px] leading-6 text-muted">
              Check that the school name and contact details are correct.
            </p>
            <dl className="mt-6 divide-y divide-line rounded-xl border border-line px-4 sm:px-5">
              <div className="py-4">
                <dt className="text-[12px] text-muted">School or college</dt>
                <dd className="mt-1 text-[14px] font-semibold text-ink">{name.trim()}</dd>
              </div>
              <div className="py-4">
                <dt className="text-[12px] text-muted">School contact email</dt>
                <dd className="mt-1 break-all text-[14px] font-semibold text-ink">{email.trim()}</dd>
              </div>
              <div className="py-4">
                <dt className="text-[12px] text-muted">Teachers</dt>
                <dd className="mt-1 text-[14px] font-semibold text-ink">{seats}</dd>
              </div>
              {message.trim() ? (
                <div className="py-4">
                  <dt className="text-[12px] text-muted">Additional note</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-[13px] text-ink">{message.trim()}</dd>
                </div>
              ) : null}
            </dl>
            <div className="mt-5 rounded-xl bg-subtle p-4">
              <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <ShieldCheck size={16} className="text-brand"/> What happens next
              </p>
              <p className="mt-1 text-[12px] leading-6 text-muted">
                Kakshya reviews your school and your authority to represent it. There is no payment
                or immediate activation. Return to this page to check the decision.
              </p>
            </div>
            {emailVerified === false ? (
              <p role="status" className="mt-5 text-[13px] leading-6 text-ink">
                Please <Link to="/settings/profile" className="font-semibold text-brand underline">
                  Verify your account email in Settings
                </Link> before you submit.
              </p>
            ) : null}
            {submitError ? (
              <div role="alert" className="mt-5 rounded-xl border border-danger/25 bg-danger-soft p-4">
                <p className="text-[13px] font-semibold text-danger">{submitError}</p>
                {submitError.toLowerCase().includes('verify') ? (
                  <Link to="/settings/profile" className="mt-2 inline-block text-[13px] font-semibold text-brand underline">
                    Verify your account email in Settings
                  </Link>
                ) : null}
              </div>
            ) : null}
            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <button type="button" onClick={editDetails} disabled={busy} className={secondaryClass}>
                <ArrowLeft size={16}/> Edit details
              </button>
              <button type="button" onClick={submit} disabled={busy || emailVerified === false}
                className={primaryClass + ' w-full sm:w-auto'}>
                {busy ? 'Sending request…' : 'Submit request'}
                {!busy ? <ArrowRight size={17}/> : null}
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {showForm ? (
        <p className="mx-auto mt-5 max-w-[700px] text-center text-[12px] leading-5 text-muted">
          Already part of a school using Kakshya? Ask its administrator to invite your account.
          You don't need to apply again.
        </p>
      ) : null}
    </section>
  )
}
