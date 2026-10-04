import { useMemo, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Mail,
  QrCode,
  ShieldCheck,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import AuthShell from '../components/AuthShell'
import {
  demoCredentials,
  getPendingPasswordReset,
  login,
  loginStudent,
  registerTeacher,
  requestPasswordReset,
  resetPassword,
} from '../lib/localAuth'

function Field({
  label,
  icon: Icon,
  type = 'text',
  value,
  onChange,
  placeholder,
  autoComplete,
  helper,
  required = true,
}) {
  const [visible, setVisible] = useState(false)
  const password = type === 'password'
  const resolvedType = password && visible ? 'text' : type

  return (
    <label className="block">
      <span className="mb-1.5 block text-[10px] font-semibold text-ink">{label}</span>
      <span className="relative block">
        {Icon ? (
          <Icon
            size={15}
            strokeWidth={1.8}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#667085]"
            aria-hidden="true"
          />
        ) : null}
        <input
          type={resolvedType}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          className={
            'auth-field h-11 w-full rounded-[8px] border border-[#D8E1ED] bg-white pr-10 text-[10.5px] text-ink outline-none placeholder:text-[#98A2B3] ' +
            (Icon ? 'pl-10' : 'pl-3.5')
          }
        />
        {password ? (
          <button
            type="button"
            onClick={() => setVisible((current) => !current)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            className="focus-ring absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-[7px] text-muted transition-colors hover:bg-subtle hover:text-ink"
          >
            {visible ? <EyeOff size={14} strokeWidth={1.8} /> : <Eye size={14} strokeWidth={1.8} />}
          </button>
        ) : null}
      </span>
      {helper ? <span className="mt-1.5 block text-[8.5px] text-muted">{helper}</span> : null}
    </label>
  )
}

function ErrorMessage({ children }) {
  if (!children) return null
  return (
    <p role="alert" className="auth-state-enter rounded-[8px] border border-danger/15 bg-danger-soft px-3 py-2.5 text-[9.5px] font-medium text-danger">
      {children}
    </p>
  )
}

function PrimaryButton({ children, disabled = false, tone = 'brand' }) {
  const toneClass =
    tone === 'success'
      ? 'bg-success hover:bg-success-strong'
      : 'bg-brand hover:bg-brand-strong'

  return (
    <button
      type="submit"
      disabled={disabled}
      className={
        'auth-primary focus-ring inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] px-4 text-[11px] font-semibold text-white disabled:cursor-not-allowed disabled:bg-[#E4E7EC] disabled:text-muted disabled:shadow-none ' +
        toneClass
      }
    >
      {children}
      <ArrowRight size={14.5} strokeWidth={2} aria-hidden="true" />
    </button>
  )
}

function Divider({ label = 'or' }) {
  return (
    <div className="my-4 flex items-center gap-3 text-[9px] text-muted">
      <span className="h-px flex-1 bg-line" />
      <span>{label}</span>
      <span className="h-px flex-1 bg-line" />
    </div>
  )
}

function RememberRow({ forgotTo, role = 'teacher' }) {
  const [remember, setRemember] = useState(true)

  return (
    <div className="flex items-center justify-between gap-3">
      <label className="flex cursor-pointer items-center gap-2 text-[9px] text-[#42516A]">
        <input
          type="checkbox"
          checked={remember}
          onChange={(event) => setRemember(event.target.checked)}
          className="h-3.5 w-3.5 rounded border-line text-brand accent-[#155EEF]"
        />
        Remember me
      </label>
      <Link
        to={forgotTo || '/auth/forgot-password?role=' + role}
        className="focus-ring rounded-[6px] px-1 py-1 text-[9px] font-semibold text-brand transition-colors hover:bg-brand-soft"
      >
        Forgot password?
      </Link>
    </div>
  )
}

export function AuthEntryPage() {
  return (
    <AuthShell
      title="Welcome to Kakshya"
      subtitle="Continue as a teacher or join as a student."
      backTo={null}
      centerHeader
    >
      <div className="space-y-3">
        <Link
          to="/auth/teacher/login"
          className="auth-role-card focus-ring group flex items-center gap-3 rounded-[11px] border border-[#D9E3EF] bg-white p-4"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
            <GraduationCap size={21} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-semibold text-ink">I’m a teacher</span>
            <span className="mt-1 block text-[9.5px] leading-[15px] text-muted">
              Create and manage classes, share materials and start teaching.
            </span>
          </span>
          <ArrowRight size={16} strokeWidth={1.9} className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden="true" />
        </Link>

        <Link
          to="/join"
          className="auth-role-card focus-ring group flex items-center gap-3 rounded-[11px] border border-[#D9E3EF] bg-white p-4"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[10px] bg-success-soft text-success">
            <UsersRound size={21} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-semibold text-ink">I’m a student</span>
            <span className="mt-1 block text-[9.5px] leading-[15px] text-muted">
              Join a class with a code or sign in to access your classes.
            </span>
          </span>
          <ArrowRight size={16} strokeWidth={1.9} className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-success" aria-hidden="true" />
        </Link>
      </div>
    </AuthShell>
  )
}

export function TeacherLoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState(demoCredentials.teacher.email)
  const [password, setPassword] = useState(demoCredentials.teacher.password)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)

    window.setTimeout(() => {
      const result = login({ role: 'teacher', email, password })
      setBusy(false)

      if (!result.ok) {
        setError(result.error)
        return
      }

      navigate(location.state?.from || '/', { replace: true })
    }, 280)
  }

  return (
    <AuthShell
      role="teacher"
      title="Teacher sign in"
      subtitle="Sign in to access your classes, Library and live teaching tools."
      backLabel="Back"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="yourname@example.com" />
        <Field label="Password" icon={KeyRound} type="password" value={password} onChange={setPassword} autoComplete="current-password" placeholder="Enter your password" />

        <RememberRow role="teacher" />
        <ErrorMessage>{error}</ErrorMessage>

        <PrimaryButton disabled={busy || !email.trim() || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </PrimaryButton>
      </form>

      <Divider />

      <p className="mb-2 text-center text-[9px] text-muted">New to Kakshya?</p>
      <Link
        to="/auth/teacher/register"
        className="focus-ring inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] border border-brand/35 bg-white text-[10px] font-semibold text-brand transition-all hover:border-brand hover:bg-brand-soft"
      >
        <UserRound size={14.5} strokeWidth={1.8} aria-hidden="true" />
        Create a teacher account
      </Link>
    </AuthShell>
  )
}

export function TeacherRegisterPage() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function submit(event) {
    event.preventDefault()
    setError('')

    if (password.length < 8) {
      setError('Use at least 8 characters for your password.')
      return
    }

    setBusy(true)
    window.setTimeout(() => {
      const result = registerTeacher({ name, email, password })
      setBusy(false)

      if (!result.ok) {
        setError(result.error)
        return
      }

      navigate('/', { replace: true })
    }, 280)
  }

  return (
    <AuthShell
      role="teacher"
      title="Create your teacher account"
      subtitle="Start teaching with your own classes."
      backTo="/auth/teacher/login"
      backLabel="Back"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name" icon={UserRound} value={name} onChange={setName} autoComplete="name" placeholder="Your full name" />
        <Field label="Email" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="yourname@example.com" />
        <Field
          label="Password"
          icon={KeyRound}
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          placeholder="Create a password"
          helper="Use at least 8 characters."
        />

        <ErrorMessage>{error}</ErrorMessage>
        <PrimaryButton disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </PrimaryButton>
      </form>

      <p className="mt-5 text-center text-[9.5px] text-muted">
        Already have an account?{' '}
        <Link to="/auth/teacher/login" className="focus-ring rounded-[5px] font-semibold text-brand hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}

export function StudentLoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [identifier, setIdentifier] = useState(demoCredentials.student.username || demoCredentials.student.email)
  const [password, setPassword] = useState(demoCredentials.student.password)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)

    window.setTimeout(() => {
      const result = loginStudent({ identifier, password })
      setBusy(false)

      if (!result.ok) {
        setError(result.error)
        return
      }

      navigate(location.state?.from || '/student', { replace: true })
    }, 280)
  }

  return (
    <AuthShell
      role="student"
      title="Student sign in"
      subtitle="Access your classes and saved materials."
      backLabel="Back"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field
          label="Email or username"
          icon={Mail}
          value={identifier}
          onChange={setIdentifier}
          autoComplete="username"
          placeholder="Email or username"
        />
        <Field
          label="Password"
          icon={KeyRound}
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          placeholder="Password"
        />

        <RememberRow role="student" />
        <ErrorMessage>{error}</ErrorMessage>

        <PrimaryButton disabled={busy || !identifier.trim() || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </PrimaryButton>
      </form>

      <Divider />

      <Link
        to="/join"
        className="focus-ring inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] border border-brand/35 bg-white text-[10px] font-semibold text-brand transition-all hover:border-brand hover:bg-brand-soft"
      >
        <QrCode size={14.5} strokeWidth={1.8} aria-hidden="true" />
        Join a class with code
      </Link>
    </AuthShell>
  )
}

export function ForgotPasswordPage() {
  const [params] = useSearchParams()
  const role = params.get('role') === 'student' ? 'student' : 'teacher'
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)

  function submit(event) {
    event.preventDefault()
    requestPasswordReset({ role, email })
    setSent(true)
  }

  return (
    <AuthShell
      role={role}
      title="Forgot your password?"
      subtitle="Enter your email and we’ll send you a link to reset your password."
      backTo={role === 'student' ? '/auth/student/login' : '/auth/teacher/login'}
      backLabel="Back"
    >
      {sent ? (
        <div className="auth-state-enter">
          <div className="rounded-[10px] border border-brand/15 bg-[#F5F8FF] p-4">
            <CheckCircle2 size={19} strokeWidth={1.9} className="text-brand" aria-hidden="true" />
            <p className="mt-2 text-[10.5px] font-semibold text-ink">Check your email</p>
            <p className="mt-1 text-[9px] leading-[15px] text-muted">
              If an account exists for that email, reset instructions are ready.
            </p>
          </div>

          <Link
            to="/auth/reset-password"
            className="focus-ring auth-primary mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-brand text-[10.5px] font-semibold text-white hover:bg-brand-strong"
          >
            Continue
            <ArrowRight size={14.5} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email address" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="you@example.com" />
          <PrimaryButton>Send reset link</PrimaryButton>
        </form>
      )}

      <p className="mt-5 text-center">
        <Link
          to={role === 'student' ? '/auth/student/login' : '/auth/teacher/login'}
          className="focus-ring rounded-[6px] px-1 py-1 text-[9px] font-semibold text-brand hover:underline"
        >
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  )
}

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const pending = useMemo(() => getPendingPasswordReset(), [])
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')

  function submit(event) {
    event.preventDefault()
    setError('')

    if (password.length < 8) {
      setError('Use at least 8 characters for your password.')
      return
    }

    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }

    const result = resetPassword({ password })
    if (!result.ok) {
      setError(result.error)
      return
    }

    navigate(result.role === 'student' ? '/auth/student/login' : '/auth/teacher/login', { replace: true })
  }

  if (!pending) {
    return (
      <AuthShell
        title="Reset link expired"
        subtitle="Request a new password reset to continue."
        backTo="/auth/forgot-password"
        backLabel="Back"
      >
        <Link
          to="/auth/forgot-password"
          className="focus-ring auth-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-brand text-[10.5px] font-semibold text-white hover:bg-brand-strong"
        >
          Request new reset
          <ArrowRight size={14.5} strokeWidth={2} aria-hidden="true" />
        </Link>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      role={pending.role}
      title="Reset your password"
      subtitle="Enter a new password for your account."
      backTo={pending.role === 'student' ? '/auth/student/login' : '/auth/teacher/login'}
      backLabel="Back"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field
          label="New password"
          icon={KeyRound}
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          placeholder="Create a new password"
          helper="Use at least 8 characters."
        />
        <Field
          label="Confirm new password"
          icon={ShieldCheck}
          type="password"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          placeholder="Confirm new password"
        />

        <ErrorMessage>{error}</ErrorMessage>
        <PrimaryButton disabled={!password || !confirm}>Reset password</PrimaryButton>
      </form>
    </AuthShell>
  )
}
