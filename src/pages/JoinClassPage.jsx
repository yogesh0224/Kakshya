import { useMemo, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Hash,
  Info,
  QrCode,
  UserRound,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AuthShell from '../components/AuthShell'
import { findClassByJoinCode, joinClassByCode, normalizeJoinCode } from '../lib/localMemberships'
import { createStudentJoinSession, getAuthSession } from '../lib/localAuth'
import { getUserProfile } from '../lib/localSettings'

function JoinClassPage() {
  const { code: routeCode = '' } = useParams()
  const navigate = useNavigate()
  const authSession = getAuthSession()
  const studentProfile = getUserProfile('student')

  const initialCode = normalizeJoinCode(routeCode)
  const initialClass = findClassByJoinCode(initialCode)

  const [code, setCode] = useState(initialCode)
  const [step, setStep] = useState(() => (initialClass ? 'identity' : 'code'))
  const [name, setName] = useState(() =>
    authSession?.role === 'student' ? authSession.name || studentProfile.name || '' : '',
  )
  const [error, setError] = useState(() =>
    routeCode && !initialClass ? 'We could not find an active class with that code.' : '',
  )
  const [qrHint, setQrHint] = useState(false)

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
    setStep('identity')
  }

  function join(event) {
    event.preventDefault()

    const result = joinClassByCode({
      code,
      studentName: name,
      method: cameFromInviteLink ? 'Invite link' : 'Class code',
    })

    if (!result.ok) {
      setError(result.error)
      return
    }

    const session = createStudentJoinSession(name)
    if (!session.ok) {
      setError(session.error)
      return
    }

    navigate('/student/classes/' + result.classItem.id, {
      state: { joinedClass: result.classItem.title },
      replace: true,
    })
  }

  if (step === 'identity' && classItem) {
    return (
      <AuthShell
        role="student"
        title={'Join ' + classItem.title}
        subtitle="Enter your details to join this class."
        backTo="/join"
        backLabel="Back"
      >
        <div className="rounded-[9px] bg-[#F5F8FC] p-3.5">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] bg-brand-soft text-brand">
              <UsersRoundIcon />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[10.5px] font-semibold text-ink">
                {classItem.subject || classItem.context || classItem.title}
              </p>
              <p className="mt-0.5 text-[8.8px] text-muted">Code: {normalizeJoinCode(classItem.joinCode)}</p>
            </div>
          </div>
        </div>

        <form onSubmit={join} className="mt-5 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-[10px] font-semibold text-ink">Your name</span>
            <span className="relative block">
              <UserRound
                size={15}
                strokeWidth={1.8}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#667085]"
                aria-hidden="true"
              />
              <input
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setError('')
                }}
                autoComplete="name"
                placeholder="e.g. Sagar Thapa"
                className="auth-field h-11 w-full rounded-[8px] border border-[#D8E1ED] bg-white pl-10 pr-3.5 text-[10.5px] text-ink outline-none placeholder:text-[#98A2B3]"
                autoFocus
              />
            </span>
          </label>

          {error ? (
            <p role="alert" className="auth-state-enter rounded-[8px] border border-danger/15 bg-danger-soft px-3 py-2.5 text-[9.5px] font-medium text-danger">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={!name.trim()}
            className="auth-primary focus-ring inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-success px-4 text-[11px] font-semibold text-white hover:bg-success-strong disabled:cursor-not-allowed disabled:bg-[#E4E7EC] disabled:text-muted"
          >
            Join class
            <ArrowRight size={14.5} strokeWidth={2} aria-hidden="true" />
          </button>
        </form>

        <p className="mt-3 text-[8.8px] leading-[14px] text-muted">
          Your teacher may already have added you to this class.
        </p>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      role="student"
      title="Join a class"
      subtitle="Enter the class code shared by your teacher."
      backTo="/auth"
      backLabel="Back"
    >
      <form onSubmit={continueWithCode} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[10px] font-semibold text-ink">Class code</span>
          <span className="relative block">
            <Hash
              size={15}
              strokeWidth={1.8}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#667085]"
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
              className="auth-field h-11 w-full rounded-[8px] border border-[#D8E1ED] bg-white pl-10 pr-3.5 text-[11px] font-semibold tracking-[0.06em] text-ink outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-[#98A2B3]"
              autoFocus
            />
          </span>
        </label>

        {error ? (
          <p role="alert" className="auth-state-enter rounded-[8px] border border-danger/15 bg-danger-soft px-3 py-2.5 text-[9.5px] font-medium text-danger">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={!code}
          className="auth-primary focus-ring inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-brand px-4 text-[11px] font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-[#E4E7EC] disabled:text-muted"
        >
          Continue
          <ArrowRight size={14.5} strokeWidth={2} aria-hidden="true" />
        </button>
      </form>

      <div className="my-4 flex items-center gap-3 text-[9px] text-muted">
        <span className="h-px flex-1 bg-line" />
        <span>or</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <button
        type="button"
        onClick={() => setQrHint(true)}
        className="focus-ring inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] border border-brand/35 bg-white text-[10px] font-semibold text-brand transition-all hover:border-brand hover:bg-brand-soft"
      >
        <QrCode size={15} strokeWidth={1.8} aria-hidden="true" />
        Scan QR code
      </button>

      {qrHint ? (
        <p role="status" className="auth-state-enter mt-3 rounded-[8px] border border-line bg-[#F8FAFD] px-3 py-2.5 text-[8.8px] leading-[14px] text-muted">
          QR scanning will use the device camera when the scanner integration is connected.
        </p>
      ) : null}

      <div className="mt-4 flex items-start gap-2 rounded-[9px] bg-[#F4F8FF] px-3 py-3 text-[8.8px] leading-[14px] text-[#42516A]">
        <Info size={14} strokeWidth={1.8} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
        <p>You can join a class without an account if your teacher has already added you.</p>
      </div>

      <p className="mt-5 text-center text-[9px] text-muted">
        Already have a student account?{' '}
        <Link to="/auth/student/login" className="focus-ring rounded-[5px] font-semibold text-brand hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}

function UsersRoundIcon() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

export default JoinClassPage
