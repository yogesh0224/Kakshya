import '../styles/WorkspaceTasks.css'
import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  ChevronDown,
  GraduationCap,
  Library,
  Plus,
  ShieldCheck,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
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

function IndependentTeaching({ access, onUpdate }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { limits, canStartFree, extensionStatus } = access
  const free = limits.plan === 'free'

  async function submit(action) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await submitServerTeachingAccess({ action })
      if (!result.teachingEnabled || !getAuthSession()?.teachingEnabled) {
        throw new Error('Could not confirm teaching access. Refresh this page to check again.')
      }
      onUpdate(result)
      if (action === 'start_free') navigate('/classes/new')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-6 max-w-xl border-t border-line pt-5">
      <h2 className="ui-section-title text-ink">
        {canStartFree ? 'Start teaching for free' : free ? 'Independent teaching' : 'Extended teaching access'}
      </h2>
      <p className="mt-2 ui-body-sm text-muted">
        You and your students can revisit each saved lesson for {limits.memory_days} days.
        Your Library holds {limits.files} files, up to {limits.file_bytes / 1048576} MB each
        and {limits.storage_bytes / 1048576} MB in total.
      </p>
      {canStartFree ? (
        <button type="button" disabled={busy} onClick={() => submit('start_free')}
          className="focus-ring mt-5 min-h-11 rounded-control bg-brand px-5 ui-label text-white hover:bg-brand-strong">
          {busy ? 'Starting…' : 'Create my first class'}
        </button>
      ) : (
        <>
          <Link className="focus-ring mt-4 inline-block ui-label text-brand" to="/classes/new">Create a class</Link>
          {free && (
            <div className="mt-6 border-t border-line pt-5 ui-body-sm text-muted">
              {extensionStatus === 'pending' ? (
                <p role="status">Your request is under review. You can keep teaching for free.</p>
              ) : (
                <>
                  {extensionStatus === 'declined' && <p>Your last request was declined. Free teaching is still active.</p>}
                  <p>Need more space? Request 100 files and 90 days of Class Memory. Approval also restores lessons that expired less than 7 days ago.</p>
                  <button type="button" disabled={busy} onClick={() => submit('extend')}
                    className="ui-control ui-control-md ui-button focus-ring mt-3 bg-white text-brand">
                    {busy ? 'Sending…' : 'Request extended access'}
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
      {error && <p className="mt-3 ui-body-sm text-ink" role="alert">{error}</p>}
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
    <section className="min-w-0 p-5 sm:p-6">
      <form onSubmit={submit} className="task-form grid grid-cols-1 gap-5">
        <label className="block">
          <span className="ui-field-label">Where do you teach?</span>
          <select
            required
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
          <span className="ui-field-label">What do you teach?</span>
          <input
            required maxLength={500}
            value={subjects}
            onChange={(event) => setSubjects(event.target.value)}
            placeholder="e.g. Mathematics, Computer Science"
            className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
          />
        </label>

        <details className="border-y border-line py-1">
          <summary className="task-toggle focus-ring cursor-pointer rounded ui-label text-ink">
            <span>Class size and contact <span className="font-normal text-muted">(optional)</span></span>
            <ChevronDown size={18} aria-hidden="true" />
          </summary>
          <div className="task-fields my-3 grid gap-4 sm:grid-cols-2">
            <label className="min-w-0">
              <span className="ui-field-label">Students per class</span>
              <input value={studentCount} maxLength={120} placeholder="e.g. 20–30"
                onChange={(event) => setStudentCount(event.target.value)}
                className="ui-control focus-ring w-full" />
            </label>
            <label className="min-w-0">
              <span className="ui-field-label">Phone or contact</span>
              <input value={phone} maxLength={80}
                onChange={(event) => setPhone(event.target.value)}
                className="ui-control focus-ring w-full" />
            </label>
          </div>
        </details>

        {error ? <p role="alert" className="ui-field-error">{error}</p> : null}

        <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
          <p className="ui-meta text-muted">Approval includes two free live classes.</p>
          <button
            type="submit"
            disabled={submitting}
            className="focus-ring inline-flex shrink-0 min-h-11 w-full items-center justify-center gap-2 rounded-control bg-brand px-5 ui-label text-white hover:bg-brand-strong sm:w-auto disabled:cursor-wait disabled:opacity-60"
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
            Your account stays in learning mode until we approve your request. You can still attend classes.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/classes" className="focus-ring inline-flex shrink-0 min-h-11 w-full items-center justify-center gap-2 rounded-control bg-brand px-5 ui-label text-white hover:bg-brand-strong sm:w-auto">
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
              className="focus-ring inline-flex shrink-0 min-h-11 w-full items-center justify-center gap-2 rounded-control bg-brand px-5 ui-label text-white hover:bg-brand-strong sm:w-auto"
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
              <Link to="/classes/new" className="focus-ring inline-flex shrink-0 min-h-11 w-full items-center justify-center gap-2 rounded-control bg-brand px-5 ui-label text-white hover:bg-brand-strong sm:w-auto">
                <Plus size={15.5} strokeWidth={2} />
                Create class
              </Link>
            ) : (
              <Link to="/classes?view=teaching" className="focus-ring inline-flex shrink-0 min-h-11 w-full items-center justify-center gap-2 rounded-control bg-brand px-5 ui-label text-white hover:bg-brand-strong sm:w-auto">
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
  const independent = verified && isDjango && (access.canStartFree || (teachingEnabled && access.limits?.plan))
  const status = verified ? access.status || 'none' : 'unverified'

  return (
    <WorkspaceShell label="Teaching" hideClassShortcuts>
      <div className="app-page-enter ui-page workspace-task">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="ui-page-title text-ink">{status === 'none' ? 'Teach on Kakshya' : 'Teaching access'}</h1>
          {/* The server returns an entitlement, with no subscription record.
              Approved and paused states already have a dedicated panel. */}
          {!independent && status !== 'none' && !(isDjango && (status === 'approved' || status === 'suspended')) && (
            <span className="rounded-full border border-line bg-white px-3 py-1 ui-meta text-muted">
              {verified ? getTeachingAccessStatusLabel(access) : 'Checking server permissions'}
            </span>
          )}
        </div>

        {!verified ? (
          <div role={check.status === 'error' ? 'alert' : 'status'} aria-busy={check.status !== 'error'}
            className="mt-4 rounded-[12px] border border-attention/25 bg-attention-soft px-4 py-3 text-[12px] font-medium text-attention-strong">
            {serverStatusError || 'Checking teaching access…'}
            {check.status === 'error' ? (
              <button type="button" onClick={() => setRetryCount((count) => count + 1)}
                className="focus-ring ml-2 min-h-10 font-semibold underline">Retry eligibility check</button>
            ) : null}
            <p className="mt-1 font-normal">
              Previously cached teaching access does not authorize creating or starting classes.
            </p>
          </div>
        ) : null}

        {independent && <IndependentTeaching access={access} onUpdate={setAccess} />}

        {!independent && (status === 'none' || status === 'declined') ? (
          <div className="mt-5">
            {status === 'declined' ? <DeclinedState /> : null}
            <div className="rounded-panel border border-line bg-surface shadow-panel">
              <RequestForm session={session} onRequested={(next) => {
                setAccess(next)
                if (isDjango) setCheck({ userId, status: 'ready' })
              }} />
            </div>
          </div>
        ) : null}

        {!independent && status === 'requested' ? <div className="mt-5"><RequestedState /></div> : null}

        {status === 'trial' ? (
          <div className="mt-5">
            <TrialState
              access={access}
              creationAvailable={creationAvailable}
              liveAvailable={liveAvailable && teachingEnabled}
            />
          </div>
        ) : null}

        {!independent && status === 'approved' && teachingEnabled ? <div className="mt-5"><ApprovedState creationAvailable={creationAvailable} /></div> : null}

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
      </div>
    </WorkspaceShell>
  )
}

export default TeachingAccessPage
