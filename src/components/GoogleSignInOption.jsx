import { useEffect, useRef, useState } from 'react'
import { getGoogleSignInStatus, startGoogleSignIn } from '../lib/authenticateApi'

export function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M43.61 24.46c0-1.42-.13-2.78-.36-4.1H24v7.78h11.01a9.41 9.41 0 0 1-4.09 6.09v5.06h6.63c3.88-3.57 6.06-8.83 6.06-14.83Z" />
      <path fill="#34A853" d="M24 44c5.51 0 10.13-1.83 13.51-4.71l-6.63-5.06c-1.83 1.23-4.17 1.96-6.88 1.96-5.33 0-9.85-3.6-11.47-8.44H5.72v5.21A20 20 0 0 0 24 44Z" />
      <path fill="#FBBC05" d="M12.53 27.75a12 12 0 0 1 0-7.5v-5.21H5.72a20 20 0 0 0 0 17.92l6.81-5.21Z" />
      <path fill="#EA4335" d="M24 11.81c3 0 5.69 1.03 7.81 3.09l5.86-5.85C34.12 5.75 29.51 4 24 4A20 20 0 0 0 5.72 15.04l6.81 5.21C14.15 15.41 18.67 11.81 24 11.81Z" />
    </svg>
  )
}

export default function GoogleSignInOption({ disabled, onBusyChange }) {
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const starting = useRef(false)
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    let current = true
    getGoogleSignInStatus().then(value => { if (current) setEnabled(value) })
    return () => { current = false; active.current = false }
  }, [])

  async function start() {
    if (disabled || starting.current) return
    starting.current = true
    setBusy(true)
    onBusyChange(true)
    setError('')
    const result = await startGoogleSignIn()
    if (!active.current) return
    if (result.ok) {
      window.location.assign(result.url)
      return
    }
    starting.current = false
    setBusy(false)
    onBusyChange(false)
    setError(result.error)
  }

  if (!enabled) return null
  return (
    <div className="space-y-3">
      <div className="auth-divider my-4 flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" /><span>or</span><span className="h-px flex-1 bg-line" />
      </div>
      <button
        type="button" onClick={start} disabled={disabled || busy}
        className="focus-ring flex min-h-12 w-full items-center justify-center gap-3 rounded-[10px] border border-[#747775] bg-white px-3 text-sm font-medium text-[#1F1F1F] hover:bg-[#F8F9FA] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <GoogleMark />
        {busy ? 'Connecting…' : 'Continue with Google'}
      </button>
      {error && <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{error}</p>}
    </div>
  )
}
