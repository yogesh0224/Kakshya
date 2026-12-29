import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import EntryLayout from '../components/EntryLayout'
import { finishGoogleSignIn, finishGoogleConnection, confirmGoogleConnection } from '../lib/authenticateApi'
import { googleCallbackFlow } from '../lib/googleAuthFlow'
import { getAuthSession, getAuthRevision } from '../lib/localAuth'
import { refreshClassroomDirectory } from '../lib/classroomStartup'

export default function GoogleCallbackPage() {
  const navigate = useNavigate()
  // App waits for /me before mounting this route. Only the verified session
  // determines which endpoint gets the code. A link state cannot sign in.
  const [linking] = useState(() => getAuthSession()?.authSource === 'django')
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const submitting = useRef(false)

  useEffect(() => {
    active.current = true
    let current = true
    googleCallbackFlow.complete(linking ? finishGoogleConnection : finishGoogleSignIn).then(result => {
      if (!current) return
      if (linking) {
        if (result.ok && result.confirmationId && getAuthSession()?.userId === result.userId &&
            getAuthRevision() === result.revision) {
          setConfirmation(result)
        } else {
          setError('Google connection could not be completed. Return to Security settings and try again.')
        }
      } else if (result.ok && getAuthSession()?.userId === result.userId) {
        void refreshClassroomDirectory()
        navigate('/app', { replace: true })
      } else {
        setError(result.error || 'Google sign-in could not be completed. Try signing in again.')
      }
    })
    return () => { current = false; active.current = false }
  }, [navigate, linking])

  async function confirm(event) {
    event.preventDefault()
    if (submitting.current || !confirmation || !password) return
    submitting.current = true
    setBusy(true)
    const proof = confirmation
    const supplied = password
    googleCallbackFlow.discard()
    setPassword('')
    // Server confirmation is single-use. Even a failed password or network
    // response must restart Google authorization instead of retrying a proof.
    const result = await confirmGoogleConnection({ ...proof, password: supplied })
    if (!active.current) return
    setConfirmation(null)
    setBusy(false)
    if (result.ok) {
      navigate('/settings/security', { replace: true })
    } else {
      setError(result.error)
    }
  }

  const title = error ? (linking ? 'Google connection incomplete' : 'Google sign-in incomplete')
    : confirmation ? 'Confirm Google connection' : linking ? 'Connecting Google' : 'Signing in with Google'
  const returnPath = getAuthSession() ? (linking ? '/settings/security' : '/app') : '/auth/login'
  return (
    <EntryLayout title={title}>
      {error ? (
        <div className="space-y-4">
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>
          <Link className="focus-ring inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-4 text-sm font-semibold text-white" to={returnPath} replace>
            {returnPath === '/settings/security' ? 'Back to Security settings' : returnPath === '/app' ? 'Return to workspace' : 'Back to sign in'}
          </Link>
        </div>
      ) : confirmation ? (
        <form className="space-y-4" onSubmit={confirm}>
          <p className="text-sm text-muted">Connect <strong className="break-all text-ink">{confirmation.email}</strong> to this Kakshya account. Enter your current password to continue.</p>
          <label className="block">
            <span className="ui-field-label">Current Kakshya password</span>
            <input autoFocus type="password" autoComplete="current-password" required maxLength={512}
              value={password} disabled={busy} onChange={event => setPassword(event.target.value)}
              className="ui-control ui-control-md focus-ring w-full" />
          </label>
          <button type="submit" disabled={busy || !password}
            className="focus-ring inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60">
            {busy ? 'Confirming…' : 'Confirm connection'}
          </button>
          <Link to="/settings/security" replace onClick={() => googleCallbackFlow.discard()} className="focus-ring block rounded-lg py-2 text-center text-sm font-semibold text-brand">Cancel</Link>
        </form>
      ) : (
        <div role="status" className="flex items-center justify-center gap-3 py-5 text-sm text-muted">
          <Loader2 className="animate-spin motion-reduce:animate-none" size={20} aria-hidden="true" />
          Verifying your account…
        </div>
      )}
    </EntryLayout>
  )
}
