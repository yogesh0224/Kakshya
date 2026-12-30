import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Building2, Check, Minus, Plus, Loader2, RefreshCw } from 'lucide-react'
import { listMyInstitutionAccessRequests, requestInstitutionAccess } from '../lib/institutionApi'
import { announceInstitutionRequestChange } from '../lib/institutionNavigation'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { InstitutionIntentChooser, JoinInstitutionGuide } from './InstitutionEntryChoice'
import {
  getInstitutionApplicantState,
  normalizeContactPhone,
  validateInstitutionDraft,
} from '../lib/institutionOnboardingFlow'

import { select } from 'd3-selection'
import 'd3-transition'
import { easeCubicOut } from 'd3-ease'
import { useReducedMotion } from './landing/lessonMotion'
import '../styles/InstitutionRequest.css'

const primaryClass =
  'focus-ring inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-[14px] font-semibold text-white transition-colors hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50'
const secondaryClass =
  'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[13px] font-semibold text-ink hover:bg-subtle disabled:opacity-50'

function requestDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
}

function ApplicationProgress({ step, onEdit, busy }) {
  const active = ['details', 'review', 'status'].indexOf(step)
  return (
    <nav aria-label="Application progress">
      {['Details', 'Review', 'Status'].map((label, index) => (
        <button
          type="button"
          key={label}
          aria-current={active === index ? 'step' : undefined}
          disabled={busy || index !== 0 || step !== 'review'}
          onClick={onEdit}
        >
          {index < active ? <Check /> : '0' + (index + 1)} <b>{label}</b>
        </button>
      ))}
      <i className="ink" />
    </nav>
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
  const direct = useLocation().state?.requestAccess === true
  const [step, setStep] = useState('start')
  const [noteOpen, setNoteOpen] = useState(false)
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

  useEffect(
    () =>
      subscribeToAuthChanges(() => {
        const session = getAuthSession()
        setAccountId(session?.userId || '')
        setEmailVerified(session?.emailVerified)
      }),
    [],
  )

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
      return
    }
    if (
      !Array.isArray(result.data?.results) ||
      !result.data.results.every(
        (item) => item && typeof item === 'object' && ['pending', 'approved', 'declined'].includes(item.status),
      )
    ) {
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
    setStep(direct ? 'details' : 'start')
    setNoteOpen(false)
    returnFocusRef.current = false
    setSubmitError('')
    setFormErrors({})
    setStatusError('')
    setBusy(false)
    submissionInFlightRef.current = false
    setLoading(Boolean(accountId))
    if (accountId) {
      listMyInstitutionAccessRequests().then((result) => {
        if (!active || sequence !== sequenceRef.current || getAuthSession()?.userId !== accountId) return
        applyStatus(result)
        setLoading(false)
      })
    }
    return () => {
      active = false
    }
  }, [accountId, direct])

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
    if (
      busy ||
      submissionInFlightRef.current ||
      loading ||
      statusError ||
      emailVerified === false ||
      step !== 'review' ||
      !userId ||
      getAuthSession()?.userId !== userId
    )
      return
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
    if (
      !result.data ||
      typeof result.data.id !== 'string' ||
      !['pending', 'approved'].includes(result.data.status)
    ) {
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
  const showForm = !loading && !statusError && Boolean(accountId) && state === 'applying'

  const record = pending || (latest?.status === 'approved' ? latest : null)
  const applying = showForm && (step === 'details' || step === 'review')
  const stage = loading || statusError || !accountId ? null : record ? 'status' : applying ? step : null
  const root = useRef(null)
  const reduced = useReducedMotion()

  const noteRef = useRef(null)
  const statusHeading = useRef(null)
  const previous = useRef(null)

  useLayoutEffect(() => {
    const forward = previous.current !== 'review' || stage !== 'details'
    previous.current = stage
    if (!stage) return
    const panel = select(root.current)
    const rows = panel.selectAll('.enter')
    const line = panel.select('.ink')
    const tick = panel.select('.tick')
    const offset = { details: '0%', review: '33.333%', status: '66.667%' }[stage]
    if (stage === 'status') statusHeading.current?.focus({ preventScroll: true })
    if (reduced) {
      rows.style('opacity', null).style('transform', null)
      line.style('left', offset)
      tick.attr('stroke-dashoffset', 0)
      return
    }
    rows
      .style('opacity', 0)
      .style('transform', forward ? 'translateY(9px)' : 'translateY(-6px)')
      .transition()
      .delay((_, i) => 35 * i)
      .duration(310)
      .ease(easeCubicOut)
      .style('opacity', 1)
      .style('transform', 'translateY(0px)')
    line.transition().duration(430).ease(easeCubicOut).style('left', offset)
    tick.attr('stroke-dashoffset', 1).transition().delay(150).duration(440).attr('stroke-dashoffset', 0)
    return () => {
      rows.interrupt()
      line.interrupt()
      tick.interrupt()
    }
  }, [stage, reduced])

  useLayoutEffect(() => {
    const node = noteRef.current
    if (!node || reduced) return
    const box = select(node)
    box
      .style('height', '0px')
      .transition()
      .duration(240)
      .ease(easeCubicOut)
      .style('height', node.scrollHeight + 'px')
      .on('end', () => box.style('height', null))
    return () => box.interrupt().style('height', null)
  }, [noteOpen, stage, reduced])

  if (stage)
    return (
      <section ref={root} className="institution-request" aria-labelledby="request-institution-access-heading">
        <div className="intro">
          <h1 id="request-institution-access-heading">
            Request
            <br />
            <span>institution access</span>
          </h1>
          <ApplicationProgress step={stage} onEdit={editDetails} busy={busy} />
        </div>
        <div className="sheet" key={stage}>
          {record ? (
            <>
              <div className="title enter">
                <h2 tabIndex={-1} ref={statusHeading}>
                  {pending ? 'Awaiting review' : 'Access approved'}
                </h2>
                <svg viewBox="0 0 32 32" aria-hidden="true">
                  <path
                    className="tick"
                    pathLength="1"
                    strokeDasharray="1"
                    d="M5 16L12 23L27 8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <p className="enter status">
                <strong>{record.institution_name}</strong>
                {pending ? ' is waiting for verification.' : ' is ready for setup.'}
              </p>
              <dl className="receipt">
                <div className="enter">
                  <dt>Submitted</dt>
                  <dd>{requestDate(record.created_at) || '—'}</dd>
                </div>
                {record.contact_email && (
                  <div className="enter">
                    <dt>Contact email</dt>
                    <dd>{record.contact_email}</dd>
                  </div>
                )}
                {record.contact_phone && (
                  <div className="enter">
                    <dt>Contact phone</dt>
                    <dd>{record.contact_phone}</dd>
                  </div>
                )}
                <div className="enter">
                  <dt>Teachers</dt>
                  <dd>{record.requested_teacher_seats}</dd>
                </div>
                {record.message && (
                  <div className="enter">
                    <dt>Note</dt>
                    <dd>{record.message}</dd>
                  </div>
                )}
              </dl>
              <div className="actions enter">
                <Link className="link" to="/support">
                  Contact support
                </Link>
                {pending ? (
                  <button type="button" className="primary" onClick={refresh}>
                    <RefreshCw /> Check status
                  </button>
                ) : (
                  <button type="button" className="primary" onClick={onApproved}>
                    Open workspace <ArrowRight />
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="title enter">
                <h2 ref={reviewHeadingRef} tabIndex={-1}>
                  {stage === 'details' ? 'Institution details' : 'Review request'}
                </h2>
                {stage === 'details' && (
                  <button type="button" className="link" onClick={backToOptions}>
                    <ArrowLeft />
                    Options
                  </button>
                )}
              </div>
              {emailVerified === false && (
                <p role="status" className="warning">
                  <Link className="link" to="/settings/profile">
                    Verify your account email in Settings
                  </Link>{' '}
                  before submitting.
                </p>
              )}
              {stage === 'details' ? (
                <form onSubmit={showReview} noValidate>
                  {latest?.status === 'declined' && (
                    <p role="status">
                      Your last request was declined. Update the details to apply again or{' '}
                      <Link className="link" to="/support">
                        contact support
                      </Link>
                      .
                    </p>
                  )}
                  <div className="enter">
                    <label htmlFor="institution-request-name">Institution name</label>
                    <input
                      ref={firstInputRef}
                      id="institution-request-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={180}
                      autoComplete="organization"
                      placeholder="Everest Academy"
                      value={name}
                      aria-invalid={Boolean(formErrors.name)}
                      aria-describedby={formErrors.name ? 'school-name-error' : undefined}
                      onChange={(event) => {
                        setName(event.target.value)
                        setFormErrors((old) => ({ ...old, name: '' }))
                      }}
                    />
                    {formErrors.name ? (
                      <p role="alert" id="school-name-error" className="mt-1 text-[12px] text-danger">
                        {formErrors.name}
                      </p>
                    ) : null}
                  </div>
                  <div className="enter">
                    <label htmlFor="institution-request-email">Contact email</label>
                    <input
                      ref={emailInputRef}
                      id="institution-request-email"
                      type="email"
                      required
                      maxLength={254}
                      autoComplete="off"
                      placeholder="office@school.edu.np"
                      value={email}
                      aria-invalid={Boolean(formErrors.email)}
                      aria-describedby={
                        formErrors.email ? 'school-email-help school-email-error' : 'school-email-help'
                      }
                      onChange={(event) => {
                        setEmail(event.target.value)
                        setFormErrors((old) => ({ ...old, email: '' }))
                      }}
                    />
                    <p id="school-email-help" className="sr-only">
                      An address where your school can receive messages. It can differ from your Kakshya login
                      email.
                    </p>
                    {formErrors.email ? (
                      <p role="alert" id="school-email-error" className="mt-1 text-[13px] text-danger">
                        {formErrors.email}
                      </p>
                    ) : null}
                  </div>
                  <div className="pair enter">
                    <div className="min-w-0">
                      <label htmlFor="institution-request-phone">Phone number</label>
                      <input
                        ref={phoneInputRef}
                        id="institution-request-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        maxLength={40}
                        required
                        placeholder="+977 9812345678"
                        value={phone}
                        aria-invalid={Boolean(formErrors.phone)}
                        aria-describedby={
                          formErrors.phone ? 'school-phone-help school-phone-error' : 'school-phone-help'
                        }
                        onChange={(event) => {
                          setPhone(event.target.value)
                          setFormErrors((old) => ({ ...old, phone: '' }))
                        }}
                      />
                      <p id="school-phone-help" className="sr-only">
                        Include country code (+977 for Nepal). Our review team can call you about this application.
                      </p>
                      {formErrors.phone ? (
                        <p role="alert" id="school-phone-error" className="mt-1 text-[13px] text-danger">
                          {formErrors.phone}
                        </p>
                      ) : null}
                    </div>
                    <div className="min-w-0">
                      <label htmlFor="institution-request-teachers">Teachers</label>
                      <input
                        ref={seatsInputRef}
                        id="institution-request-teachers"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="500"
                        step="1"
                        required
                        placeholder="12"
                        value={seats}
                        aria-invalid={Boolean(formErrors.seats)}
                        aria-describedby={formErrors.seats ? 'teacher-help teacher-error' : 'teacher-help'}
                        onChange={(event) => {
                          setSeats(event.target.value)
                          setFormErrors((old) => ({ ...old, seats: '' }))
                        }}
                      />
                      <p id="teacher-help" className="sr-only">
                        Estimate only (1–500).
                      </p>
                      {formErrors.seats ? (
                        <p role="alert" id="teacher-error" className="mt-1 text-[13px] text-danger">
                          {formErrors.seats}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="enter">
                    <button
                      type="button"
                      className="link more"
                      aria-expanded={noteOpen}
                      onClick={() => setNoteOpen(!noteOpen)}
                    >
                      {noteOpen ? <Minus /> : <Plus />}
                      {noteOpen
                        ? 'Hide website or note'
                        : message
                          ? 'Show website or note'
                          : 'Add website or note'}
                    </button>
                    {noteOpen && (
                      <div className="note" ref={noteRef}>
                        <label htmlFor="institution-request-note">Website or note</label>
                        <textarea
                          id="institution-request-note"
                          maxLength={1000}
                          value={message}
                          onChange={(event) => setMessage(event.target.value)}
                        />
                      </div>
                    )}
                  </div>
                  <div className="actions enter">
                    <span>No payment required</span>
                    <button type="submit" className="primary">
                      Review details <ArrowRight />
                    </button>
                  </div>
                </form>
              ) : (
                <div className="review">
                  <dl className="receipt">
                    <div className="enter">
                      <dt>Institution name</dt>
                      <dd>{name.trim()}</dd>
                    </div>
                    <div className="enter">
                      <dt>Contact email</dt>
                      <dd>{email.trim()}</dd>
                    </div>
                    <div className="enter">
                      <dt>Contact phone</dt>
                      <dd>{normalizeContactPhone(phone)}</dd>
                    </div>
                    <div className="enter">
                      <dt>Teachers</dt>
                      <dd>{Number(seats)}</dd>
                    </div>
                    {message.trim() && (
                      <div className="enter">
                        <dt>Website or note</dt>
                        <dd>{message.trim()}</dd>
                      </div>
                    )}
                  </dl>
                  <p className="enter">
                    Kakshya checks your authority to represent this institution. No payment is taken.
                  </p>
                  {submitError && (
                    <p role="alert">
                      {submitError}{' '}
                      {submitError.toLowerCase().includes('verify') && (
                        <Link className="link" to="/settings/profile">
                          Verify your account email in Settings
                        </Link>
                      )}
                    </p>
                  )}
                  <div className="actions enter">
                    <button type="button" className="link" disabled={busy} onClick={editDetails}>
                      <ArrowLeft />
                      Edit details
                    </button>
                    <button
                      type="button"
                      className="primary"
                      disabled={busy || emailVerified === false}
                      onClick={submit}
                    >
                      {busy ? (
                        <>
                          <Loader2 className="motion-safe:animate-spin" />
                          Sending…
                        </>
                      ) : (
                        <>
                          Send request <ArrowRight />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    )

  return (
    <section aria-labelledby="request-institution-access-heading" className="mx-auto w-full max-w-[820px] pb-8">
      <header className="mb-7">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-brand">
          <Building2 size={16} aria-hidden="true" />
          <span>Institutions on Kakshya</span>
        </div>
        <h1
          id="request-institution-access-heading"
          ref={startHeadingRef}
          tabIndex={-1}
          className="mt-3 text-[29px] font-semibold leading-tight tracking-[-0.035em] text-ink focus:outline-none sm:text-[36px]"
        >
          {showForm && (step === 'start' || step === 'join')
            ? 'How will you use Kakshya with your school?'
            : 'Request access for your school'}
        </h1>
        <p className="mt-2 max-w-[630px] text-[15px] leading-6 text-[#475569]">
          {showForm && (step === 'start' || step === 'join')
            ? 'Choose the right path. Your school may already have access.'
            : 'For principals, owners and authorized school representatives.'}
        </p>
      </header>

      <div className="overflow-hidden rounded-[20px] border border-[#DEE6F1] bg-white shadow-[0_16px_48px_rgba(27,49,87,0.055)]">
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
            <h2 className="text-[19px] font-semibold text-ink">Applications are temporarily unavailable</h2>
            <p className="mt-2 text-[14px] leading-6 text-[#475569]">{statusError}</p>
            <p className="mt-2 text-[14px] text-[#475569]">
              Submissions are paused to prevent duplicate requests.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={refresh} className={primaryClass}>
                <RefreshCw size={16} /> Try again
              </button>
              <Link to="/support" className={secondaryClass}>
                Contact support
              </Link>
              <button
                type="button"
                onClick={() => setStep('join')}
                className="focus-ring text-[13px] font-semibold text-brand hover:underline"
              >
                Joining an existing school?
              </button>
            </div>
          </div>
        ) : null}

        {showForm && step === 'start' ? (
          <InstitutionIntentChooser onApply={beginApplication} onJoin={() => setStep('join')} />
        ) : null}

        {(showForm || (!loading && statusError && Boolean(accountId))) && step === 'join' ? (
          <JoinInstitutionGuide onBack={backToOptions} headingRef={joinHeadingRef} />
        ) : null}
      </div>
    </section>
  )
}
