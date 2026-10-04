import { useMemo, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Mail,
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

function Field({ label, icon: Icon, type = 'text', value, onChange, placeholder, autoComplete, required = true }) {
  const [visible, setVisible] = useState(false)
  const password = type === 'password'
  const resolvedType = password && visible ? 'text' : type

  return (
    <label className="block">
      <span className="mb-1.5 block text-[10.5px] font-semibold text-ink">{label}</span>
      <span className="relative block">
        {Icon ? (
          <Icon
            size={15}
            strokeWidth={1.8}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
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
            'focus-ring h-11 w-full rounded-control border border-line bg-surface pr-10 text-[11px] text-ink outline-none placeholder:text-muted hover:border-line-strong ' +
            (Icon ? 'pl-10' : 'pl-3.5')
          }
        />
        {password ? (
          <button
            type="button"
            onClick={() => setVisible((current) => !current)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            className="focus-ring absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-[7px] text-muted hover:bg-subtle"
          >
            {visible ? <EyeOff size={14} strokeWidth={1.8} /> : <Eye size={14} strokeWidth={1.8} />}
          </button>
        ) : null}
      </span>
    </label>
  )
}

function ErrorMessage({ children }) {
  if (!children) return null
  return (
    <p role="alert" className="rounded-control border border-danger/15 bg-danger-soft px-3 py-2.5 text-[9.8px] font-medium text-danger">
      {children}
    </p>
  )
}

function PrimaryButton({ children, disabled = false }) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className="focus-ring inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-brand px-4 text-[11.5px] font-semibold text-white shadow-[0_5px_14px_rgba(21,94,239,0.14)] hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-[#E4E7EC] disabled:text-muted disabled:shadow-none"
    >
      {children}
      <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
    </button>
  )
}

export function AuthEntryPage() {
  return (
    <AuthShell
      eyebrow="Welcome"
      title="How do you use Kakshya?"
      subtitle="Choose the shortest path. Teachers need an account to own classes and resources. Students can join a class without an email address."
      backTo={null}
    >
      <div className="space-y-3">
        <Link
          to="/auth/teacher/login"
          className="focus-ring flex items-start gap-3 rounded-row border border-line bg-surface p-4 shadow-panel hover:border-brand/25 hover:bg-subtle"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
            <GraduationCap size={20} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-semibold text-ink">I’m a teacher</span>
            <span className="mt-1 block text-[9.5px] leading-[15px] text-muted">
              Sign in to your classes, Library, teaching memory and live classroom.
            </span>
          </span>
          <ArrowRight size={16} strokeWidth={1.9} className="mt-1 shrink-0 text-muted" aria-hidden="true" />
        </Link>

        <div className="rounded-row border border-success/20 bg-success-soft/30 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-control bg-success-soft text-success">
              <UsersRound size={20} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-semibold text-ink">I’m a student</p>
              <p className="mt-1 text-[9.5px] leading-[15px] text-muted">
                Joining a teacher’s class should stay fast. A personal email address is not required.
              </p>
            </div>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Link
              to="/join"
              className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-success px-3 text-[10px] font-semibold text-white hover:bg-success-strong"
            >
              Join with class code
              <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
            </Link>
            <Link
              to="/auth/student/login"
              className="focus-ring inline-flex h-10 items-center justify-center rounded-control border border-line bg-surface px-3 text-[10px] font-semibold text-brand hover:bg-subtle"
            >
              Sign in to existing account
            </Link>
          </div>
        </div>
      </div>

      <p className="mt-5 text-center text-[8.8px] leading-[14px] text-muted">
        No institution setup is required to get started.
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

      const destination = location.state?.from || '/'
      navigate(destination, { replace: true })
    }, 250)
  }

  return (
    <AuthShell
      eyebrow="Teacher"
      title="Welcome back"
      subtitle="Sign in to your classes, resources and teaching workspace."
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="you@example.com" />
        <Field label="Password" icon={KeyRound} type="password" value={password} onChange={setPassword} autoComplete="current-password" placeholder="Enter password" />

        <div className="flex items-center justify-between gap-3">
          <p className="text-[8.8px] text-muted">Demo credentials are prefilled for frontend testing.</p>
          <Link to="/auth/forgot-password?role=teacher" className="focus-ring shrink-0 rounded-[6px] px-1 py-1 text-[9px] font-semibold text-brand hover:bg-brand-soft">
            Forgot password?
          </Link>
        </div>

        <ErrorMessage>{error}</ErrorMessage>
        <PrimaryButton disabled={busy || !email.trim() || !password}>{busy ? 'Signing in…' : 'Sign in'}</PrimaryButton>
      </form>

      <p className="mt-5 text-center text-[9.5px] text-muted">
        New to Kakshya?{' '}
        <Link to="/auth/teacher/register" className="focus-ring rounded-[5px] font-semibold text-brand">
          Create teacher account
        </Link>
      </p>
    </AuthShell>
  )
}

export function TeacherRegisterPage() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')

  const passwordValid = password.length >= 8
  const confirmValid = password === confirm

  function submit(event) {
    event.preventDefault()
    setError('')

    if (!passwordValid) {
      setError('Use at least 8 characters for your password.')
      return
    }

    if (!confirmValid) {
      setError('Passwords do not match.')
      return
    }

    const result = registerTeacher({ name, email, password })
    if (!result.ok) {
      setError(result.error)
      return
    }

    navigate('/', { replace: true })
  }

  return (
    <AuthShell
      eyebrow="Teacher account"
      title="Start teaching in Kakshya"
      subtitle="Create the account that owns your classes and reusable teaching material. Institution details can wait."
      compact
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Your name" icon={UserRound} value={name} onChange={setName} autoComplete="name" placeholder="e.g. Suresh Adhikari" />
        <Field label="Email" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="you@example.com" />
        <Field label="Password" icon={KeyRound} type="password" value={password} onChange={setPassword} autoComplete="new-password" placeholder="At least 8 characters" />
        <Field label="Confirm password" icon={ShieldCheck} type="password" value={confirm} onChange={setConfirm} autoComplete="new-password" placeholder="Repeat password" />

        <div className="rounded-control bg-[#F8FAFD] px-3 py-2.5 text-[8.8px] leading-[14px] text-muted">
          No college, department or institutional approval is required. Kakshya classes are teacher-owned.
        </div>

        <ErrorMessage>{error}</ErrorMessage>
        <PrimaryButton disabled={!name.trim() || !email.trim() || !password || !confirm}>Create account</PrimaryButton>
      </form>

      <p className="mt-5 text-center text-[9.5px] text-muted">
        Already have an account?{' '}
        <Link to="/auth/teacher/login" className="focus-ring rounded-[5px] font-semibold text-brand">Sign in</Link>
      </p>
    </AuthShell>
  )
}

export function StudentLoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState(demoCredentials.student.email)
  const [password, setPassword] = useState(demoCredentials.student.password)
  const [error, setError] = useState('')

  function submit(event) {
    event.preventDefault()
    setError('')
    const result = loginStudent({ email, password })

    if (!result.ok) {
      setError(result.error)
      return
    }

    navigate(location.state?.from || '/student', { replace: true })
  }

  return (
    <AuthShell
      eyebrow="Student"
      title="Continue your classes"
      subtitle="Sign in only if you already use an account. New students can join a teacher’s class without email."
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="you@example.com" />
        <Field label="Password" icon={KeyRound} type="password" value={password} onChange={setPassword} autoComplete="current-password" placeholder="Enter password" />
        <div className="flex items-center justify-between gap-3">
          <Link to="/join" className="focus-ring rounded-[6px] px-1 py-1 text-[9px] font-semibold text-success-strong hover:bg-success-soft">
            Join without email
          </Link>
          <Link to="/auth/forgot-password?role=student" className="focus-ring rounded-[6px] px-1 py-1 text-[9px] font-semibold text-brand hover:bg-brand-soft">
            Forgot password?
          </Link>
        </div>

        <ErrorMessage>{error}</ErrorMessage>
        <PrimaryButton disabled={!email.trim() || !password}>Sign in</PrimaryButton>
      </form>

      <p className="mt-5 rounded-control border border-line bg-surface px-3 py-2.5 text-[8.8px] leading-[14px] text-muted">
        Demo student credentials are prefilled. Student account creation is intentionally not forced into the class-join path.
      </p>
    </AuthShell>
  )
}

export function ForgotPasswordPage() {
  const [params] = useSearchParams()
  const initialRole = params.get('role') === 'student' ? 'student' : 'teacher'
  const [role, setRole] = useState(initialRole)
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)

  function submit(event) {
    event.preventDefault()
    requestPasswordReset({ role, email })
    setSent(true)
  }

  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Reset your password"
      subtitle="Enter the email used for your Kakshya account. The response stays intentionally generic."
      compact
    >
      {sent ? (
        <div>
          <div className="rounded-row border border-success/25 bg-success-soft p-4">
            <CheckCircle2 size={20} strokeWidth={1.9} className="text-success" aria-hidden="true" />
            <p className="mt-2 text-[11px] font-semibold text-success-strong">Check your reset instructions</p>
            <p className="mt-1 text-[9.3px] leading-[15px] text-[#426A55]">
              If an account exists for that email, Kakshya would send a reset link. In this frontend prototype, continue below to test the reset screen.
            </p>
          </div>
          <Link
            to="/auth/reset-password"
            className="focus-ring mt-3 inline-flex h-10 w-full items-center justify-center rounded-control bg-brand text-[10.5px] font-semibold text-white hover:bg-brand-strong"
          >
            Continue to prototype reset
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <p className="mb-1.5 text-[10.5px] font-semibold text-ink">Account type</p>
            <div className="grid grid-cols-2 gap-2 rounded-control bg-[#F2F4F7] p-1">
              {[
                ['teacher', 'Teacher'],
                ['student', 'Student'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRole(id)}
                  aria-pressed={role === id}
                  className={
                    'focus-ring h-9 rounded-[7px] text-[9.8px] font-semibold ' +
                    (role === id ? 'bg-white text-ink shadow-sm' : 'text-muted')
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <Field label="Email" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" placeholder="you@example.com" />
          <PrimaryButton disabled={!email.trim()}>Send reset instructions</PrimaryButton>
        </form>
      )}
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

    navigate(result.role === 'student' ? '/auth/student/login' : '/auth/teacher/login', {
      replace: true,
      state: { resetComplete: true },
    })
  }

  return (
    <AuthShell
      eyebrow="New password"
      title={pending ? 'Choose a new password' : 'Reset session expired'}
      subtitle={pending ? 'Use a new password for ' + pending.email + '.' : 'Request a fresh password reset to continue.'}
    >
      {pending ? (
        <form onSubmit={submit} className="space-y-4">
          <Field label="New password" icon={KeyRound} type="password" value={password} onChange={setPassword} autoComplete="new-password" placeholder="At least 8 characters" />
          <Field label="Confirm password" icon={ShieldCheck} type="password" value={confirm} onChange={setConfirm} autoComplete="new-password" placeholder="Repeat password" />
          <ErrorMessage>{error}</ErrorMessage>
          <PrimaryButton disabled={!password || !confirm}>Update password</PrimaryButton>
        </form>
      ) : (
        <Link
          to="/auth/forgot-password"
          className="focus-ring inline-flex h-10 w-full items-center justify-center rounded-control bg-brand text-[10.5px] font-semibold text-white hover:bg-brand-strong"
        >
          Request new reset
        </Link>
      )}
    </AuthShell>
  )
}
