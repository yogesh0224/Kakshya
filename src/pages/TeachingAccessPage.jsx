import { useMemo, useState } from 'react'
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

const steps = [
  ['1', 'Request access', 'Tell us what you teach.'],
  ['2', 'Meet the team', 'We confirm your setup.'],
  ['3', 'Teach 2 classes free', 'Try Kakshya with real learners.'],
  ['4', 'Continue with a plan', 'Keep teaching after the trial.'],
]

function ProcessTimeline() {
  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-brand-soft text-brand">
          <GraduationCap size={17} strokeWidth={1.8} />
        </span>
        <div>
          <h2 className="ui-panel-title text-ink">How teaching access works</h2>
          <p className="mt-0.5 ui-meta text-muted">Personal onboarding during the pilot.</p>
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

      <div className="mt-4 rounded-row bg-success-soft/50 px-3.5 py-3">
        <p className="ui-label text-ink">Your learning access never changes.</p>
        <p className="mt-0.5 ui-meta text-muted">
          Keep joining classes and opening materials while teaching access is reviewed.
        </p>
      </div>
    </section>
  )
}

function RequestForm({ session, onRequested }) {
  const [teachingContext, setTeachingContext] = useState('')
  const [subjects, setSubjects] = useState('')
  const [studentCount, setStudentCount] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')

  function submit(event) {
    event.preventDefault()
    setError('')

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
  }

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-5 shadow-panel">
      <div>
        <p className="ui-label text-brand">Teacher onboarding</p>
        <h2 className="mt-1 ui-section-title text-ink">Tell us about your teaching.</h2>
        <p className="mt-1 ui-body-sm text-muted">
          Two required answers. We’ll coordinate the rest with you.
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
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
          >
            Send teaching request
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
          <p className="ui-label text-success-strong">Request received</p>
          <h2 className="mt-1 ui-section-title text-ink">We’ll coordinate your teaching trial.</h2>
          <p className="mt-1 max-w-[620px] ui-body-sm text-muted">
            Your account stays in learning mode until the Kakshya team activates teaching access.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/classes" className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
              <BookOpen size={15} strokeWidth={1.8} />
              Back to classes
            </Link>
            <Link to="/app" className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
              Home
            </Link>
          </div>
        </div>
      </div>
    </section>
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

function ApprovedState() {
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
            <Link to="/classes/new" className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
              <Plus size={15.5} strokeWidth={2} />
              Create class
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

function TeachingAccessPage() {
  const session = getAuthSession()
  const initialAccess = useMemo(() => getTeachingAccess(session?.userId), [session?.userId])
  const [access, setAccess] = useState(initialAccess)
  const teachingEnabled = hasTeachingAccess(session?.userId)
  const creationAvailable = canCreateClass(session?.userId)
  const liveAvailable = canStartTeachingSession(session?.userId)

  const status = access.status || 'none'

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <div className="flex flex-wrap items-center gap-2">
          <p className="ui-label text-muted">Teaching on Kakshya</p>
          <span className="inline-flex rounded-full border border-line bg-white px-2.5 py-1 ui-meta font-semibold text-[#42516A]">
            {getTeachingAccessStatusLabel(access)}
          </span>
        </div>
        <h1 className="mt-1 ui-page-title text-ink">Teach with Kakshya.</h1>
        <p className="mt-1 max-w-[640px] ui-body text-muted">
          Start with a short onboarding, then teach two live classes before choosing a plan.
        </p>

        {status === 'none' ? (
          <div className="app-stagger mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(300px,.75fr)] lg:items-start">
            <RequestForm session={session} onRequested={setAccess} />
            <ProcessTimeline />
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

        {status === 'approved' && teachingEnabled ? <div className="mt-5"><ApprovedState /></div> : null}

        {status === 'suspended' || (status === 'approved' && !teachingEnabled) ? (
          <section className="app-panel-enter mt-5 rounded-panel border border-attention/25 bg-surface p-5 shadow-panel">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-attention-soft text-attention">
                <Clock3 size={19} strokeWidth={1.9} />
              </span>
              <div>
                <h2 className="ui-panel-title text-ink">Teaching is paused</h2>
                <p className="mt-1 ui-body-sm text-muted">
                  Your learning access is unchanged. The Kakshya team can reactivate teaching when you’re ready.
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
