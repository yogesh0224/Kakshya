import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Hash,
  Info,
  ShieldCheck,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AuthShell from '../components/AuthShell'
import WorkspaceShell from '../components/WorkspaceShell'
import {
  findClassByJoinCode,
  getClassRole,
  normalizeJoinCode,
  requestClassJoin as requestLocalClassJoin,
} from '../lib/localMemberships'
import { getAuthSession } from '../lib/localAuth'
import {
  hydrateClassrooms,
  fetchMyClassJoinStatus,
  lookupClassByCode,
  requestServerClassJoin,
} from '../lib/classroomsApi'

function ClassSummary({ classItem }) {
  return (
    <div className="rounded-row border border-line bg-[#F8FAFD] p-4">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
          <ShieldCheck size={18} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold text-ink">{classItem.title}</p>
          <p className="mt-1 ui-meta text-muted">
            {classItem.subject || classItem.context || 'Class'} · Code {normalizeJoinCode(classItem.joinCode || classItem.classCode)}
          </p>
        </div>
      </div>
    </div>
  )
}

function JoinShell({ session, title, subtitle, children, backTo = '/classes', backLabel = 'Classes' }) {
  if (!session?.userId) {
    return (
      <AuthShell
        title={title}
        subtitle={subtitle}
        backTo={backTo === '/classes' ? '/auth' : backTo}
        backLabel={backLabel === 'Classes' ? 'Back' : backLabel}
      >
        {children}
      </AuthShell>
    )
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <Link
          to={backTo}
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
        >
          <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          <span>{backLabel}</span>
        </Link>

        <div className="mt-4">
          <p className="ui-label text-muted">Learning</p>
          <h1 className="mt-1 ui-page-title text-ink">{title}</h1>
          <p className="mt-1 max-w-[620px] ui-body text-muted">{subtitle}</p>
        </div>

        <section className="app-panel-interactive mt-5 rounded-panel border border-line bg-surface p-5 shadow-panel sm:p-6">
          {children}
        </section>
      </main>
    </WorkspaceShell>
  )
}

function StateMessage({ tone = 'brand', title, detail }) {
  const palette =
    tone === 'success'
      ? 'border-success/25 bg-success-soft/60 text-success'
      : tone === 'danger'
        ? 'border-danger/20 bg-danger-soft text-danger'
        : 'border-brand/20 bg-brand-soft/55 text-brand'

  return (
    <div className={'rounded-row border p-4 ' + palette}>
      <ShieldCheck size={20} strokeWidth={1.9} aria-hidden="true" />
      <p className="mt-2 ui-label text-ink">{title}</p>
      <p className="mt-1 ui-body-sm text-[#42516A]">{detail}</p>
    </div>
  )
}

function JoinClassPage() {
  const { code: routeCode = '' } = useParams()
  const navigate = useNavigate()
  const authSession = getAuthSession()

  const initialCode = normalizeJoinCode(routeCode)
  const initialLocalClass = useMemo(
    () => findClassByJoinCode(initialCode),
    [initialCode],
  )

  const [code, setCode] = useState(initialCode)
  const [step, setStep] = useState(() => (initialLocalClass ? 'confirm' : 'code'))
  const [classItem, setClassItem] = useState(initialLocalClass)
  const [error, setError] = useState('')
  const [requestState, setRequestState] = useState('')
  const [approvalError, setApprovalError] = useState('')
  const [busy, setBusy] = useState(() => Boolean(routeCode && !initialLocalClass))

  const cameFromInviteLink = Boolean(routeCode)
  const cachedRole = authSession?.userId && classItem
    ? getClassRole(authSession.userId, classItem.id)
    : null
  const existingRole = cachedRole || classItem?.membershipRole || null

  useEffect(() => {
    if (!classItem?.serverBacked || !authSession?.userId) return undefined
    let active = true
    // Recover the actual request status when an invite is re-opened in a new
    // tab or after login. Never claim a request was sent based on browser data.
    fetchMyClassJoinStatus(classItem.id).then((result) => {
      if (!active || !result.ok) return
      if (result.status === 'pending') setRequestState('existing')
      else if (result.status === 'declined') setRequestState('declined')
      else if (result.status === 'paused') setRequestState('paused')
      else if (result.status === 'approved') {
        void hydrateClassrooms().then((sync) => {
          if (!active) return
          if (!sync.ok) {
            setApprovalError(sync.error || 'Could not refresh your approved class.')
            return
          }
          const role = getClassRole(authSession.userId, classItem.id)
          if (role === 'student') navigate('/student/classes/' + classItem.id, { replace: true })
          else if (['owner', 'teacher'].includes(role)) navigate('/classes/' + classItem.id, { replace: true })
        })
      }
    })
    return () => { active = false }
  }, [classItem?.id, classItem?.serverBacked, authSession?.userId, navigate])

  useEffect(() => {
    if (!['sent', 'existing'].includes(requestState) || !classItem?.serverBacked ||
        !authSession?.userId) return undefined

    let active = true
    let checking = false
    async function checkApproval() {
      if (document.hidden || checking) return
      checking = true
      try {
        const result = await fetchMyClassJoinStatus(classItem.id)
        if (!active) return
        if (!result.ok) {
          setApprovalError(result.error || 'Could not check your request status.')
          return
        }
        setApprovalError('')
        if (result.status === 'declined') {
          setRequestState('declined')
        } else if (result.status === 'paused') {
          setRequestState('paused')
        } else if (result.status === 'approved') {
          // Refresh once upon confirmed approval, not every poll cycle.
          const sync = await hydrateClassrooms()
          if (!active) return
          if (!sync.ok) {
            setApprovalError(sync.error || 'Approval confirmed, but class access could not refresh.')
            return
          }
          const role = getClassRole(authSession.userId, classItem.id)
          if (role === 'student') navigate('/student/classes/' + classItem.id, { replace: true })
          else if (['owner', 'teacher'].includes(role)) navigate('/classes/' + classItem.id, { replace: true })
        }
      } finally { checking = false }
    }

    void checkApproval()
    const timer = window.setInterval(checkApproval, 12000)
    document.addEventListener('visibilitychange', checkApproval)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', checkApproval)
    }
  }, [requestState, classItem?.id, classItem?.serverBacked, authSession?.userId, navigate])

  useEffect(() => {
    if (!routeCode || initialLocalClass) return undefined

    let active = true
    setBusy(true)
    setError('')

    lookupClassByCode(initialCode)
      .then((result) => {
        if (!active) return
        if (!result.ok || !result.classItem) {
          setClassItem(null)
          setStep('code')
          setError(
            result.error ||
            'That invite is no longer active. Check the class code or ask your teacher for a new invite.',
          )
          return
        }

        setClassItem(result.classItem)
        setStep('confirm')
      })
      .finally(() => {
        if (active) setBusy(false)
      })

    return () => {
      active = false
    }
  }, [routeCode, initialCode, initialLocalClass])

  async function resolveCode(nextCode) {
    const localClass = findClassByJoinCode(nextCode)
    if (localClass) return { ok: true, classItem: localClass }

    return lookupClassByCode(nextCode)
  }

  async function continueWithCode(event) {
    event.preventDefault()
    if (!code.trim() || busy) return

    setBusy(true)
    setError('')
    const result = await resolveCode(code)
    setBusy(false)

    if (!result.ok || !result.classItem) {
      setClassItem(null)
      setError(
        result.error ||
        'We could not find an active class with that code. Check the code and try again.',
      )
      return
    }

    setClassItem(result.classItem)
    setStep('confirm')
  }

  async function join(event, retryDeclined = false) {
    event.preventDefault()
    if (!authSession?.userId || !classItem || busy) return

    setBusy(true)
    setError('')

    if (classItem.serverBacked) {
      const result = await requestServerClassJoin({
        classId: classItem.id,
        method: cameFromInviteLink ? 'Invite link' : 'Class code',
        retryDeclined,
      })
      setBusy(false)

      if (!result.ok) {
        if (['declined', 'paused'].includes(result.requestStatus)) setRequestState(result.requestStatus)
        setError(result.error)
        return
      }

      if (result.alreadyEnrolled) {
        navigate(
          result.membershipRole === 'teacher'
            ? '/classes/' + classItem.id
            : '/student/classes/' + classItem.id,
          { replace: true },
        )
        return
      }

      setRequestState(result.alreadyRequested ? 'existing' : 'sent')
      return
    }

    const result = requestLocalClassJoin({
      code,
      userName: authSession.name,
      userId: authSession.userId,
      method: cameFromInviteLink ? 'Invite link' : 'Class code',
    })
    setBusy(false)

    if (!result.ok) {
      setError(result.error)
      return
    }

    if (result.alreadyEnrolled) {
      navigate('/student/classes/' + result.classItem.id, { replace: true })
      return
    }

    setRequestState(result.alreadyRequested ? 'existing' : 'sent')
  }

  if (requestState && classItem) {
    const declined = requestState === 'declined'
    const paused = requestState === 'paused'
    return (
      <JoinShell
        session={authSession}
        title={paused ? 'Class membership paused' : declined ? 'Request declined' : requestState === 'existing' ? 'Request already sent' : 'Request sent'}
        subtitle={paused
          ? 'Your class membership is paused. Contact your teacher for help.'
          : declined
            ? 'Your teacher declined this join request. You can request again if appropriate.'
            : 'Kakshya checks the request while this tab is open and will open the class after approval.'}
      >
        <ClassSummary classItem={classItem} />
        <div className="mt-4">
          <StateMessage
            tone={declined || paused ? 'danger' : 'brand'}
            title={paused ? 'Access temporarily paused' : declined ? 'Not approved' : 'Waiting for teacher approval'}
            detail={paused
              ? 'Your teacher needs to restore access before you can join.'
              : declined
                ? 'Your access has not been granted. Contact the teacher if you need help.'
                : 'Request recorded by Kakshya. Keep studying elsewhere while the teacher reviews it.'}
          />
        </div>
        {error || approvalError ? (
          <p role="alert" className="mt-3 ui-body-sm text-danger">{error || approvalError}</p>
        ) : null}
        {declined ? (
          <button type="button" disabled={busy} onClick={(event) => { void join(event, true) }}
            className="ui-control ui-control-md ui-button focus-ring mt-4 w-full border-brand bg-brand text-white hover:bg-brand-strong disabled:opacity-60">
            {busy ? 'Requesting again…' : 'Request again'}
          </button>
        ) : null}
        <Link to="/app"
          className="ui-control ui-control-md ui-button focus-ring mt-3 w-full border-line bg-white text-brand hover:bg-brand-soft">
          Return to workspace
        </Link>
      </JoinShell>
    )
  }

  if (step === 'confirm' && classItem) {
    if (!authSession?.userId) {
      const returnPath = '/join/' + normalizeJoinCode(classItem.joinCode || classItem.classCode)

      return (
        <JoinShell
          session={authSession}
          title="Sign in to join"
          subtitle="Use your Kakshya account so this class can be added to your learning workspace."
          backTo="/join"
          backLabel="Back"
        >
          <ClassSummary classItem={classItem} />

          <Link
            to="/auth/login"
            state={{ from: returnPath }}
            className="auth-primary focus-ring mt-5 inline-flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[10px] bg-brand px-4 text-[15px] font-semibold text-white hover:bg-brand-strong"
          >
            Sign in
            <ArrowRight className="auth-arrow" size={17} strokeWidth={2} aria-hidden="true" />
          </Link>

          <Link
            to="/auth/register"
            state={{ from: returnPath }}
            className="auth-secondary focus-ring mt-2.5 inline-flex h-[48px] w-full items-center justify-center rounded-[10px] border border-brand/30 bg-white text-[14px] font-semibold text-brand hover:bg-brand-soft"
          >
            Create account
          </Link>
        </JoinShell>
      )
    }

    if (existingRole === 'student') {
      return (
        <JoinShell
          session={authSession}
          title="You’re already in this class"
          subtitle="This class is already part of your learning workspace."
        >
          <ClassSummary classItem={classItem} />
          <Link
            to={'/student/classes/' + classItem.id}
            className="ui-control ui-control-md ui-button focus-ring mt-4 w-full border-brand bg-brand text-white hover:bg-brand-strong"
          >
            Open class
          </Link>
        </JoinShell>
      )
    }

    if (['owner', 'teacher'].includes(existingRole)) {
      return (
        <JoinShell
          session={authSession}
          title="You already teach this class"
          subtitle="Open the teaching workspace instead of joining it as a learner."
        >
          <ClassSummary classItem={classItem} />
          <Link
            to={'/classes/' + classItem.id}
            className="ui-control ui-control-md ui-button focus-ring mt-4 w-full border-brand bg-brand text-white hover:bg-brand-strong"
          >
            Open teaching workspace
          </Link>
        </JoinShell>
      )
    }

    return (
      <JoinShell
        session={authSession}
        title="Request class access"
        subtitle="A class teacher will approve your request before the class appears under Learning."
      >
        <ClassSummary classItem={classItem} />

        <div className="mt-4 rounded-row border border-line bg-white px-4 py-3.5">
          <p className="ui-meta font-semibold uppercase tracking-[0.05em] text-muted">Joining as</p>
          <p className="mt-1 ui-label text-ink">{authSession.name}</p>
          {authSession.username ? <p className="mt-0.5 ui-meta text-muted">@{authSession.username}</p> : null}
        </div>

        {error ? (
          <p role="alert" className="mt-4 rounded-control border border-danger/20 bg-danger-soft px-3.5 py-3 ui-label text-danger">
            {error}
          </p>
        ) : null}

        <form onSubmit={join} className="mt-4">
          <button
            type="submit"
            disabled={busy}
            className="ui-control ui-control-lg ui-button focus-ring w-full border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Sending…' : 'Request access'}
            <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </form>
      </JoinShell>
    )
  }

  return (
    <JoinShell
      session={authSession}
      title="Join a class"
      subtitle={authSession?.userId
        ? 'Enter the class code your teacher shared with you.'
        : 'Enter a class code or open an invitation link to find your class.'}
    >
      <form onSubmit={continueWithCode}>
        <label className="block">
          <span className="ui-field-label">Class code</span>
          <span className="relative block">
            <Hash
              size={18}
              strokeWidth={1.8}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#667085]"
              aria-hidden="true"
            />
            <input
              value={code}
              onChange={(event) => {
                setCode(normalizeJoinCode(event.target.value))
                setClassItem(null)
                setStep('code')
                setError('')
              }}
              autoCapitalize="characters"
              autoComplete="off"
              inputMode="text"
              placeholder="e.g. 7K4B9D"
              className={
                (authSession?.userId
                  ? 'ui-control ui-control-lg ui-control-leading focus-ring'
                  : 'auth-field h-[52px] rounded-[10px] border border-[#D8E1ED] bg-white pl-12 pr-4 outline-none') +
                ' w-full font-mono text-[15px] font-semibold tracking-[0.08em] text-ink placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[#98A2B3]'
              }
              required
            />
          </span>
        </label>

        {error ? (
          <div role="alert" className="mt-4 rounded-row border border-danger/20 bg-danger-soft p-3.5">
            <p className="ui-label text-danger">{error}</p>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={!code.trim() || busy}
          className={
            (authSession?.userId
              ? 'ui-control ui-control-lg ui-button'
              : 'auth-primary inline-flex h-[50px] items-center justify-center gap-2.5 rounded-[10px] px-4 text-[15px] font-semibold') +
            ' focus-ring mt-4 w-full border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:border-[#E4E7EC] disabled:bg-[#E4E7EC] disabled:text-muted'
          }
        >
          {busy ? 'Checking…' : 'Continue'}
          <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </form>

      <div className="mt-4 flex items-start gap-2.5 rounded-row bg-brand-soft/45 px-3.5 py-3">
        <Info size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
        <p className="ui-meta text-[#42516A]">
          If you already belong to the class, Kakshya will take you straight there.
        </p>
      </div>

      {!authSession?.userId ? (
        <p className="mt-5 text-center ui-body-sm text-muted">
          Already have a Kakshya account?{' '}
          <Link to="/auth/login" className="focus-ring rounded-[5px] font-semibold text-brand hover:underline">
            Sign in
          </Link>
        </p>
      ) : null}
    </JoinShell>
  )
}

export default JoinClassPage
