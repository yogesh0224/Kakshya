import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowLeft } from 'lucide-react'
import '../styles/JoinClass.css'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AuthShell from '../components/AuthShell'
import WorkspaceShell from '../components/WorkspaceShell'
import {
  findClassByJoinCode,
  getClassRole,
  normalizeJoinCode,
  requestClassJoin as requestLocalClassJoin,
} from '../lib/localMemberships'
import { getAuthRevision, getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import {
  hydrateClassrooms,
  fetchMyClassJoinStatus,
  lookupClassByCode,
  requestServerClassJoin,
} from '../lib/classroomsApi'

function JoinShell({ session, title, children }) {
  const heading = useRef(null)
  const previous = useRef(title)
  useEffect(() => {
    if (previous.current !== title) heading.current?.focus()
    previous.current = title
  }, [title])

  const label = <span ref={heading} tabIndex={-1} className="join-heading">{title}</span>
  const body = <div key={title} className="join-body">{children}</div>
  if (!session?.userId) {
    return (
      <AuthShell title={label} width="join-panel">
        {body}
      </AuthShell>
    )
  }

  return (
    <WorkspaceShell>
      <div className="join-workspace ui-page">
        <Link to="/classes" className="join-back">
          <ArrowLeft size={16} aria-hidden="true" /> Classes
        </Link>
        <section className="join-panel">
          <h1 className="ui-page-title">{label}</h1>
          {body}
        </section>
      </div>
    </WorkspaceShell>
  )
}

function ClassSummary({ classItem, code, account }) {
  const subject = classItem.subject || classItem.context
  return (
    <div className="join-summary">
      <h2>{classItem.title}</h2>
      {subject && subject !== classItem.title && <p>{subject}</p>}
      <dl>
        <div><dt>Class code</dt><dd className="join-code">{code}</dd></div>
        {account && <div>
          <dt>Joining as</dt>
          <dd>{account.name || account.email}{account.username && <span> @{account.username}</span>}</dd>
        </div>}
      </dl>
    </div>
  )
}

function JoinFlow({ routeCode, authSession }) {
  const navigate = useNavigate()
  const inputRef = useRef(null)
  const editRequested = useRef(false)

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

  const cameFromInviteLink = Boolean(routeCode && code === initialCode)

  useEffect(() => {
    if (step === 'code' && editRequested.current) {
      editRequested.current = false
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [step])

  function changeCode() {
    if (routeCode) {
      navigate('/join', { replace: true })
      return
    }
    editRequested.current = true
    setClassItem(null)
    setStep('code')
    setError('')
    setApprovalError('')
  }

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
      inputRef.current?.focus()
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

  const summaryCode = normalizeJoinCode(classItem?.joinCode || classItem?.classCode || code)
  const alert = (error || approvalError) && <p className="join-error" role="alert">{error || approvalError}</p>

  if (requestState && classItem) {
    const declined = requestState === 'declined'
    const paused = requestState === 'paused'
    return (
      <JoinShell session={authSession}
        title={paused ? 'Class membership paused' : declined ? 'Request declined'
          : requestState === 'existing' ? 'Request pending' : 'Request sent'}>
        <ClassSummary classItem={classItem} code={summaryCode} />
        {!declined && (
          <p role="status" className="join-status">
            {paused ? 'Your teacher can restore access to this class.' : 'Waiting for teacher approval.'}
          </p>
        )}
        {alert}
        {declined ? (
          <button type="button" disabled={busy} onClick={event => join(event, true)} className="join-primary">
            {busy ? 'Requesting…' : 'Request again'}
          </button>
        ) : null}
        <Link to="/app" className={declined ? 'join-secondary' : 'join-primary'}>Return to workspace</Link>
      </JoinShell>
    )
  }

  if (step === 'confirm' && classItem) {
    const summary = <ClassSummary classItem={classItem} code={summaryCode} />
    if (!authSession?.userId) {
      const returnPath = '/join/' + summaryCode
      return (
        <JoinShell title="Sign in to join">
          {summary}
          <Link to="/auth/login" state={{ from: returnPath }} className="join-primary">Sign in</Link>
          <Link to="/auth/register" state={{ from: returnPath }} className="join-secondary">Create account</Link>
          <button type="button" className="join-secondary" onClick={changeCode}>Use another code</button>
        </JoinShell>
      )
    }

    const teaching = ['owner', 'teacher'].includes(existingRole)
    if (existingRole === 'student' || teaching) {
      return (
        <JoinShell session={authSession} title={teaching ? 'You teach this class' : 'You’re already in this class'}>
          {summary}
          {alert}
          <Link to={(teaching ? '/classes/' : '/student/classes/') + classItem.id} className="join-primary">
            {teaching ? 'Open teaching workspace' : 'Open class'}
          </Link>
        </JoinShell>
      )
    }

    return (
      <JoinShell session={authSession} title="Request class access">
        <ClassSummary classItem={classItem} code={summaryCode} account={authSession} />
        {alert}
        <form onSubmit={join}>
          <button type="submit" disabled={busy} className="join-primary">
            {busy ? 'Sending…' : 'Request access'}
          </button>
          <button type="button" disabled={busy} className="join-secondary" onClick={changeCode}>
            Use another code
          </button>
        </form>
      </JoinShell>
    )
  }

  return (
    <JoinShell session={authSession} title="Join a class">
      <form onSubmit={continueWithCode} aria-busy={busy}>
        <label htmlFor="join-code">Class code</label>
        <input id="join-code" ref={inputRef} value={code} readOnly={busy}
          autoCapitalize="characters" autoComplete="off" spellCheck={false}
          placeholder="7K4B9D" required
          aria-invalid={Boolean(error)} aria-describedby={error ? 'join-code-error' : undefined}
          onPaste={event => {
            const text = event.clipboardData.getData('text').trim()
            if (busy || !/^https?:\/\//i.test(text)) return
            event.preventDefault()
            let link
            try { link = new URL(text) } catch { link = null }
            const match = link?.pathname.match(/^\/join\/([a-z0-9]{1,12})\/?$/i)
            if (!match || link.origin !== window.location.origin) {
              setError('Use a class code or a Kakshya invitation link.')
              return
            }
            setCode(normalizeJoinCode(match[1]))
            setError('')
          }}
          onChange={event => {
            setCode(normalizeJoinCode(event.target.value))
            setError('')
          }}
        />
        {error && <p id="join-code-error" className="join-error" role="alert">{error}</p>}
        <button type="submit" disabled={!code || busy} className="join-primary">
          {busy ? 'Checking…' : 'Continue'}
        </button>
      </form>
      {!authSession?.userId && (
        <Link to="/auth/login" state={{ from: '/join' }} className="join-secondary">Sign in</Link>
      )}
    </JoinShell>
  )
}

export default function JoinClassPage() {
  const { code = '' } = useParams()
  useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  const session = getAuthSession()
  return <JoinFlow key={JSON.stringify([code, session?.userId])} routeCode={code} authSession={session} />
}
