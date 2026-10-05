import { useMemo, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  CreditCard,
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

function StatusCard({ access, teachingEnabled, creationAvailable, liveAvailable }) {
  const status = access.status

  if (status === 'requested') {
    return (
      <div className="rounded-panel border border-attention/25 bg-attention-soft/45 p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-white text-attention shadow-sm">
            <Clock3 size={19} strokeWidth={1.9} />
          </span>
          <div>
            <p className="text-[12px] font-semibold text-attention-strong">Teaching request under review</p>
            <p className="mt-1 max-w-[620px] text-[10.8px] leading-5 text-[#6B5B2B]">
              This request does not unlock teacher tools. The Kakshya team will coordinate with you,
              verify your teaching context and explicitly activate a teacher profile before any class can be created or started.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (status === 'trial') {
    return (
      <div className="rounded-panel border border-brand/20 bg-brand-soft/45 p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-white text-brand shadow-sm">
            <GraduationCap size={19} strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold text-ink">
              {teachingEnabled ? 'Your teaching trial is active' : 'Your teaching trial has ended'}
            </p>
            <p className="mt-1 text-[10.8px] leading-5 text-muted">
              {teachingEnabled
                ? 'Your verified teacher profile is in a controlled free trial. You can create one trial class and run up to ' + Number(access.limits?.liveSessions || 2) + ' live teaching sessions.'
                : 'Your learning access is unchanged. The Kakshya team can coordinate subscription activation if you want to continue teaching.'}
            </p>
            {teachingEnabled ? (
              <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-brand/15 bg-white px-3 py-1.5 text-[9.8px] font-semibold text-[#42516A]">
                <Clock3 size={13} strokeWidth={1.8} />
                {Math.max(0, Number(access.limits?.liveSessions || 2) - Number(access.usage?.liveSessionsStarted || 0))} free live session{Math.max(0, Number(access.limits?.liveSessions || 2) - Number(access.usage?.liveSessionsStarted || 0)) === 1 ? '' : 's'} remaining
              </div>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              {creationAvailable ? (
                <Link to="/classes/new" className="focus-ring inline-flex h-9 items-center gap-2 rounded-control bg-brand px-3.5 text-[10.5px] font-semibold text-white hover:bg-brand-strong">
                  <Plus size={14.5} strokeWidth={2} />
                  Create trial class
                </Link>
              ) : teachingEnabled ? (
                <Link to="/classes?view=teaching" className="focus-ring inline-flex h-9 items-center gap-2 rounded-control bg-brand px-3.5 text-[10.5px] font-semibold text-white hover:bg-brand-strong">
                  <GraduationCap size={14.5} strokeWidth={1.8} />
                  Open teaching class
                </Link>
              ) : null}
              {teachingEnabled ? (
                <Link to="/library" className="focus-ring inline-flex h-9 items-center gap-2 rounded-control border border-line bg-white px-3.5 text-[10.5px] font-semibold text-[#42516A] hover:bg-subtle">
                  <Library size={14.5} strokeWidth={1.8} />
                  Open My Library
                </Link>
              ) : null}
            </div>
            {teachingEnabled && !creationAvailable ? (
              <p className="mt-3 text-[9.8px] leading-4 text-muted">
                Your trial class allowance is already in use. Continue with that class during the trial.
              </p>
            ) : null}
            {teachingEnabled && !liveAvailable ? (
              <div className="mt-3 rounded-row border border-attention/20 bg-attention-soft/50 p-3">
                <p className="text-[10px] font-semibold text-attention-strong">Free live sessions completed</p>
                <p className="mt-1 text-[9.8px] leading-4 text-[#6B5B2B]">
                  Continued live teaching now requires subscription activation by the Kakshya team.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    )
  }

  if (status === 'approved') {
    return (
      <div className="rounded-panel border border-success/25 bg-success-soft/45 p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-white text-success shadow-sm">
            <CheckCircle2 size={19} strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold text-ink">Verified teacher profile · subscription active</p>
            <p className="mt-1 text-[10.8px] leading-5 text-muted">
              The Kakshya team has verified your teacher profile and your teaching subscription is active. You can create classes, own reusable resources and teach where your class role allows it.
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
      </div>
    )
  }

  if (status === 'suspended') {
    return (
      <div className="rounded-panel border border-danger/20 bg-danger-soft/55 p-5">
        <p className="text-[12px] font-semibold text-danger">Teaching access is currently paused</p>
        <p className="mt-1 text-[10.8px] leading-5 text-[#7A3641]">
          Existing learning access is unaffected. Contact the Kakshya team before creating or running new teaching spaces.
        </p>
      </div>
    )
  }

  return null
}

function TeachingAccessPage() {
  const session = getAuthSession()
  const initialAccess = useMemo(() => getTeachingAccess(session?.userId), [session?.userId])
  const [access, setAccess] = useState(initialAccess)
  const teachingEnabled = hasTeachingAccess(session?.userId)
  const creationAvailable = canCreateClass(session?.userId)
  const liveAvailable = canStartTeachingSession(session?.userId)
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

    setAccess(result.access)
  }

  const canApply = access.status === 'none'

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-[980px] px-4 pb-9 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <p className="text-[11.5px] font-medium leading-4 text-muted">Teaching access</p>
        <div className="mt-0.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-[25px] font-semibold leading-[31px] tracking-[-0.035em] text-ink">
              Teach on Kakshya
            </h1>
            <p className="mt-1 max-w-[680px] text-[12.5px] leading-5 text-muted">
              Your Kakshya login stays the same. A teacher profile is created and activated only through coordination with the Kakshya team, while you can continue learning in other classes with this account.
            </p>
          </div>

          <span className="inline-flex w-fit items-center rounded-full border border-line bg-white px-3 py-1.5 text-[10px] font-semibold text-[#42516A]">
            {getTeachingAccessStatusLabel(access)}
          </span>
        </div>

        {access.status !== 'none' ? (
          <div className="mt-5">
            <StatusCard
              access={access}
              teachingEnabled={teachingEnabled}
              creationAvailable={creationAvailable}
              liveAvailable={liveAvailable}
            />
          </div>
        ) : null}

        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,.85fr)] lg:items-start">
          <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
                <GraduationCap size={19} strokeWidth={1.8} />
              </span>
              <div>
                <h2 className="text-[14px] font-semibold text-ink">How teaching access works</h2>
                <p className="mt-1 text-[10.8px] leading-5 text-muted">
                  During the pilot, teacher profiles are team-managed so real teaching spaces stay organized, supported and commercially clear.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              {[
                ['1', 'Request a conversation', 'Tell us what you teach and the kind of learners you work with.'],
                ['2', 'Team verifies your teacher profile', 'Kakshya coordinates onboarding and explicitly activates teaching access.'],
                ['3', 'Run the free trial', 'Use one trial class and up to two live teaching sessions with real learners.'],
                ['4', 'Continue by subscription', 'After the trial, the team activates an ongoing teaching plan for continued classes and live sessions.'],
              ].map(([number, title, detail]) => (
                <div key={number} className="flex gap-3 rounded-row border border-line bg-[#FBFCFE] p-3.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-brand">{number}</span>
                  <div>
                    <p className="text-[11px] font-semibold text-ink">{title}</p>
                    <p className="mt-0.5 text-[10px] leading-4 text-muted">{detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
            <div className="flex items-center gap-2">
              <ShieldCheck size={17} strokeWidth={1.8} className="text-success" />
              <h2 className="text-[13.5px] font-semibold text-ink">Verified teacher profile</h2>
            </div>

            <div className="mt-4 space-y-3 text-[10.5px] leading-5 text-[#42516A]">
              <p>• Create and own teaching classes only after team activation.</p>
              <p>• Build a reusable personal teaching library.</p>
              <p>• Invite learners and manage class access.</p>
              <p>• Run live classes within trial or subscription limits.</p>
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-row border border-line bg-[#FBFCFE] p-3.5">
              <CreditCard size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-brand" />
              <div>
                <p className="text-[10.5px] font-semibold text-ink">Subscription comes after the trial</p>
                <p className="mt-1 text-[9.8px] leading-4 text-muted">
                  The current prototype models subscription status but does not process payments yet.
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-row bg-success-soft/50 p-3.5">
              <p className="text-[10.5px] font-semibold text-ink">Learning never requires teaching access.</p>
              <p className="mt-1 text-[9.8px] leading-4 text-muted">
                Joining classes, opening shared materials and attending live sessions remain available to normal Kakshya accounts.
              </p>
            </div>
          </section>
        </div>

        {canApply ? (
          <section className="mt-4 rounded-panel border border-line bg-surface p-5 shadow-panel">
            <div>
              <h2 className="text-[14px] font-semibold text-ink">Request teacher onboarding</h2>
              <p className="mt-1 text-[10.8px] leading-5 text-muted">
                This only starts a conversation with the Kakshya team. It does not create a teacher profile or unlock Create Class.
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
                <span className="text-[10.5px] font-semibold text-ink">Anything useful for the team to know?</span>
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
        ) : null}
      </div>
    </WorkspaceShell>
  )
}

export default TeachingAccessPage
