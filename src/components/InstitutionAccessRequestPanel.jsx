import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, ChevronDown,
  Clock3, Loader2, RefreshCw, ShieldCheck,
} from 'lucide-react'
import { listMyInstitutionAccessRequests, requestInstitutionAccess } from '../lib/institutionApi'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { InstitutionIntentChooser, JoinInstitutionGuide } from './InstitutionEntryChoice'
import { getInstitutionApplicantState, normalizeContactPhone, validateInstitutionDraft } from '../lib/institutionOnboardingFlow'
import { announceInstitutionRequestChange } from '../lib/institutionNavigation'

const inputClass = 'focus-ring mt-2 block min-h-12 w-full rounded-xl border border-[#C6D3E5] bg-white px-4 text-[15px] font-medium text-ink placeholder:font-normal placeholder:text-[#64748B] transition-[border-color,box-shadow] duration-150 focus:border-brand'
const labelClass = 'block text-[14px] font-semibold text-ink'
const helpClass = 'mt-1.5 text-[13px] leading-5 text-[#475569]'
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
          <span className={'truncate text-[14px] font-semibold ' + (step === 'details' ? 'text-ink' : 'text-muted')}>
            School details
          </span>
        </div>
        <span className="h-px w-5 shrink-0 bg-line sm:w-12" aria-hidden="true"/>
        <div role="listitem" className="flex min-w-0 flex-1 items-center gap-2.5" aria-current={step === 'review' ? 'step' : undefined}>
          <span className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ' +
            (step === 'review' ? 'bg-brand text-white' : 'bg-subtle text-muted')}>2</span>
          <span className={'truncate text-[14px] font-semibold ' + (step === 'review' ? 'text-ink' : 'text-muted')}>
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
    <div className="institution-step-enter px-5 py-7 sm:px-8 sm:py-9">
      <span className={'flex h-12 w-12 items-center justify-center rounded-2xl ' +
        (approved ? 'bg-success-soft text-success-strong' : 'bg-brand-soft text-brand')}>
        {approved ? <CheckCircle2 size={24}/> : <Clock3 size={24}/>}
      </span>
      <p className="mt-5 text-[13px] font-semibold uppercase tracking-[0.1em] text-[#475569]">
        {approved ? 'Access approved' : 'Review pending'}
      </p>
      <h2 className="mt-1 text-[22px] font-semibold tracking-tight text-ink">
        {approved ? 'Your institution is approved' : 'Request received'}
      </h2>
      <p className="mt-2 text-[15px] leading-6 text-[#475569]">
        {approved
          ? 'Open your institution workspace to get started.'
          : 'Kakshya will verify the institution and your authority before enabling access.'}
      </p>
      <div className="mt-6 rounded-xl border border-line bg-subtle px-4 py-3.5">
        <p className="text-[14px] font-semibold text-ink">{record.institution_name}</p>
        <p className="mt-1 text-[13px] text-[#475569]">
          {record.requested_teacher_seats} estimated teacher seats
          {requestDate(record.created_at) ? ' · Submitted ' + requestDate(record.created_at) : ''}
        </p>
        {record.contact_email || record.contact_phone ? (
          <p className="mt-2 break-words text-[13px] text-[#475569]">
            Contact: {[record.contact_email, record.contact_phone].filter(Boolean).join(' · ')}
          </p>
        ) : null}
        {record.id ? (
          <details className="mt-3 text-[12px] text-muted">
            <summary className="focus-ring inline-flex min-h-7 cursor-pointer items-center font-medium text-brand">Request reference</summary>
            <code className="mt-1 block select-all break-all text-[12px] text-ink">{record.id}</code>
          </details>
        ) : null}
      </div>
      {approved ? (
        <button type="button" onClick={() => onApproved?.()} className={primaryClass + ' mt-6'}>
          Open institution workspace <ArrowRight size={17}/>
        </button>
      ) : (
        <div className="mt-5">
          <p className="mb-4 text-[13px] leading-6 text-[#475569]">
            We may contact you to confirm the details. Check this page for updates.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={onRefresh} disabled={working} className={secondaryClass}>
              <RefreshCw size={16}/> Check status
            </button>
            <Link className="focus-ring text-[13px] font-semibold text-brand hover:underline" to="/support">
              Need to correct your request?
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}

function DeclinedRequest({ record, onApply, onJoin }) {
  return (
    <div className="institution-step-enter px-5 py-7 sm:px-8 sm:py-9">
      <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">Application update</p>
      <h2 className="mt-2 text-[22px] font-semibold tracking-tight text-ink">We couldn't approve this request</h2>
      <p className="mt-2 max-w-[560px] text-[14px] leading-6 text-[#475569]">
        You can correct the details and apply again, or contact Kakshya support.
      </p>
      <div className="mt-5 rounded-xl border border-line bg-subtle px-4 py-3">
        <p className="text-[14px] font-semibold text-ink">{record.institution_name}</p>
        <p className="mt-1 text-[12px] text-muted">
          {requestDate(record.reviewed_at || record.created_at)
            ? 'Updated ' + requestDate(record.reviewed_at || record.created_at)
            : 'Previous institution application'}
        </p>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="button" onClick={onApply} className={primaryClass}>
          Update and apply again <ArrowRight size={16} aria-hidden="true"/>
        </button>
        <Link to="/support" className={secondaryClass}>Contact support</Link>
      </div>
      <button type="button" onClick={onJoin}
        className="focus-ring mt-5 text-[13px] font-semibold text-brand hover:underline">
        Joining an existing institution instead?
      </button>
    </div>
  )
}

export default function InstitutionAccessRequestPanel({ onApproved }) {
  const [accountId, setAccountId] = useState(() => getAuthSession()?.userId || '')
  const [emailVerified, setEmailVerified] = useState(() => getAuthSession()?.emailVerified)
  const [history, setHistory] = useState([])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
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
  const joinHeadingRef = useRef(null)
  const firstInputRef = useRef(null)
  const submissionInFlightRef = useRef(false)
  const emailInputRef = useRef(null)
  const phoneInputRef = useRef(null)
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
    } else if (step === 'join') {
      joinHeadingRef.current?.focus()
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

  function beginApplication() {
    returnFocusRef.current = true
    setStep('details')
  }

  function applyStatus(result) {
    if (!result.ok) {
      setHistory([])
      setStatusError(result.error || 'Your application status could not be checked.')
      announceInstitutionRequestChange()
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
    announceInstitutionRequestChange()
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
    setPhone('')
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
    const check = validateInstitutionDraft({ name, email, phone, seats, message })
    if (!check.ok) {
      setFormErrors(check.errors)
      if (check.errors.name) firstInputRef.current?.focus()
      else if (check.errors.email) emailInputRef.current?.focus()
      else if (check.errors.phone) phoneInputRef.current?.focus()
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
    const check = validateInstitutionDraft({ name, email, phone, seats, message })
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
    announceInstitutionRequestChange()
  }

  const pending = history.find((item) => item.status === 'pending')
  const latest = history[0]
  const state = getInstitutionApplicantState({ loading, error: statusError, history })
  const showForm = !loading && !statusError && Boolean(accountId) && (state === 'applying' || state === 'declined')

  return (
    <section aria-labelledby="request-institution-access-heading" className="mx-auto w-full max-w-[820px] pb-8">
      <header className="mb-7">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-brand">
          <Building2 size={16} aria-hidden="true"/>
          <span>Institutions on Kakshya</span>
        </div>
        <h1 id="request-institution-access-heading"
          ref={startHeadingRef} tabIndex={-1}
          className="mt-3 text-[29px] font-semibold leading-tight tracking-[-0.035em] text-ink focus:outline-none sm:text-[36px]">
          {showForm && (step === 'start' || step === 'join')
            ? 'Institution access'
            : 'Request institution access'}
        </h1>
        <p className="mt-2 max-w-[630px] text-[15px] leading-6 text-[#475569]">
          {showForm && (step === 'start' || step === 'join')
            ? 'Request access or join your institution.'
            : 'For authorized representatives. Every request is reviewed.'}
        </p>
      </header>

      <div className="overflow-hidden rounded-[20px] border border-[#DEE6F1] bg-white shadow-[0_16px_48px_rgba(27,49,87,0.055)]">
        {showForm && (step === 'details' || step === 'review')
          ? <ApplicationProgress step={step}/> : null}

        {loading ? (
          <p role="status" className="px-6 py-9 text-[14px] text-[#475569] sm:px-9">
            Checking for existing applications…
          </p>
        ) : null}

        {!accountId && !loading ? (
          <div className="px-6 py-8 sm:px-9">
            <h2 className="text-[18px] font-semibold text-ink">Sign in to continue</h2>
            <p className="mt-2 text-[14px] text-[#475569]">
              You need a Kakshya account to request access for your school.
            </p>
          </div>
        ) : null}

        {!loading && statusError && step !== 'join' ? (
          <div role="alert" className="institution-step-enter px-6 py-8 sm:px-9">
            <h2 className="text-[19px] font-semibold text-ink">We couldn't check your application</h2>
            <p className="mt-2 text-[14px] leading-6 text-[#475569]">{statusError}</p>
            <p className="mt-2 text-[14px] text-[#475569]">
              Please retry before submitting another request.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={refresh} className={primaryClass}>
                <RefreshCw size={16}/> Check again
              </button>
              <Link to="/support" className={secondaryClass}>Contact support</Link>
              <button type="button" onClick={() => setStep('join')}
                className="focus-ring text-[13px] font-semibold text-brand hover:underline">
                Joining an existing school?
              </button>
            </div>
          </div>
        ) : null}

        {!loading && !statusError && pending ? (
          <RequestStatus record={pending} onRefresh={refresh} working={loading || busy}/>
        ) : null}

        {!loading && !statusError && !pending && latest?.status === 'approved' ? (
          <RequestStatus record={latest} onApproved={onApproved}/>
        ) : null}

        {showForm && latest?.status === 'declined' && step === 'start' ? (
          <DeclinedRequest record={latest} onApply={beginApplication} onJoin={() => setStep('join')}/>
        ) : null}

        {showForm && step === 'start' && latest?.status !== 'declined' ? (
          <InstitutionIntentChooser onApply={beginApplication}
            onJoin={() => setStep('join')}/>
        ) : null}

        {(showForm || (!loading && statusError && Boolean(accountId))) && step === 'join' ? (
          <JoinInstitutionGuide onBack={backToOptions} headingRef={joinHeadingRef}/>
        ) : null}

        {showForm && step === 'details' ? (
          <form onSubmit={showReview} className="institution-step-enter px-5 py-6 sm:px-9 sm:py-8">
            <button type="button" onClick={backToOptions}
              className="focus-ring mb-6 inline-flex items-center gap-2 text-[13px] font-semibold text-brand hover:underline">
              <ArrowLeft size={16} aria-hidden="true"/> Back to choices
            </button>
            <div className="mb-6">
              <h2 className="text-[20px] font-semibold tracking-tight text-ink">About your institution</h2>
              <p className="mt-1 text-[14px] leading-5 text-[#475569]">Tell us how we can reach your institution. No payment required.</p>
              {getAuthSession()?.email ? (
                <p className="mt-3 text-[12px] leading-5 text-[#64748B]">
                  Applying as <span className="font-semibold text-ink">{getAuthSession()?.name || 'Kakshya account'}</span>
                  {' · '}{getAuthSession()?.email}
                </p>
              ) : null}
            </div>
            {emailVerified === false ? (
              <div role="status" className="mb-6 flex items-start gap-3 rounded-xl border border-[#DCE6F6] bg-[#F6F9FE] p-4">
                <ShieldCheck size={19} className="mt-0.5 shrink-0 text-brand"/>
                <div className="text-[13px] leading-5 text-ink">
                  <p className="font-semibold">Before you apply, verify your Kakshya account email.</p>
                  <p className="mt-1 text-[#475569]">This is separate from the school's contact email below.</p>
                  <Link to="/settings/profile" className="focus-ring mt-2 inline-block font-semibold text-brand underline">
                    Verify your account email in Settings
                  </Link>
                </div>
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

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="min-w-0">
                  <label htmlFor="institution-request-email" className={labelClass}>School contact email</label>
                  <input ref={emailInputRef} id="institution-request-email" className={inputClass}
                    type="email" required maxLength={254} autoComplete="off"
                    placeholder="e.g. office@school.edu.np" value={email}
                    aria-invalid={Boolean(formErrors.email)}
                    aria-describedby={formErrors.email ? 'school-email-help school-email-error' : 'school-email-help'}
                    onChange={(event) => { setEmail(event.target.value); setFormErrors((old) => ({ ...old, email: '' })) }}/>
                  <p id="school-email-help" className={helpClass}>
                    For follow-up and verification. A school domain is not required.
                  </p>
                  {formErrors.email ? <p role="alert" id="school-email-error" className="mt-1 text-[13px] text-danger">{formErrors.email}</p> : null}
                </div>
                <div className="min-w-0">
                  <label htmlFor="institution-request-phone" className={labelClass}>School contact phone number</label>
                  <input ref={phoneInputRef} id="institution-request-phone" className={inputClass}
                    type="tel" inputMode="tel" autoComplete="tel" maxLength={40} required
                    placeholder="+977 9812345678" value={phone}
                    aria-invalid={Boolean(formErrors.phone)}
                    aria-describedby={formErrors.phone ? 'school-phone-help school-phone-error' : 'school-phone-help'}
                    onChange={(event) => { setPhone(event.target.value); setFormErrors((old) => ({ ...old, phone: '' })) }}/>
                  <p id="school-phone-help" className={helpClass}>
                    Include a country code (+977 for Nepal).
                  </p>
                  {formErrors.phone ? <p role="alert" id="school-phone-error" className="mt-1 text-[13px] text-danger">{formErrors.phone}</p> : null}
                </div>
              </div>
              <div className="max-w-[260px]">
                <label htmlFor="institution-request-teachers" className={labelClass}>Number of teachers</label>
                <input ref={seatsInputRef} id="institution-request-teachers" className={inputClass}
                    type="number" min="1" max="500" step="1" required
                    placeholder="e.g. 12" value={seats}
                    aria-invalid={Boolean(formErrors.seats)}
                    aria-describedby={formErrors.seats ? 'teacher-help teacher-error' : 'teacher-help'}
                    onChange={(event) => { setSeats(event.target.value); setFormErrors((old) => ({ ...old, seats: '' })) }}/>
                  <p id="teacher-help" className={helpClass}>Estimate only (1–500).</p>
                {formErrors.seats ? <p role="alert" id="teacher-error" className="mt-1 text-[13px] text-danger">{formErrors.seats}</p> : null}
              </div>
            </div>

            <details className="group mt-6 rounded-xl border border-line">
              <summary className="focus-ring flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-[13px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                Location, website or note
                <span className="text-[13px] font-normal text-[#475569]">(optional)</span>
                <ChevronDown size={16} aria-hidden="true" className="ml-auto shrink-0 text-muted transition-transform group-open:rotate-180"/>
              </summary>
              <div className="border-t border-line p-4">
                <label className={labelClass} htmlFor="institution-request-note">Anything helpful for verification?</label>
                <textarea id="institution-request-note" className={inputClass + ' min-h-[92px] py-3'}
                  value={message} maxLength={1000}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="City or district, website, or your role."/>
                <p className="mt-2 text-[12px] text-muted">Please do not include student names or private records.</p>
              </div>
            </details>

            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <p className="text-[13px] text-[#475569]">Step 1 of 2</p>
              <button type="submit" className={primaryClass + ' w-full sm:w-auto'}>
                Continue to review <ArrowRight size={17}/>
              </button>
            </div>
          </form>
        ) : null}

        {showForm && step === 'review' ? (
          <div className="institution-step-enter px-5 py-6 sm:px-9 sm:py-8">
            <h2 tabIndex={-1} ref={reviewHeadingRef}
              className="focus:outline-none text-[20px] font-semibold tracking-tight text-ink">
              Review your request
            </h2>
            <p className="mt-1 text-[14px] leading-6 text-[#475569]">
              Check your institution and contact details before sending.
            </p>
            <dl className="mt-6 divide-y divide-line rounded-xl border border-line px-4 sm:px-5">
              <div className="py-4">
                <dt className="text-[13px] text-[#475569]">School or college</dt>
                <dd className="mt-1 text-[14px] font-semibold text-ink">{name.trim()}</dd>
              </div>
              <div className="py-4">
                <dt className="text-[13px] text-[#475569]">School contact email</dt>
                <dd className="mt-1 break-all text-[14px] font-semibold text-ink">{email.trim()}</dd>
              </div>
              <div className="py-4">
                <dt className="text-[13px] text-[#475569]">Contact phone</dt>
                <dd className="mt-1 text-[15px] font-semibold text-ink">{normalizeContactPhone(phone)}</dd>
              </div>
              <div className="py-4">
                <dt className="text-[13px] text-[#475569]">Teachers</dt>
                <dd className="mt-1 text-[14px] font-semibold text-ink">{seats}</dd>
              </div>
              {message.trim() ? (
                <div className="py-4">
                  <dt className="text-[13px] text-[#475569]">Additional note</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-[13px] text-ink">{message.trim()}</dd>
                </div>
              ) : null}
            </dl>
            <div className="mt-5 rounded-xl bg-subtle p-4">
              <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <ShieldCheck size={16} className="text-brand"/> What happens next
              </p>
              <p className="mt-1 text-[13px] leading-6 text-[#475569]">
                We review the institution and your authority. This request does not activate access
                or charge you. Track its status here.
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
                {busy ? <Loader2 size={17} className="motion-safe:animate-spin" aria-hidden="true"/> : <ArrowRight size={17} aria-hidden="true"/>}
                {busy ? 'Sending request…' : 'Submit request'}
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {showForm ? (
        <p className="mx-auto mt-5 max-w-[700px] text-center text-[13px] leading-5 text-[#475569]">
          Already part of a school using Kakshya? Ask its administrator to invite your account.
          You don't need to apply again.
        </p>
      ) : null}
    </section>
  )
}
