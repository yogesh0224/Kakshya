import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  GraduationCap,
  Library,
  Plus,
  ShieldCheck,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getAuthSession } from '../lib/localAuth'
import {
  canCreateClass,
  canStartTeachingSession,
  getTeachingAccess,
  getTeachingAccessStatusLabel,
  hasTeachingAccess,
  requestTeachingAccess,
} from '../lib/localTeachingAccess'
import { fetchServerTeachingAccess, submitServerTeachingAccess } from '../lib/teachingAccessApi'

const steps = [
  ['1', 'Request', 'Tell us what you teach.'],
  ['2', 'Try', 'Teach 2 live classes free.'],
  ['3', 'Continue', 'Choose a plan when the trial ends.'],
]

function ProcessTimeline() {
  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-brand-soft text-brand">
          <GraduationCap size={17} strokeWidth={1.8} />
        </span>
        <div>
          <h2 className="ui-panel-title text-ink">What happens next</h2>
          <p className="mt-0.5 ui-meta text-muted">A short pilot onboarding.</p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {steps.map(([number, title, detail], index) => (
          <div key={title} className="relative flex gap-3">
            {index < steps.length - 1 ? (
              <span className="absolute left-[14px] top-7 h-[calc(100%+2px)] w-px bg-line" aria-hidden="true" />
            ) : null}
            <span className="relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft ui-meta font-semibold text-brand">
              {number}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="ui-label text-ink">{title}</p>
              <p className="mt-0.5 ui-meta text-muted">{detail}</p>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-4 border-t border-line pt-3 ui-meta text-muted">
        Your learning classes stay available throughout onboarding.
      </p>
    </section>
  )
}

function RequestForm({ session, onRequested }) {
  const [teachingContext, setTeachingContext] = useState('')
  const [subjects, setSubjects] = useState('')
  const [studentCount, setStudentCount] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (submitting) return
    setError('')
    setSubmitting(true)

    try {
      if (session?.authSource === 'django') {
        const access = await submitServerTeachingAccess({
          teachingContext,
          subjects,
          studentCount,
          phone,
          note: '',
        })
        onRequested(access)
        return
      }

      const result = requestTeachingAccess({
        userId: session?.userId,
        name: session?.name,
        email: session?.email,
        teachingContext,
        subjects,
        studentCount,
        phone,
        note: '',
      })

      if (!result.ok) {
        setError(result.error)
        return
      }

      onRequested(result.access)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-5 shadow-panel">
      <div>
        <p className="ui-label text-brand">Teacher onboarding</p>
        <h2 className="mt-1 ui-section-title text-ink">Tell us about your teaching.</h2>
        <p className="mt-1 ui-body-sm text-muted">
          Two required answers. We’ll handle the rest with you.
        </p>
      </div>

      <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="ui-field-label">Teaching context *</span>
          <select
            value={teachingContext}
            onChange={(event) => setTeachingContext(event.target.value)}
            className="ui-control ui-control-md focus-ring w-full"
          >
            <option value="">Choose one</option>
            <option value="School / college">School / college</option>
            <option value="Tuition / coaching">Tuition / coaching</option>
            <option value="Independent tutor">Independent tutor</option>
            <option value="Peer / study group">Peer / study group</option>
            <option value="Other">Other</option>
          </select>
        </label>

        <label className="block">
          <span className="ui-field-label">What do you teach? *</span>
          <input
            value={subjects}
            onChange={(event) => setSubjects(event.target.value)}
            placeholder="e.g. DBMS, Mathematics"
            className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
          />
        </label>

        <label className="block">
          <span className="ui-field-label">Typical learner count</span>
          <input
            value={studentCount}
            onChange={(event) => setStudentCount(event.target.value)}
            placeholder="Optional"
            className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
          />
        </label>

        <label className="block">
          <span className="ui-field-label">Phone / contact</span>
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="Optional"
            className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
          />
        </label>

        {error ? <p className="ui-field-error sm:col-span-2">{error}</p> : null}

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-wait disabled:opacity-60"
          >
            {submitting ? 'Sending request…' : 'Send teaching request'}
            <ArrowRight size={15.5} strokeWidth={2} />
          </button>
        </div>
      </form>
    </section>
  )
}

function RequestedState() {
  return (
    <section className="app-panel-enter rounded-panel border border-success/25 bg-surface p-5 shadow-panel">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-success-soft text-success">
          <CheckCircle2 size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <p className="ui-label text-success-strong">Request received · In review</p>
          <h2 className="mt-1 ui-section-title text-ink">We’ll coordinate your teaching trial.</h2>
          <p className="mt-1 max-w-[620px] ui-body-sm text-muted">
            Your account stays in learning mode until the Kakshya team activates teaching access. You can still use your enrolled learning classes while the request is reviewed.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/classes" className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
              <BookOpen size={15} strokeWidth={1.8} />
              Back to classes
            </Link>
            <Link to="/app" className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
              Home
            </Link>
            <Link to="/support" className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
              Support
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function DeclinedState() {
  return (
    <div className="mb-4 rounded-[12px] border border-attention/25 bg-attention-soft px-4 py-3">
      <p className="text-[12px] font-semibold text-attention-strong">Previous request not approved</p>
      <p className="mt-1 text-[12px] leading-5 text-[#6B5B2A]">
        You can update your teaching details and submit a new request for review, or contact Kakshya support for help.
      </p>
    </div>
  )
}

function TrialState({ access, creationAvailable, liveAvailable }) {
  const maxSessions = Number(access.limits?.liveSessions || 2)
  const usedSessions = Number(access.usage?.liveSessionsStarted || 0)
  const remaining = Math.max(0, maxSessions - usedSessions)

  return (
    <section className="app-panel-enter rounded-panel border border-brand/20 bg-surface p-5 shadow-panel">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
          <GraduationCap size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="ui-label text-brand">Teaching trial</p>
          <h2 className="mt-1 ui-section-title text-ink">
            {liveAvailable ? 'Your free trial is active.' : 'Your free live classes are complete.'}
          </h2>
          <p className="mt-1 ui-body-sm text-muted">
            {liveAvailable
              ? 'Use the trial with real learners and keep your learning classes alongside it.'
              : 'Your learning access continues. Teaching resumes when a plan is activated.'}
          </p>

          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-line bg-[#FBFCFE] px-3 py-1.5 ui-label text-[#42516A]">
            <Clock3 size={14} strokeWidth={1.8} />
            {remaining} of {maxSessions} free live {remaining === 1 ? 'class' : 'classes'} left
          </span>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to={creationAvailable ? '/classes/new' : '/classes?view=teaching'}
              className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
            >
              {creationAvailable ? <Plus size={15.5} strokeWidth={2} /> : <GraduationCap size={15.5} strokeWidth={1.8} />}
              {creationAvailable ? 'Create trial class' : 'Open teaching class'}
            </Link>
            <Link to="/library" className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
              <Library size={15} strokeWidth={1.8} />
              My Library
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function ApprovedState({ creationAvailable }) {
  return (
    <section className="app-panel-enter rounded-panel border border-success/25 bg-surface p-5 shadow-panel">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-success-soft text-success">
          <ShieldCheck size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="ui-label text-success-strong">Teaching active</p>
          <h2 className="mt-1 ui-section-title text-ink">You’re ready to teach.</h2>
          <p className="mt-1 ui-body-sm text-muted">
            Create classes, prepare reusable resources, and run live sessions.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {creationAvailable ? (
              <Link to="/classes/new" className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
                <Plus size={15.5} strokeWidth={2} />
                Create class
              </Link>
            ) : (
              <Link to="/classes?view=teaching" className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
                <BookOpen size={15.5} strokeWidth={2} />
                View teaching classes
              </Link>
            )}
            <Link to="/library" className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
              <Library size={15} strokeWidth={1.8} />
              My Library
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function TeachingAccessPage() {
  const session = getAuthSession()
  const userId = session?.userId || ''
  const isDjango = session?.authSource === 'django'
  const initialAccess = useMemo(() => getTeachingAccess(userId), [userId])
  const [access, setAccess] = useState(initialAccess)
  const [serverStatusError, setServerStatusError] = useState('')
  const [check, setCheck] = useState({
    userId: '', status: isDjango ? 'checking' : 'ready',
  })
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    if (!isDjango) return undefined
    let active = true
    let refreshing = false
    setCheck({ userId, status: 'checking' })
    setServerStatusError('')
    async function refresh() {
      if (document.hidden || refreshing) return
      refreshing = true
      try {
        const nextAccess = await fetchServerTeachingAccess()
        if (!active) return
        setAccess(nextAccess)
        setCheck({ userId, status: 'ready' })
        setServerStatusError('')
      } catch (error) {
        if (!active) return
        setCheck({ userId, status: 'error' })
        setServerStatusError(error.message || 'Could not verify teaching eligibility.')
      } finally { refreshing = false }
    }

    void refresh()
    const timer = window.setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [isDjango, userId, retryCount])

  const verified = !isDjango ||
    (check.userId === userId && check.status === 'ready' && !serverStatusError)
  const teachingEnabled = verified && hasTeachingAccess(userId) &&
    (!isDjango || Boolean(access.teachingEnabled))
  const creationAvailable = teachingEnabled && canCreateClass(userId)
  const liveAvailable = teachingEnabled && canStartTeachingSession(userId)
  const status = verified ? access.status || 'none' : 'unverified'

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <div className="flex flex-wrap items-center gap-2">
          <p className="ui-label text-muted">Teaching</p>
          <span className="inline-flex rounded-full border border-line bg-white px-2.5 py-1 ui-meta font-semibold text-[#42516A]">
            {verified ? getTeachingAccessStatusLabel(access) : 'Checking server permissions'}
          </span>
        </div>
        <h1 className="mt-1 ui-page-title text-ink">Teach on Kakshya.</h1>
        <p className="mt-1 max-w-[620px] ui-body text-muted">
          Apply once, try two real live classes, then continue only if Kakshya fits your teaching.
        </p>

        {!verified ? (
          <div role={check.status === 'error' ? 'alert' : 'status'} aria-busy={check.status !== 'error'}
            className="mt-4 rounded-[12px] border border-attention/25 bg-attention-soft px-4 py-3 text-[12px] font-medium text-attention-strong">
            {serverStatusError || 'Checking current teaching eligibility with Django…'}
            {check.status === 'error' ? (
              <button type="button" onClick={() => setRetryCount((count) => count + 1)}
                className="focus-ring ml-2 min-h-10 font-semibold underline">Retry eligibility check</button>
            ) : null}
            <p className="mt-1 font-normal">
              Previously cached teaching access does not authorize creating or starting classes.
            </p>
          </div>
        ) : null}

        {status === 'none' || status === 'declined' ? (
          <div className="mt-5">
            {status === 'declined' ? <DeclinedState /> : null}
            <div className="app-stagger grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)] lg:items-start">
              <RequestForm session={session} onRequested={(next) => {
                setAccess(next)
                if (isDjango) setCheck({ userId, status: 'ready' })
              }} />
              <ProcessTimeline />
            </div>
          </div>
        ) : null}

        {status === 'requested' ? <div className="mt-5"><RequestedState /></div> : null}

        {status === 'trial' ? (
          <div className="mt-5">
            <TrialState
              access={access}
              creationAvailable={creationAvailable}
              liveAvailable={liveAvailable && teachingEnabled}
            />
          </div>
        ) : null}

        {status === 'approved' && teachingEnabled ? <div className="mt-5"><ApprovedState creationAvailable={creationAvailable} /></div> : null}

        {status === 'suspended' || (status === 'approved' && !teachingEnabled) ? (
          <section className="app-panel-enter mt-5 rounded-panel border border-attention/25 bg-surface p-5 shadow-panel">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-attention-soft text-attention">
                <Clock3 size={19} strokeWidth={1.9} />
              </span>
              <div>
                <h2 className="ui-panel-title text-ink">Teaching is paused</h2>
                <p className="mt-1 ui-body-sm text-muted">
                  Teaching privileges are paused. Your learning classes and materials remain available; contact support for reactivation guidance.
                </p>
                <Link to="/classes" className="ui-control ui-control-md ui-button focus-ring mt-4 bg-white text-[#42516A] hover:bg-subtle">
                  <BookOpen size={15} strokeWidth={1.8} />
                  Back to classes
                </Link>
              </div>
            </div>
          </section>
        ) : null}
      </main>
    </WorkspaceShell>
  )
}

export default TeachingAccessPage
