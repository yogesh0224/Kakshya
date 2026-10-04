import { useMemo, useState } from 'react'
import {
  ArrowRight,
  Hash,
  Info,
  QrCode,
  ShieldCheck,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AuthShell from '../components/AuthShell'
import { findClassByJoinCode, normalizeJoinCode, requestClassJoin } from '../lib/localMemberships'
import { getAuthSession } from '../lib/localAuth'

function ClassSummary({ classItem }) {
  return (
    <div className="auth-sequence rounded-[11px] bg-[#F5F8FC] p-4">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
          <ShieldCheck size={18} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold text-ink">{classItem.title}</p>
          <p className="mt-1 text-[12.5px] text-muted">
            {classItem.subject || classItem.context || 'Class'} · Code {normalizeJoinCode(classItem.joinCode || classItem.classCode)}
          </p>
        </div>
      </div>
    </div>
  )
}

function JoinClassPage() {
  const { code: routeCode = '' } = useParams()
  const navigate = useNavigate()
  const authSession = getAuthSession()

  const initialCode = normalizeJoinCode(routeCode)
  const initialClass = findClassByJoinCode(initialCode)

  const [code, setCode] = useState(initialCode)
  const [step, setStep] = useState(() => (initialClass ? 'confirm' : 'code'))
  const [error, setError] = useState(() =>
    routeCode && !initialClass ? 'We could not find an active class with that code.' : '',
  )
  const [qrHint, setQrHint] = useState(false)
  const [requested, setRequested] = useState(false)

  const classItem = useMemo(() => findClassByJoinCode(code), [code])
  const cameFromInviteLink = Boolean(routeCode)

  function continueWithCode(event) {
    event.preventDefault()
    setQrHint(false)

    if (!classItem) {
      setError('We could not find an active class with that code.')
      return
    }

    setError('')
    setStep('confirm')
  }

  function join(event) {
    event.preventDefault()

    if (authSession?.role !== 'student') return

    const result = requestClassJoin({
      code,
      studentName: authSession.name,
      studentId: authSession.userId,
      method: cameFromInviteLink ? 'Invite link' : 'Class code',
    })

    if (!result.ok) {
      setError(result.error)
      return
    }

    if (result.alreadyEnrolled) {
      navigate('/student/classes/' + result.classItem.id, { replace: true })
      return
    }

    setRequested(true)
  }

  if (requested && classItem) {
    return (
      <AuthShell
        role="student"
        title="Request sent"
        subtitle="Your teacher will approve access to this class."
        backTo="/student/classes"
        backLabel="Classes"
      >
        <ClassSummary classItem={classItem} />

        <div className="auth-state-enter mt-5 rounded-[12px] border border-success/25 bg-success-soft/60 px-4 py-4 text-center">
          <ShieldCheck size={22} strokeWidth={1.9} className="mx-auto text-success" aria-hidden="true" />
          <p className="mt-2 text-[14px] font-semibold text-success-strong">Waiting for teacher approval</p>
          <p className="mx-auto mt-1 max-w-[320px] text-[12.5px] leading-5 text-[#426A55]">
            Once approved, the class will appear automatically in your student workspace.
          </p>
        </div>

        <Link
          to="/student/classes"
          className="auth-secondary focus-ring mt-4 inline-flex h-[48px] w-full items-center justify-center rounded-[10px] border border-brand/30 bg-white text-[14px] font-semibold text-brand hover:bg-brand-soft"
        >
          Back to my classes
        </Link>
      </AuthShell>
    )
  }

  if (step === 'confirm' && classItem) {
    if (authSession?.role !== 'student') {
      const returnPath = '/join/' + normalizeJoinCode(classItem.joinCode || classItem.classCode)

      return (
        <AuthShell
          role="student"
          title="Sign in to continue"
          subtitle="Use the student credentials provided by your teacher."
          backTo="/join"
          backLabel="Back"
        >
          <ClassSummary classItem={classItem} />

          <Link
            to="/auth/student/login"
            state={{ from: returnPath }}
            className="auth-primary focus-ring mt-5 inline-flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-brand px-4 text-[15px] font-semibold text-white hover:bg-brand-strong"
          >
            Student sign in
            <ArrowRight className="auth-arrow" size={17} strokeWidth={2} aria-hidden="true" />
          </Link>

          <div className="auth-state-enter mt-4 flex items-start gap-2.5 rounded-[10px] bg-[#F4F8FF] px-3.5 py-3.5 text-[12.5px] leading-5 text-[#42516A]">
            <Info size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            <p>If your teacher has already added you, use the username and temporary password they gave you.</p>
          </div>
        </AuthShell>
      )
    }

    return (
      <AuthShell
        role="student"
        title="Request class access"
        subtitle="Your teacher must approve access before the class appears in your workspace."
        backTo="/join"
        backLabel="Back"
      >
        <ClassSummary classItem={classItem} />

        <div className="mt-4 rounded-[10px] border border-line bg-white px-4 py-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">Joining as</p>
          <p className="mt-1 text-[14px] font-semibold text-ink">{authSession.name}</p>
          {authSession.username ? <p className="mt-0.5 text-[12px] text-muted">@{authSession.username}</p> : null}
        </div>

        {error ? (
          <p role="alert" className="auth-state-enter mt-4 rounded-[9px] border border-danger/15 bg-danger-soft px-3.5 py-3 text-[13px] font-medium leading-5 text-danger">
            {error}
          </p>
        ) : null}

        <form onSubmit={join} className="mt-5">
          <button
            type="submit"
            className="auth-primary focus-ring inline-flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-success px-4 text-[15px] font-semibold text-white hover:bg-success-strong"
          >
            Join class
            <ArrowRight className="auth-arrow" size={17} strokeWidth={2} aria-hidden="true" />
          </button>
        </form>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      role="student"
      title="Join a class"
      subtitle="Enter a class code, then sign in with your teacher-provided student credentials."
      backTo="/auth"
      backLabel="Back"
    >
      <form onSubmit={continueWithCode} className="auth-form-stagger space-y-5">
        <label className="block">
          <span className="mb-2 block text-[13px] font-semibold text-ink">Class code</span>
          <span className="relative block">
            <Hash
              size={18}
              strokeWidth={1.8}
              className="auth-leading-icon pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#667085]"
              aria-hidden="true"
            />
            <input
              value={code}
              onChange={(event) => {
                setCode(normalizeJoinCode(event.target.value))
                setError('')
                setQrHint(false)
              }}
              autoCapitalize="characters"
              autoComplete="off"
              inputMode="text"
              placeholder="e.g. 7K4B9D"
              className="auth-field h-[52px] w-full rounded-[10px] border border-[#D8E1ED] bg-white pl-12 pr-4 text-[15px] font-semibold tracking-[0.06em] text-ink outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-[#98A2B3]"
              required
              autoFocus
            />
          </span>
        </label>

        {error ? (
          <p role="alert" className="auth-state-enter rounded-[9px] border border-danger/15 bg-danger-soft px-3.5 py-3 text-[13px] font-medium leading-5 text-danger">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          className="auth-primary focus-ring inline-flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-brand px-4 text-[15px] font-semibold text-white hover:bg-brand-strong"
        >
          Continue
          <ArrowRight className="auth-arrow" size={17} strokeWidth={2} aria-hidden="true" />
        </button>
      </form>

      <div className="auth-divider my-5 flex items-center gap-3 text-[12px] text-muted">
        <span className="h-px flex-1 bg-line" />
        <span>or</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <button
        type="button"
        onClick={() => setQrHint(true)}
        className="auth-secondary focus-ring inline-flex h-[48px] w-full items-center justify-center gap-2.5 rounded-[10px] border border-brand/35 bg-white text-[14px] font-semibold text-brand transition-all hover:border-brand hover:bg-brand-soft"
      >
        <QrCode size={16} strokeWidth={1.8} aria-hidden="true" />
        Scan QR code
      </button>

      {qrHint ? (
        <p role="status" className="auth-state-enter mt-3 rounded-[9px] border border-line bg-[#F8FAFD] px-3.5 py-3 text-[12.5px] leading-5 text-muted">
          QR scanning will use the device camera when the scanner integration is connected.
        </p>
      ) : null}

      <div className="auth-state-enter mt-4 flex items-start gap-2.5 rounded-[10px] bg-[#F4F8FF] px-3.5 py-3.5 text-[12.5px] leading-5 text-[#42516A]">
        <Info size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
        <p>Teacher-added students are already enrolled. In that case, simply sign in to see the class.</p>
      </div>

      <p className="mt-6 text-center text-[13px] text-muted">
        Already have student credentials?{' '}
        <Link to="/auth/student/login" className="focus-ring rounded-[5px] font-semibold text-brand hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}

export default JoinClassPage
