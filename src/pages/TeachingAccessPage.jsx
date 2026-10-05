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
  {
    title: 'Send a request',
    detail: 'Tell us what you teach and who you usually teach.',
  },
  {
    title: 'Talk with our team',
    detail: 'We confirm the teaching setup and help you get ready.',
  },
  {
    title: 'Teach 2 live classes free',
    detail: 'Try one real class with your learners before paying.',
  },
  {
    title: 'Choose a teaching plan',
    detail: 'Continue teaching after the trial with an active plan.',
  },
]

function ProcessTimeline() {
  return (
    <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
      <div className="flex items-center gap-2">
        <GraduationCap size={17} strokeWidth={1.8} className="text-brand" />
        <h2 className="text-[13.5px] font-semibold text-ink">How it works</h2>
      </div>

      <div className="mt-4">
        {steps.map((step, index) => (
          <div key={step.title} className="relative flex gap-3 pb-4 last:pb-0">
            {index < steps.length - 1 ? (
              <span className="absolute left-[13px] top-7 h-[calc(100%-16px)] w-px bg-line" />
            ) : null}
            <span className="relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-brand">
              {index + 1}
            </span>
            <div className="pt-0.5">
              <p className="text-[11px] font-semibold text-ink">{step.title}</p>
              <p className="mt-0.5 text-[10px] leading-4 text-muted">{step.detail}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 rounded-row bg-success-soft/50 p-3.5">
        <p className="text-[10.5px] font-semibold text-ink">Your learning account stays unchanged.</p>
        <p className="mt-1 text-[9.8px] leading-4 text-muted">
          You can keep joining classes, opening shared materials and attending live sessions at every stage.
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
  const [note, setNote] = useState('')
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
      note,
    })

    if (!result.ok) {
      setError(result.error)
      return
    }

    onRequested(result.access)
  }

  return (
    <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
      <div>
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-brand">Teacher onboarding</p>
        <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-ink">Tell us about your teaching</h2>
        <p className="mt-1 text-[10.8px] leading-5 text-muted">
          This starts a conversation with the Kakshya team. It does not unlock teacher tools automatically.
        </p>
      </div>

      <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-[10.5px] font-semibold text-ink">Teaching context *</span>
          <select
            value={teachingContext}
            onChange={(event) => setTeachingContext(event.target.value)}
            className="focus-ring mt-1.5 h-10 w-full rounded-control border border-line bg-white px-3 text-[11px] text-ink"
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
          <span className="text-[10.5px] font-semibold text-ink">What do you teach? *</span>
          <input
            value={subjects}
            onChange={(event) => setSubjects(event.target.value)}
            placeholder="e.g. DBMS, Mathematics, JavaScript"
            className="focus-ring mt-1.5 h-10 w-full rounded-control border border-line px-3 text-[11px] text-ink placeholder:text-muted"
          />
        </label>

        <label className="block">
          <span className="text-[10.5px] font-semibold text-ink">Typical learner count</span>
          <input
            value={studentCount}
            onChange={(event) => setStudentCount(event.target.value)}
            placeholder="e.g. 12"
            className="focus-ring mt-1.5 h-10 w-full rounded-control border border-line px-3 text-[11px] text-ink placeholder:text-muted"
          />
        </label>

        <label className="block">
          <span className="text-[10.5px] font-semibold text-ink">Phone / contact</span>
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="Optional"
            className="focus-ring mt-1.5 h-10 w-full rounded-control border border-line px-3 text-[11px] text-ink placeholder:text-muted"
          />
        </label>

        <label className="block sm:col-span-2">
          <span className="text-[10.5px] font-semibold text-ink">Anything useful for us to know?</span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            placeholder="Optional"
            className="focus-ring mt-1.5 w-full resize-none rounded-control border border-line px-3 py-2.5 text-[11px] text-ink placeholder:text-muted"
          />
        </label>

        {error ? <p className="text-[10.5px] font-medium text-danger sm:col-span-2">{error}</p> : null}

        <div className="sm:col-span-2">
          <button
            type="submit"
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-control bg-brand px-4 text-[11px] font-semibold text-white hover:bg-brand-strong"
          >
            Request teacher onboarding
            <ArrowRight size={15} strokeWidth={2} />
          </button>
        </div>
      </form>
    </section>
  )
}

function RequestedState() {
  return (
    <section className="rounded-panel border border-success/25 bg-surface p-6 shadow-panel">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-success-soft text-success">
          <CheckCircle2 size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-success-strong">Request received</p>
          <h2 className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-ink">We’ll coordinate the teaching trial with you.</h2>
          <p className="mt-1 max-w-[650px] text-[10.8px] leading-5 text-muted">
            We’ll use the details you shared to understand what you teach, your learner group and the best setup for your first class.
            Your account remains a normal learning account until the Kakshya team activates your teacher profile.
          </p>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to="/classes"
              className="focus-ring inline-flex h-9 items-center gap-2 rounded-control bg-brand px-3.5 text-[10.5px] font-semibold text-white hover:bg-brand-strong"
            >
              <BookOpen size={14.5} strokeWidth={1.8} />
              Back to classes
            </Link>
            <Link
              to="/app"
              className="focus-ring inline-flex h-9 items-center rounded-control border border-line bg-white px-3.5 text-[10.5px] font-semibold text-[#42516A] hover:bg-subtle"
            >
              Go to home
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
    <section className="rounded-panel border border-brand/20 bg-surface p-5 shadow-panel">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
          <GraduationCap size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-brand">Verified teaching trial</p>
          <h2 className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-ink">
            {liveAvailable ? 'Your free teaching trial is active.' : 'Your free live sessions are complete.'}
          </h2>
          <p className="mt-1 max-w-[650px] text-[10.8px] leading-5 text-muted">
            {liveAvailable
              ? 'Use your trial class with real learners. Kakshya will keep your learning classes available at the same time.'
              : 'You can keep learning normally. Continued live teaching starts once the Kakshya team activates your teaching plan.'}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-[#FBFCFE] px-3 text-[10px] font-semibold text-[#42516A]">
              <Clock3 size={13.5} strokeWidth={1.8} />
              {remaining} of {maxSessions} free live {remaining === 1 ? 'class' : 'classes'} remaining
            </span>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {creationAvailable ? (
              <Link
                to="/classes/new"
                className="focus-ring inline-flex h-9 items-center gap-2 rounded-control bg-brand px-3.5 text-[10.5px] font-semibold text-white hover:bg-brand-strong"
              >
                <Plus size={14.5} strokeWidth={2} />
                Create trial class
              </Link>
            ) : (
              <Link
                to="/classes?view=teaching"
                className="focus-ring inline-flex h-9 items-center gap-2 rounded-control bg-brand px-3.5 text-[10.5px] font-semibold text-white hover:bg-brand-strong"
              >
                <GraduationCap size={14.5} strokeWidth={1.8} />
                Open teaching class
              </Link>
            )}

            <Link
              to="/library"
              className="focus-ring inline-flex h-9 items-center gap-2 rounded-control border border-line bg-white px-3.5 text-[10.5px] font-semibold text-[#42516A] hover:bg-subtle"
            >
              <Library size={14.5} strokeWidth={1.8} />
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
    <section className="rounded-panel border border-success/25 bg-surface p-5 shadow-panel">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-success-soft text-success">
          <ShieldCheck size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-success-strong">Teaching plan active</p>
          <h2 className="mt-1 text-[18px] font-semibold tracking-[-0.02em] text-ink">Your teacher profile is active.</h2>
          <p className="mt-1 max-w-[650px] text-[10.8px] leading-5 text-muted">
            You can create teaching classes, manage your reusable Library and run live sessions in classes where you have a teaching role.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/classes/new" className="focus-ring inline-flex h-9 items-center gap-2 rounded-control bg-brand px-3.5 text-[10.5px] font-semibold text-white hover:bg-brand-strong">
              <Plus size={14.5} strokeWidth={2} />
              Create class
            </Link>
            <Link to="/library" className="focus-ring inline-flex h-9 items-center gap-2 rounded-control border border-line bg-white px-3.5 text-[10.5px] font-semibold text-[#42516A] hover:bg-subtle">
              <Library size={14.5} strokeWidth={1.8} />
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
  const canApply = status === 'none'

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-[1040px] px-4 pb-9 pt-5 sm:px-5 lg:px-6 xl:px-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11.5px] font-medium leading-4 text-muted">Teaching on Kakshya</p>
            <h1 className="mt-0.5 text-[25px] font-semibold leading-[31px] tracking-[-0.035em] text-ink">
              Want to teach with Kakshya?
            </h1>
            <p className="mt-1 max-w-[650px] text-[12px] leading-5 text-muted">
              We onboard teachers personally during the pilot so your first real class gets the right setup and support.
            </p>
          </div>

          <span className="inline-flex w-fit items-center rounded-full border border-line bg-white px-3 py-1.5 text-[10px] font-semibold text-[#42516A]">
            {getTeachingAccessStatusLabel(access)}
          </span>
        </div>

        {canApply ? (
          <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,.8fr)] lg:items-start">
            <RequestForm session={session} onRequested={setAccess} />
            <ProcessTimeline />
          </div>
        ) : null}

        {status === 'requested' ? (
          <div className="mt-5">
            <RequestedState />
          </div>
        ) : null}

        {status === 'trial' ? (
          <div className="mt-5">
            <TrialState
              access={access}
              creationAvailable={creationAvailable}
              liveAvailable={liveAvailable && teachingEnabled}
            />
          </div>
        ) : null}

        {status === 'approved' && teachingEnabled ? (
          <div className="mt-5">
            <ApprovedState />
          </div>
        ) : null}

        {status === 'suspended' || (status === 'approved' && !teachingEnabled) ? (
          <section className="mt-5 rounded-panel border border-attention/25 bg-surface p-5 shadow-panel">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-attention-soft text-attention">
                <Clock3 size={19} strokeWidth={1.9} />
              </span>
              <div>
                <h2 className="text-[14px] font-semibold text-ink">Teaching is currently paused</h2>
                <p className="mt-1 max-w-[640px] text-[10.8px] leading-5 text-muted">
                  Your learning access is unchanged. The Kakshya team can help with the next teaching plan when you’re ready to continue.
                </p>
                <Link
                  to="/classes"
                  className="focus-ring mt-4 inline-flex h-9 items-center gap-2 rounded-control border border-line bg-white px-3.5 text-[10.5px] font-semibold text-[#42516A] hover:bg-subtle"
                >
                  <BookOpen size={14.5} strokeWidth={1.8} />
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
