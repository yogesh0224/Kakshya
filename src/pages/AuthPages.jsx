import { useEffect, useRef, useState } from 'react'
import { validateEmail, validateLogin, validateRegistration, validatePasswordPair, readPasswordResetProof, scrubPasswordResetUrl } from '../lib/authFormValidation'
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  QrCode,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { refreshClassroomDirectory } from '../lib/classroomStartup'
import { getAuthSession } from '../lib/localAuth'
import AuthShell from '../components/AuthShell'
import VerificationLayout from '../components/VerificationLayout'
import {
  changeKakshyaPassword,
  confirmKakshyaPasswordReset,
  loginWithKakshya,
  registerWithKakshya,
  requestKakshyaPasswordReset,
  resendKakshyaEmailVerification,
  confirmKakshyaEmailVerification,
  hydrateAuthentication,
} from '../lib/authenticateApi'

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
            'auth-field h-12 w-full rounded-[10px] border border-[#D8E1ED] bg-white pr-12 text-[15px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-muted ' +
            (Icon ? 'pl-12' : 'pl-4')
          }
        />
        {password ? (
          <button
            type="button"
            onClick={() => setVisible((current) => !current)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            className="auth-icon-button focus-ring absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-[8px] text-muted transition-colors hover:bg-subtle hover:text-ink"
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
  const [identifier, setIdentifier] = useState(() => (
    typeof location.state?.email === 'string' ? location.state.email : ''
  ))
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const validationError = validateLogin({ identifier, password })
    if (validationError) { setError(validationError); return }
    setError('')
    setBusy(true)

    const result = await loginWithKakshya({ identifier: identifier.trim(), password })
    setBusy(false)
    if (!result.ok) {
      if (result.verificationRequired) {
        navigate('/auth/check-email', {
          state: { email: validateEmail(identifier) ? '' : identifier.trim().toLowerCase(), from: location.state?.from === '/institutions' ? '/institutions' : undefined },
          replace: true,
        })
        return
      }
      setError(result.error)
      return
    }
    // Managed accounts cannot read classes until they replace their
    // temporary password. Avoid the guaranteed 403 and stale empty directory.
    // The password-change success path starts the first authorized refresh.
    if (!result.session?.mustChangePassword) void refreshClassroomDirectory()
    navigate(location.state?.from || '/app', { replace: true })
  }

  return (
    <AuthShell
      title="Welcome back"
      backTo="/"
      backLabel="Back to home"
    >
      <form onSubmit={submit} className="space-y-4">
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

        <div className="flex justify-end">
          <Link
            to="/auth/forgot-password"
            className="focus-ring rounded-[6px] px-1 py-1 text-[13px] font-semibold text-brand hover:bg-brand-soft"
          >
            Forgot password?
          </Link>
        </div>
        <ErrorMessage>{error}</ErrorMessage>

        <PrimaryButton disabled={busy || !identifier.trim() || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </PrimaryButton>
      </form>

      <p className="mt-5 text-center text-sm text-muted">
        New to Kakshya?{' '}
        <Link to="/auth/register"
          state={location.state?.from === '/institutions' ? { from: '/institutions' } : undefined}
          className="focus-ring rounded font-semibold text-brand hover:underline">Create account</Link>
      </p>
      <section aria-label="Shared board access" className="mt-6 border-t border-line pt-4">
        <h2 className="text-center text-[13px] font-semibold text-muted">Using a shared board?</h2>
        <div className="mt-2 grid gap-2 min-[370px]:grid-cols-2">
          <Link to="/board" className="ui-control ui-button focus-ring text-brand hover:bg-brand-soft">Use a board PIN</Link>
          <Link to="/classroom" className="ui-control ui-button focus-ring text-brand hover:bg-brand-soft">Institution board</Link>
        </div>
      </section>
    </AuthShell>
  )
}

export function AccountRegisterPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const validationError = validateRegistration({ name, email, password })
    if (validationError) { setError(validationError); return }
    setError('')

    setBusy(true)
    const result = await registerWithKakshya({ name: name.trim(), email: email.trim(), password })
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    // Registration creates an inactive account; verification must happen
    // before the user can log in or access class data.
    navigate('/auth/check-email', {
      state: { email: email.trim().toLowerCase(), from: location.state?.from === '/institutions' ? '/institutions' : undefined },
      replace: true,
    })
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="One account for the classes you learn in and teach."
      backTo="/auth/login"
      backLabel="Back to sign in"
    >
      <form onSubmit={submit} className="space-y-5">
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
        <PrimaryButton disabled={busy || !name.trim() || !email.trim() || !password}>
          {busy ? 'Creating account…' : 'Create account'}
        </PrimaryButton>
      </form>

      <p className="mt-6 text-center text-[13px] text-muted">
        Already have an account?{' '}
        <Link to="/auth/login" state={location.state?.from === '/institutions' ? { from: '/institutions' } : undefined} className="focus-ring rounded-[5px] font-semibold text-brand hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}

export function CheckEmailPage() {
  const location = useLocation()
  const initialEmail = typeof location.state?.email === 'string'
    ? location.state.email.trim().toLowerCase()
    : ''
  const [email, setEmail] = useState(initialEmail)
  const [showResend, setShowResend] = useState(() => Boolean(validateEmail(initialEmail)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const validEmail = !validateEmail(email)
  const displayEmail = email.trim()

  function updateEmail(value) {
    setEmail(value)
    setError('')
    setNotice('')
  }

  async function resend(event) {
    event.preventDefault()
    if (busy) return
    const validationError = validateEmail(email)
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    setNotice('')
    setBusy(true)
    const result = await resendKakshyaEmailVerification({ email: email.trim().toLowerCase() })
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    // The server intentionally responds the same way for existing, unknown,
    // verified and rate-limited accounts. Do not promise actual delivery.
    setNotice('Request received. If this address still needs verification, a new link will arrive when allowed.')
  }

  return (
    <VerificationLayout
      title="Check your email"
      subtitle="New here? Open the verification link we send to your email."
    >
      <div className="rounded-control border border-line bg-subtle px-4 py-3.5">
        <p className="text-[12px] leading-5 text-muted">Verification address</p>
        <p className="mt-1 break-all text-[14px] font-semibold leading-6 text-ink">
          {validEmail ? displayEmail : 'Your registration email'}
        </p>
      </div>

      <section className="mt-5 rounded-control bg-brand-soft p-4 text-[13px] leading-5 text-ink">
        <h2 className="font-semibold">Already registered?</h2>
        <p className="mt-1">Signing up again won’t send another verification email. If you’ve verified this address, sign in or request a password reset link.</p>
        <div className="mt-3 flex gap-5 font-semibold text-brand">
          <Link className="focus-ring hover:underline" to="/auth/login" state={{ email: validEmail ? displayEmail : '' }}>Sign in</Link>
          <Link className="focus-ring hover:underline" to="/auth/forgot-password"
            state={{ email: validEmail ? displayEmail : '' }}>Reset password</Link>
        </div>
      </section>

      <p className="mt-5 text-[13px] leading-[1.7] text-muted">
        Open the message titled <span className="font-semibold text-ink">Verify your Kakshya email</span> and
        select the link inside it. <span className="font-semibold text-ink">Only the email link confirms your address.</span>
      </p>

      {location.state?.from === '/institutions' ? (
        <p className="mt-4 ui-body-sm text-muted">After verification, visit <Link to="/for-institutions" className="focus-ring font-semibold text-brand hover:underline">For Institutions</Link> to request access.</p>
      ) : null}
      <div className="mt-6 border-t border-line pt-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="text-[13px] text-muted">Still unverified?</p>
          <button
            type="button"
            onClick={() => setShowResend((open) => !open)}
            aria-expanded={showResend}
            aria-controls="verification-resend-panel"
            className="focus-ring inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-[13px] font-semibold text-brand hover:text-brand-strong"
          >
            Resend email
            <ChevronDown
              size={15}
              strokeWidth={2}
              className={`transition-transform ${showResend ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        <div id="verification-resend-panel" hidden={!showResend}>
          <p className="mt-3 text-[12px] leading-[1.65] text-muted">
            Check Spam or Junk first. It can take a few minutes for some school inboxes to receive mail.
          </p>
          <form onSubmit={resend} noValidate className="mt-4">
            <label htmlFor="verification-email" className="block text-[12px] font-semibold text-ink">
              Email address
            </label>
            <input
              id="verification-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(event) => updateEmail(event.target.value)}
              placeholder="you@example.com"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'verification-email-error' : undefined}
              className="focus-ring mt-2 block min-h-[46px] w-full rounded-control border border-line bg-white px-3.5 text-[13px] font-medium text-ink placeholder:text-muted hover:border-line-strong focus:border-brand"
            />
            {error ? (
              <p id="verification-email-error" role="alert" className="mt-2 text-[12px] font-medium text-danger-strong">
                {error}
              </p>
            ) : null}
            {notice ? (
              <p role="status" aria-live="polite" className="mt-3 rounded-control bg-success-soft px-3 py-2.5 text-[12px] leading-5 text-success-strong">
                {notice}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy || !displayEmail}
              className="focus-ring mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-control border border-line-strong bg-white px-4 py-2.5 text-[13px] font-semibold text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
              {busy ? 'Requesting…' : 'Send a new link'}
            </button>
          </form>
          <p className="mt-4 text-[12px] leading-5 text-muted">
            Used the wrong address?{' '}
            <Link to="/auth/register" className="focus-ring rounded-md font-semibold text-brand hover:underline">
              Start a new signup
            </Link>
          </p>
        </div>
      </div>
    </VerificationLayout>
  )
}

export function VerifyEmailPage() {
  // The URL fragment isn't sent to the web server or HTTP Referer header.
  // Remove it from browser history before calling Django.
  const [token] = useState(() => (
    typeof window === 'undefined'
      ? ''
      : (new URLSearchParams(window.location.hash.replace(/^#/, ''))).get('token') || ''
  ))
  const promiseRef = useRef(null)
  const [state, setState] = useState({
    status: token ? 'verifying' : 'error',
    message: token ? '' : 'This verification link is missing its token.',
  })

  useEffect(() => {
    if (!token) return undefined
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    // Reuse one request across React strict-mode effect replays.
    if (!promiseRef.current) {
      promiseRef.current = confirmKakshyaEmailVerification(token).then(async (result) => {
        if (result.ok && getAuthSession()?.authSource === 'django') {
          await hydrateAuthentication()
        }
        return result
      })
    }
    let active = true
    promiseRef.current.then((result) => {
      if (!active) return
      setState(result.ok
        ? { status: 'success', message: 'Your email is now verified.', email: result.email || '' }
        : { status: 'error', message: result.error }
      )
    })
    return () => { active = false }
  }, [token])

  const signedIn = Boolean(getAuthSession())
  const destination = signedIn ? '/settings' : '/auth/login'
  const success = state.status === 'success'
  const error = state.status === 'error'

  return (
    <VerificationLayout
      title={success ? 'Email verified' : error ? 'Link not verified' : 'Verifying your email'}
      subtitle={success
        ? (signedIn ? 'Your email is confirmed. Return to settings to continue.' : 'Your email is confirmed. You can now sign in to Kakshya.')
        : error ? 'We could not confirm this verification link.' : 'Checking your secure verification link.'}
      stage={success ? 3 : 2}
      backTo={destination}
      backLabel={signedIn ? 'Back to settings' : 'Back to sign in'}
    >
      {state.status === 'verifying' ? (
        <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-control border border-line bg-subtle px-4 py-4 text-[13px] text-muted">
          <Loader2 size={19} className="flex-none animate-spin text-brand" aria-hidden="true" />
          Checking your link…
        </div>
      ) : success ? (
        <div className="space-y-5">
          <div role="status" className="flex items-center gap-2.5 text-[13px] leading-6 text-[#167347]">
            <CheckCircle2 size={19} strokeWidth={1.9} aria-hidden="true" className="flex-none" />
            Email ownership confirmed
          </div>
          <Link
            to={destination}
            state={!signedIn && state.email ? { email: state.email } : undefined}
            className="auth-primary focus-ring flex min-h-[50px] w-full items-center justify-center gap-2 rounded-control bg-brand px-4 py-3 text-[14px] font-semibold text-white hover:bg-brand-strong"
          >
            {signedIn ? 'Return to settings' : 'Continue to sign in'}
            <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
          </Link>
          <p className="text-[12px] leading-5 text-muted">
            This verification link can only be used once.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <p role="alert" className="flex items-start gap-2.5 rounded-control border border-danger/20 bg-danger-soft px-3.5 py-3 text-[13px] leading-6 text-danger-strong">
            <AlertCircle size={18} strokeWidth={1.9} className="mt-1 flex-none" aria-hidden="true" />
            {state.message}
          </p>
          <p className="text-[13px] leading-6 text-muted">
            Links expire after 30 minutes and work only once. Request a fresh link if necessary.
          </p>
          <Link
            to="/auth/check-email"
            className="auth-primary focus-ring flex min-h-[50px] w-full items-center justify-center gap-2 rounded-control bg-brand px-4 py-3 text-[14px] font-semibold text-white hover:bg-brand-strong"
          >
            Request a new link
            <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
          </Link>
          <Link to="/auth/login" className="focus-ring block rounded-lg py-1 text-center text-[13px] font-semibold text-brand hover:underline">
            Already verified? Sign in
          </Link>
        </div>
      )}
    </VerificationLayout>
  )
}

export function ManagedPasswordChangePage() {
  const navigate = useNavigate()
  const [currentPassword, setCurrentPassword] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setError('')

    const validationError = validatePasswordPair({ password, confirm })
    if (validationError) { setError(validationError); return }
    if (!currentPassword) { setError('Enter your temporary password.'); return }
    if (currentPassword === password) {
      setError('Choose a new password instead of reusing the temporary password.')
      return
    }

    setBusy(true)
    const result = await changeKakshyaPassword({
      currentPassword,
      newPassword: password,
    })
    setBusy(false)

    if (!result.ok) {
      setError(result.error)
      return
    }

    // Django now confirms must_change_password=false; load the assigned
    // institution classes under that verified identity.
    void refreshClassroomDirectory()
    navigate('/app', { replace: true })
  }

  return (
    <AuthShell
      title="Replace your temporary password"
      subtitle="An administrator created or reset this account. Choose your own password before continuing."
      backTo={null}
    >
      <div className="mb-5 rounded-[10px] border border-brand/20 bg-brand-soft/45 px-3.5 py-3 text-[12.5px] leading-5 text-[#42516A]">
        For security, the temporary password only unlocks this password-change step. Other Kakshya actions remain blocked until you replace it.
      </div>

      <form onSubmit={submit} className="space-y-5">
        <Field
          label="Temporary password"
          icon={KeyRound}
          type="password"
          value={currentPassword}
          onChange={setCurrentPassword}
          autoComplete="current-password"
          placeholder="Enter the temporary password"
        />
        <Field
          label="New password"
          icon={KeyRound}
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          placeholder="Create your password"
          helper="Use at least 8 characters."
        />
        <Field
          label="Confirm new password"
          icon={ShieldCheck}
          type="password"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          placeholder="Confirm your password"
        />

        <ErrorMessage>{error}</ErrorMessage>
        <PrimaryButton disabled={busy || !currentPassword || !password || !confirm}>
          {busy ? 'Updating password…' : 'Set my password'}
        </PrimaryButton>
      </form>
    </AuthShell>
  )
}


export function ForgotPasswordPage() {
  const { state } = useLocation()
  const [email, setEmail] = useState(typeof state?.email === 'string' ? state.email : '')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const validationError = validateEmail(email)
    if (validationError) { setError(validationError); return }
    setError('')
    setBusy(true)

    const result = await requestKakshyaPasswordReset({ email: email.trim() })
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }

    setSent(true)
  }

  return (
    <AuthShell
      title={sent ? 'Check your email' : 'Reset password'}
      subtitle={
        sent
          ? 'If this email matches a Kakshya account, we sent a password reset link.'
          : 'Enter the email connected to your account.'
      }
      backTo="/auth/login"
      backLabel="Back to sign in"
    >
      {sent ? (
        <div className="auth-state-enter">
          <div className="rounded-[11px] border border-brand/20 bg-brand-soft/45 p-4">
            <CheckCircle2 size={20} strokeWidth={1.9} className="text-brand" aria-hidden="true" />
            <p className="mt-2.5 text-[15px] font-semibold text-ink">Reset link requested</p>
            <p className="mt-1.5 text-[13px] leading-5 text-muted">
              For security, Kakshya does not confirm whether an account exists for an email address.
            </p>
          </div>

          <Link
            to="/auth/login"
            className="auth-primary focus-ring mt-4 inline-flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-brand text-[15px] font-semibold text-white hover:bg-brand-strong"
          >
            Back to sign in
            <ArrowRight className="auth-arrow" size={17} strokeWidth={2} aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={() => {
              setSent(false)
              setEmail('')
              setError('')
            }}
            className="auth-secondary focus-ring mt-2.5 inline-flex h-[48px] w-full items-center justify-center rounded-[10px] border border-line bg-white text-[14px] font-semibold text-[#42516A] hover:bg-subtle"
          >
            Use a different email
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <Field
            label="Email address"
            icon={Mail}
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            placeholder="you@example.com"
          />

          <div className="rounded-[10px] bg-[#F8FAFD] px-3.5 py-3 text-[12.5px] leading-5 text-muted">
            If your account was created by an administrator and has no email, ask an administrator to reset your temporary password.
          </div>

          <ErrorMessage>{error}</ErrorMessage>
          <PrimaryButton disabled={busy || !email.trim()}>
            {busy ? 'Sending reset link…' : 'Send reset link'}
          </PrimaryButton>
        </form>
      )}
    </AuthShell>
  )
}

export function ResetPasswordPage() {
  const navigate = useNavigate()
  // New links use fragments (not sent to the server). Accept existing query
  // links during rollout, but remove credentials from browser history.
  const location = useLocation()
  const [{ uid, token }] = useState(() => readPasswordResetProof(location))
  useEffect(() => {
    if (typeof window === 'undefined') return
    const safeUrl = scrubPasswordResetUrl(window.location.href)
    if (safeUrl !== null) window.history.replaceState(window.history.state, '', safeUrl)
  }, [])
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setError('')

    const validationError = validatePasswordPair({ password, confirm })
    if (validationError) { setError(validationError); return }

    setBusy(true)
    const result = await confirmKakshyaPasswordReset({ uid, token, password })
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }

    navigate('/auth/login', { replace: true })
  }

  if (!uid || !token) {
    return (
      <AuthShell
        title="Reset link unavailable"
        subtitle="Start a new password reset request to continue."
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
      title="Choose a new password"
      subtitle="Use at least 8 characters."
      backTo="/auth/login"
      backLabel="Back"
    >
      <form onSubmit={submit} className="space-y-5">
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
        <PrimaryButton disabled={busy || !password || !confirm}>
          {busy ? 'Resetting password…' : 'Reset password'}
        </PrimaryButton>
      </form>
    </AuthShell>
  )
}

