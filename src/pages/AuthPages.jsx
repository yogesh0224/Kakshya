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
  loginAccount,
  loginStudent,
  registerAccount,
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
    <label className="auth-field-group block">
      <span className="mb-2 block text-[13px] font-semibold text-ink">{label}</span>
      <span className="auth-control relative block">
        {Icon ? (
          <Icon
            size={18}
            strokeWidth={1.8}
            className="auth-leading-icon pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#667085]"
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
            'auth-field h-[52px] w-full rounded-[10px] border border-[#D8E1ED] bg-white pr-12 text-[15px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-[#98A2B3] ' +
            (Icon ? 'pl-12' : 'pl-4')
          }
        />
        {password ? (
          <button
            type="button"
            onClick={() => setVisible((current) => !current)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            className="auth-icon-button focus-ring absolute right-2.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-[8px] text-muted transition-colors hover:bg-subtle hover:text-ink"
          >
            {visible ? <EyeOff size={17} strokeWidth={1.8} /> : <Eye size={17} strokeWidth={1.8} />}
          </button>
        ) : null}
      </span>
      {helper ? <span className="mt-2 block text-[12.5px] leading-5 text-muted">{helper}</span> : null}
    </label>
  )
}

function ErrorMessage({ children }) {
  if (!children) return null
  return (
    <p role="alert" className="auth-state-enter rounded-[9px] border border-danger/15 bg-danger-soft px-3.5 py-3 text-[13px] font-medium leading-5 text-danger">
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
        'auth-primary focus-ring inline-flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] px-4 text-[15px] font-semibold text-white disabled:cursor-not-allowed disabled:bg-[#E4E7EC] disabled:text-muted disabled:shadow-none ' +
        toneClass
      }
    >
      {children}
      <ArrowRight className="auth-arrow" size={17} strokeWidth={2} aria-hidden="true" />
    </button>
  )
}

function Divider({ label = 'or' }) {
  return (
    <div className="auth-divider my-5 flex items-center gap-3 text-[12px] text-muted">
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
      <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-[#42516A]">
        <input
          type="checkbox"
          checked={remember}
          onChange={(event) => setRemember(event.target.checked)}
          className="h-4 w-4 rounded border-line text-brand accent-[#155EEF]"
        />
        Remember me
      </label>
      <Link
        to={forgotTo || '/auth/forgot-password?role=' + role}
        className="focus-ring rounded-[6px] px-1 py-1 text-[13px] font-semibold text-brand transition-colors hover:bg-brand-soft"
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
      subtitle="One account for the classes you teach and the classes you join."
      backTo={null}
    >
      <div className="auth-sequence space-y-3">
        <Link
          to="/auth/login"
          className="auth-primary focus-ring inline-flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-brand px-4 text-[15px] font-semibold text-white hover:bg-brand-strong"
        >
          Sign in
          <ArrowRight className="auth-arrow" size={17} strokeWidth={2} aria-hidden="true" />
        </Link>

        <Link
          to="/auth/register"
          className="auth-secondary focus-ring inline-flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] border border-brand/35 bg-white text-[14px] font-semibold text-brand hover:bg-brand-soft"
        >
          <UserRound size={15} strokeWidth={1.8} aria-hidden="true" />
          Create account
        </Link>

        <Divider label="or" />

        <Link
          to="/join"
          className="auth-role-card focus-ring group flex items-center gap-4 rounded-[12px] border border-[#D9E3EF] bg-white p-4"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[11px] bg-success-soft text-success">
            <QrCode size={21} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-ink">Join a class</span>
            <span className="mt-1 block text-[12.5px] leading-5 text-muted">Use a class code or invitation link.</span>
          </span>
          <ArrowRight size={17} strokeWidth={1.9} className="shrink-0 text-muted" aria-hidden="true" />
        </Link>
      </div>
    </AuthShell>
  )
}

export function AccountLoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [identifier, setIdentifier] = useState(demoCredentials.account.email)
  const [password, setPassword] = useState(demoCredentials.account.password)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)

    window.setTimeout(() => {
      const result = loginAccount({ identifier, password })
      setBusy(false)
      if (!result.ok) {
        setError(result.error)
        return
      }
      navigate(location.state?.from || '/app', { replace: true })
    }, 220)
  }

  return (
    <AuthShell
      title="Sign in to Kakshya"
      subtitle="Your account follows you whether you are teaching, learning, or both."
      backLabel="Back"
    >
      <form onSubmit={submit} className="auth-form-stagger space-y-5">
        <Field
          label="Email or username"
          icon={UserRound}
          value={identifier}
          onChange={setIdentifier}
          autoComplete="username"
          placeholder="you@example.com"
        />
        <Field
          label="Password"
          icon={KeyRound}
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          placeholder="Enter your password"
        />

        <RememberRow forgotTo="/auth/forgot-password" />
        <ErrorMessage>{error}</ErrorMessage>

        <PrimaryButton disabled={busy || !identifier.trim() || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </PrimaryButton>
      </form>

      <Divider />

      <p className="mb-2.5 text-center text-[13px] text-muted">New to Kakshya?</p>
      <Link
        to="/auth/register"
        className="auth-secondary focus-ring inline-flex h-[48px] w-full items-center justify-center gap-2.5 rounded-[10px] border border-brand/35 bg-white text-[14px] font-semibold text-brand hover:bg-brand-soft"
      >
        <UserRound size={14.5} strokeWidth={1.8} aria-hidden="true" />
        Create account
      </Link>
    </AuthShell>
  )
}

export function AccountRegisterPage() {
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
      const result = registerAccount({ name, email, password })
      setBusy(false)
      if (!result.ok) {
        setError(result.error)
        return
      }
      navigate('/app', { replace: true })
    }, 220)
  }

  return (
    <AuthShell
      title="Create your Kakshya account"
      subtitle="Create classes, join classes, or do both from the same account."
      backTo="/auth/login"
      backLabel="Back"
    >
      <form onSubmit={submit} className="auth-form-stagger space-y-5">
        <Field label="Full name" icon={UserRound} value={name} onChange={setName} autoComplete="name" placeholder="Your full name" />
        <Field label="Email" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="you@example.com" />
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

      <p className="mt-6 text-center text-[13px] text-muted">
        Already have an account?{' '}
        <Link to="/auth/login" className="focus-ring rounded-[5px] font-semibold text-brand hover:underline">
          Sign in
        </Link>
      </p>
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

      navigate(location.state?.from || '/app', { replace: true })
    }, 280)
  }

  return (
    <AuthShell
      role="teacher"
      title="Teacher sign in"
      subtitle="Sign in to access your classes, Library and live teaching tools."
      backLabel="Back"
    >
      <form onSubmit={submit} className="auth-form-stagger space-y-5">
        <Field label="Email" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="yourname@example.com" />
        <Field label="Password" icon={KeyRound} type="password" value={password} onChange={setPassword} autoComplete="current-password" placeholder="Enter your password" />

        <RememberRow role="teacher" />
        <ErrorMessage>{error}</ErrorMessage>

        <PrimaryButton disabled={busy || !email.trim() || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </PrimaryButton>
      </form>

      <Divider />

      <p className="mb-2.5 text-center text-[13px] text-muted">New to Kakshya?</p>
      <Link
        to="/auth/teacher/register"
        className="auth-secondary focus-ring inline-flex h-[48px] w-full items-center justify-center gap-2.5 rounded-[10px] border border-brand/35 bg-white text-[14px] font-semibold text-brand transition-all hover:border-brand hover:bg-brand-soft"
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

      navigate('/app', { replace: true })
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
      <form onSubmit={submit} className="auth-form-stagger space-y-5">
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

      <p className="mt-6 text-center text-[13px] text-muted">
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
      subtitle="Use the username and password provided by your teacher."
      backLabel="Back"
    >
      <form onSubmit={submit} className="auth-form-stagger space-y-5">
        <Field
          label="Username"
          icon={UserRound}
          value={identifier}
          onChange={setIdentifier}
          autoComplete="username"
          placeholder="Username from your teacher"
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
        className="auth-secondary focus-ring inline-flex h-[48px] w-full items-center justify-center gap-2.5 rounded-[10px] border border-brand/35 bg-white text-[14px] font-semibold text-brand transition-all hover:border-brand hover:bg-brand-soft"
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

  if (role === 'student') {
    return (
      <AuthShell
        role="student"
        title="Forgot your password?"
        subtitle="Student access is managed by your teacher."
        backTo="/auth/student/login"
        backLabel="Back"
      >
        <div className="auth-state-enter rounded-[12px] border border-brand/15 bg-[#F5F8FF] p-4 text-center">
          <KeyRound size={22} strokeWidth={1.8} className="mx-auto text-brand" aria-hidden="true" />
          <p className="mt-3 text-[15px] font-semibold text-ink">Ask your teacher to reset it</p>
          <p className="mx-auto mt-2 max-w-[320px] text-[13px] leading-5 text-muted">
            Your teacher can create a new temporary password from the Students page and share it with you privately.
          </p>
        </div>

        <Link
          to="/auth/student/login"
          className="auth-secondary focus-ring mt-4 inline-flex h-[48px] w-full items-center justify-center rounded-[10px] border border-brand/35 bg-white text-[14px] font-semibold text-brand hover:bg-brand-soft"
        >
          Back to student sign in
        </Link>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      role={role}
      title="Forgot your password?"
      subtitle="Enter your email and we’ll send you a link to reset your password."
      backTo="/auth/teacher/login"
      backLabel="Back"
    >
      {sent ? (
        <div className="auth-state-enter">
          <div className="rounded-[10px] border border-brand/15 bg-[#F5F8FF] p-4">
            <CheckCircle2 size={19} strokeWidth={1.9} className="text-brand" aria-hidden="true" />
            <p className="mt-2.5 text-[15px] font-semibold text-ink">Check your email</p>
            <p className="mt-1.5 text-[13px] leading-5 text-muted">
              If an account exists for that email, reset instructions are ready.
            </p>
          </div>

          <Link
            to="/auth/reset-password"
            className="focus-ring auth-primary mt-4 inline-flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-brand text-[15px] font-semibold text-white hover:bg-brand-strong"
          >
            Continue
            <ArrowRight className="auth-arrow" size={17} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="auth-form-stagger space-y-5">
          <Field label="Email address" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="you@example.com" />
          <PrimaryButton>Send reset link</PrimaryButton>
        </form>
      )}

      <p className="mt-6 text-center">
        <Link
          to={role === 'student' ? '/auth/student/login' : '/auth/teacher/login'}
          className="focus-ring rounded-[6px] px-1 py-1 text-[13px] font-semibold text-brand hover:underline"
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
          className="focus-ring auth-primary inline-flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-brand text-[15px] font-semibold text-white hover:bg-brand-strong"
        >
          Request new reset
          <ArrowRight className="auth-arrow" size={17} strokeWidth={2} aria-hidden="true" />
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
      <form onSubmit={submit} className="auth-form-stagger space-y-5">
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
