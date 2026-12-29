import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import EntryLayout from '../components/EntryLayout'
import { finishGoogleSignIn } from '../lib/authenticateApi'
import { googleCallbackFlow } from '../lib/googleAuthFlow'
import { getAuthSession } from '../lib/localAuth'
import { refreshClassroomDirectory } from '../lib/classroomStartup'

export default function GoogleCallbackPage() {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    googleCallbackFlow.complete(finishGoogleSignIn).then(result => {
      if (!active) return
      if (result.ok && getAuthSession()?.userId === result.userId) {
        void refreshClassroomDirectory()
        navigate('/app', { replace: true })
      } else {
        setError(result.error || 'Google sign-in could not be completed. Try signing in again.')
      }
    })
    return () => { active = false }
  }, [navigate])
  return (
    <EntryLayout title={error ? 'Google sign-in incomplete' : 'Signing in with Google'}>
      {error ? (
        <div className="space-y-4">
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>
          <Link className="focus-ring inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand px-4 text-sm font-semibold text-white" to={getAuthSession() ? '/app' : '/auth/login'} replace>
            {getAuthSession() ? 'Return to workspace' : 'Back to sign in'}
          </Link>
        </div>
      ) : (
        <div role="status" className="flex items-center justify-center gap-3 py-5 text-sm text-muted">
          <Loader2 className="animate-spin motion-reduce:animate-none" size={20} aria-hidden="true" />
          Verifying your account…
        </div>
      )}
    </EntryLayout>
  )
}
