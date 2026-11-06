import { useEffect, useRef, useState } from 'react'
import { validateEmail, validateLogin, validateRegistration, validatePasswordPair } from '../lib/authFormValidation'
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ExternalLink,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Mail,
  QrCode,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { refreshClassroomDirectory } from '../lib/classroomStartup'
import { getAuthSession } from '../lib/localAuth'
import AuthShell from '../components/AuthShell'
import VerificationLayout from '../components/VerificationLayout'
import { inboxForEmail } from '../lib/emailInbox'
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
            'auth-field h-[52px] w-full rounded-[10px] border border-[#D8E1ED] bg-white pr-12 text-[15px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-[#98A2B3] ' +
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
          state: { email: validateEmail(identifier) ? '' : identifier.trim().toLowerCase() },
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
      subtitle="Sign in to your Kakshya account."
      backTo="/"
      backLabel="Back to home"
    >
      <form onSubmit={submit} className="space-y-5">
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
      state: { email: email.trim().toLowerCase() },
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
        <Link to="/auth/login" className="focus-ring rounded-[5px] font-semibold text-brand hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}

export function CheckEmailPage() {
  const location = useLocation()
  const initialEmail = typeof location.state?.email === 'string' ? location.state.email.trim().toLowerCase() : ''
  const [email, setEmail] = useState(initialEmail)
  const [resendOpen, setResendOpen] = useState(() => Boolean(validateEmail(initialEmail)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const emailValid = !validateEmail(email)
  const inbox = emailValid ? inboxForEmail(email) : null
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
    // Django deliberately gives the same answer to unknown, verified and
    // rate-limited accounts. Do not imply that a message was definitely sent.
    setNotice('Request received. If this address needs verification, a link will arrive when sending is allowed.')
  }

  return (
    <VerificationLayout
      icon={Mail}
      eyebrow="ONE MORE STEP"
      title="Check your inbox"
      subtitle="Open the verification email to activate your Kakshya account."
    >
      <div className="rounded-2xl border border-[#D6E5FF] bg-[#F4F8FF] px-4 py-4 sm:px-5">
        <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#647899]">
          {emailValid ? 'Verification email for' : 'Verification email'}
        </p>
        {emailValid ? (
          <p className="mt-1.5 break-all text-[15px] font-extrabold leading-[1.5] tracking-[-0.02em] text-[#153363] sm:text-[17px]">
            {displayEmail}
          </p>
        ) : (
          <p className="mt-1.5 text-[13px] leading-6 text-[#536989]">
            Use the email address you registered with. You can enter it below if you need another link.
          </p>
        )}
        <p className="mt-2 text-[12px] leading-5 text-[#607496]">
          If this address needs verification, the link comes from{' '}
          <span className="font-semibold text-[#294D81]">no-reply@kakshyaa.com</span>.
        </p>
      </div>

      <ol className="mt-6 grid gap-3 sm:grid-cols-3 sm:gap-2.5" aria-label="Steps to verify your email">
        {[
          { number: '1', title: 'Open your inbox', hint: 'Find the Kakshya email' },
          { number: '2', title: 'Confirm your email', hint: 'Select the secure link' },
          { number: '3', title: 'Sign in', hint: 'Return to Kakshya' },
        ].map((step) => (
          <li key={step.number} className="flex items-start gap-3 rounded-xl bg-[#F8FAFD] px-3 py-3 sm:flex-col sm:gap-2.5 sm:px-3.5">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[#E8F0FF] text-[12px] font-extrabold text-brand"
            >
              {step.number}
            </span>
            <div>
              <p className="text-[12.5px] font-extrabold text-[#1F3150]">{step.title}</p>
              <p className="mt-0.5 text-[11.5px] leading-5 text-[#687891]">{step.hint}</p>
            </div>
          </li>
        ))}
      </ol>

      {inbox ? (
        <a
          href={inbox.url}
          target="_blank"
          rel="noopener noreferrer"
          className="auth-primary focus-ring mt-6 flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-brand px-5 py-3 text-center text-[14px] font-bold text-white hover:bg-brand-strong sm:text-[15px]"
        >
          {inbox.label}
          <ExternalLink size={17} strokeWidth={1.9} aria-hidden="true" />
        </a>
      ) : (
        <div className="mt-5 rounded-xl bg-[#EFF6FF] px-4 py-3 text-[12.5px] leading-5 text-[#35567F]">
          Open your email inbox in another tab, then return to Kakshya after confirming the link.
        </div>
      )}

      <Link
        to="/auth/login"
        state={emailValid ? { email: displayEmail } : undefined}
        className={'focus-ring flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-center text-[14px] font-bold transition-colors ' + (inbox
          ? 'mt-2.5 border border-[#D4E1F4] bg-white text-brand hover:bg-[#F4F8FF]'
          : 'auth-primary mt-3 bg-brand text-white hover:bg-brand-strong')}
      >
        I've verified my email — Sign in
        <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
      </Link>

      <div className="mt-6 border-t border-[#E9EFF8] pt-4">
        <button
          type="button"
          aria-expanded={resendOpen}
          aria-controls="verification-resend-panel"
          onClick={() => setResendOpen((value) => !value)}
          className="focus-ring flex w-full items-center justify-between gap-3 rounded-lg py-2 text-left text-[13px] font-bold text-[#294D81] hover:text-brand"
        >
          <span>Didn't receive the email?</span>
          <ChevronDown
            size={18}
            strokeWidth={2}
            className={'flex-none transition-transform ' + (resendOpen ? 'rotate-180' : '')}
            aria-hidden="true"
          />
        </button>
        <div id="verification-resend-panel" hidden={!resendOpen}>
          <p className="mt-1 text-[12.5px] leading-[1.7] text-[#65738B]">
            Check Spam or Junk first. School inboxes may take a few minutes. You can request another link below.
          </p>
          <form onSubmit={resend} className="mt-4" noValidate>
            <label htmlFor="verification-email" className="block text-[12.5px] font-bold text-[#283B58]">
              Email address
            </label>
            <div className="relative mt-2">
              <Mail
                size={18}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7A8AA3]"
                aria-hidden="true"
              />
              <input
                id="verification-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={email}
                onChange={(event) => updateEmail(event.target.value)}
                placeholder="you@example.com"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'verification-email-error' : 'verification-email-help'}
                className="focus-ring block h-[48px] w-full rounded-xl border border-[#D4DEED] bg-white pl-11 pr-4 text-[14px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-[#9BA7BA] hover:border-[#AFC2DF] focus:border-brand"
              />
            </div>
            <p id="verification-email-help" className="mt-2 text-[12px] leading-5 text-[#718099]">
              Resending doesn't change your account email. Links expire after 30 minutes.
            </p>
            {error ? (
              <p id="verification-email-error" role="alert" className="mt-3 text-[12.5px] font-medium text-danger-strong">
                {error}
              </p>
            ) : null}
            {notice ? (
              <p role="status" aria-live="polite" className="mt-3 rounded-lg border border-success/20 bg-success-soft px-3 py-2.5 text-[12.5px] leading-5 text-[#167347]">
                {notice}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy || !email.trim()}
              className="focus-ring mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#BDCEEA] bg-white px-4 py-2.5 text-[13px] font-extrabold text-brand transition-colors hover:bg-[#F3F7FF] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}
              {busy ? 'Requesting link…' : 'Resend verification link'}
            </button>
          </form>
        </div>
      </div>

      <nav
        aria-label="Other sign-in options"
        className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-[#E9EFF8] pt-5 text-[12.5px] font-semibold"
      >
        <Link to="/auth/login" state={emailValid ? { email: displayEmail } : undefined} className="focus-ring rounded-md px-1 py-1 text-brand hover:underline">
          Back to sign in
        </Link>
        <span className="hidden h-4 w-px bg-[#D8E2F0] sm:block" aria-hidden="true" />
        <Link to="/auth/register" className="focus-ring rounded-md px-1 py-1 text-[#536783] hover:text-brand hover:underline">
          Used the wrong email? Start again
        </Link>
      </nav>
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

  return (
    <VerificationLayout
      icon={state.status === 'success' ? CheckCircle2 : state.status === 'error' ? AlertCircle : Mail}
      tone={state.status === 'success' ? 'success' : state.status === 'error' ? 'danger' : 'brand'}
      eyebrow={state.status === 'success' ? 'VERIFICATION COMPLETE' : 'ACCOUNT SECURITY'}
      title={state.status === 'success' ? 'Email verified' : state.status === 'error' ? 'Link not verified' : 'Verifying your email'}
      subtitle={state.status === 'success'
        ? 'Your email address is confirmed. Your Kakshya account is one step closer to being ready.'
        : state.status === 'error'
          ? 'We could not confirm this verification link.'
          : 'Please keep this page open while we securely check your link.'}
      backTo={destination}
      backLabel={signedIn ? 'Back to settings' : 'Back to sign in'}
    >
      {state.status === 'verifying' ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-3.5 rounded-[16px] border border-[#D6E5FF] bg-[#F3F7FF] px-5 py-5"
        >
          <Loader2 size={22} className="mt-1 flex-none animate-spin text-brand" aria-hidden="true" />
          <div>
            <h2 className="text-[14px] font-bold text-[#142C57]">Checking your verification link</h2>
            <p className="mt-1 text-[13px] leading-6 text-[#526785]">
              We're confirming that the link is valid and has not already been used.
            </p>
          </div>
        </div>
      ) : state.status === 'success' ? (
        <div className="space-y-5">
          <div role="status" className="flex items-start gap-3.5 rounded-[16px] border border-[#BCE9CF] bg-[#F0FDF5] px-5 py-5">
            <CheckCircle2 size={22} className="mt-0.5 flex-none text-[#039855]" aria-hidden="true" />
            <div>
              <h2 className="text-[14px] font-bold text-[#135D3B]">Email ownership confirmed</h2>
              <p className="mt-1 text-[13px] leading-6 text-[#336951]">
                {state.message} {signedIn ? 'Return to your account settings to continue.' : 'Sign in to continue to Kakshya.'}
              </p>
            </div>
          </div>
          <Link
            to={destination}
            state={!signedIn && state.email ? { email: state.email } : undefined}
            className="auth-primary focus-ring inline-flex h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-brand px-5 text-[14px] font-bold text-white hover:bg-brand-strong"
          >
            {signedIn ? 'Back to settings' : 'Sign in to Kakshya'}
            <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
          </Link>
          <p className="text-center text-[12px] leading-5 text-[#71809A]">
            For your security, this verification link can only be used once.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <div role="alert" className="flex items-start gap-3.5 rounded-[16px] border border-[#FBD4D0] bg-danger-soft px-5 py-5">
            <AlertCircle size={22} className="mt-0.5 flex-none text-danger-strong" aria-hidden="true" />
            <div>
              <h2 className="text-[14px] font-bold text-[#922B22]">This link could not be confirmed</h2>
              <p className="mt-1 text-[13px] leading-6 text-[#9D4037]">{state.message}</p>
            </div>
          </div>
          <p className="text-center text-[13px] leading-6 text-[#65738B]">
            Verification links expire and can only be used once. Request a new one
            if your link has expired or is no longer valid.
          </p>
          <Link
            to="/auth/check-email"
            className="auth-primary focus-ring inline-flex h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-brand px-5 text-[14px] font-bold text-white hover:bg-brand-strong"
          >
            Request a new verification link
            <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
          </Link>
          <Link to="/auth/login" className="focus-ring block rounded-lg py-2 text-center text-[13px] font-semibold text-brand hover:underline">
            Already verified? Sign in instead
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
  const [email, setEmail] = useState('')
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
  const [searchParams] = useSearchParams()
  const uid = searchParams.get('uid') || ''
  const token = searchParams.get('token') || ''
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

