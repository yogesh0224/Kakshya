import { useEffect, useRef, useState } from 'react'
import { GoogleMark } from './GoogleSignInOption'
import { getGoogleConnectionStatus, startGoogleConnection, disconnectGoogleConnection } from '../lib/authenticateApi'

export default function GoogleConnectionSettings({ disabled, onBusyChange, onPasswordAvailability }) {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)
  const active = useRef(false)
  const pending = useRef(false)
  const disconnectButton = useRef(null)

  useEffect(() => {
    active.current = true
    let current = true
    setLoading(true)
    setStatus(null)
    onPasswordAvailability(null)
    getGoogleConnectionStatus().then(result => {
      if (!current) return
      if (result.ok) {
        setStatus(result.status)
        onPasswordAvailability(result.status.has_password)
      }
      setLoading(false)
    })
    return () => { current = false; active.current = false }
  }, [retry, onPasswordAvailability])

  async function start() {
    if (disabled || pending.current || !status?.can_connect) return
    pending.current = true
    setBusy(true)
    onBusyChange(true)
    setError('')
    setMessage('')
    const result = await startGoogleConnection()
    if (!active.current) return
    if (result.ok) {
      window.location.assign(result.url)
      return
    }
    pending.current = false
    setBusy(false)
    onBusyChange(false)
    setError(result.error)
  }

  async function disconnect(event) {
    event.preventDefault()
    if (disabled || pending.current || !status?.can_disconnect || !password) return
    pending.current = true
    setBusy(true)
    onBusyChange(true)
    setError('')
    setMessage('')
    const supplied = password
    setPassword('')
    const result = await disconnectGoogleConnection({ password: supplied })
    if (!active.current) return
    setConfirming(false)
    setStatus(null)
    setLoading(true)
    setMessage(result.ok ? 'Google disconnected. Other account sessions have been signed out.' : '')
    setError(result.ok ? '' : result.error)
    pending.current = false
    setBusy(false)
    onBusyChange(false)
    setRetry(value => value + 1)
  }

  if (status && !status.enabled && !status.linked && !message) return null

  const label = !status ? '' : status.needs_reconnect ? 'Reconnect required' : status.linked ? 'Connected' : 'Not connected'
  return (
    <section className="settings-panel" aria-labelledby="connected-accounts-title">
      <h2 id="connected-accounts-title" className="ui-section-title text-ink">Connected accounts</h2>
      {loading ? <p role="status" className="mt-3 ui-meta text-muted">Checking Google connection…</p>
        : !status ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <p role="status" className="ui-meta text-muted">Google connection status is unavailable.</p>
            <button type="button" className="focus-ring rounded-lg border border-line px-3 py-2 ui-label" onClick={() => setRetry(value => value + 1)}>Retry</button>
          </div>
        ) : (
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line bg-white"><GoogleMark /></span>
              <div className="min-w-0 flex-1">
                <p className="ui-label text-ink">Google</p>
                <p className={'ui-meta ' + (status.linked && !status.needs_reconnect ? 'text-success-strong' : 'text-muted')}>{label}</p>
              </div>
              {status.can_connect && (
                <button type="button" disabled={disabled || busy || confirming} onClick={start}
                  className="settings-primary bg-brand text-white hover:bg-brand-strong">
                  {busy && !confirming ? 'Connecting…' : status.needs_reconnect ? 'Reconnect Google' : 'Connect Google'}
                </button>
              )}
              {status.can_disconnect && !confirming && (
                <button ref={disconnectButton} type="button" disabled={disabled || busy}
                  className="focus-ring min-h-11 rounded-lg border border-line-strong px-4 ui-label text-ink hover:bg-subtle"
                  onClick={() => { setConfirming(true); setError(''); setMessage('') }}>Disconnect Google</button>
              )}
            </div>
            {!status.enabled && status.linked && <p className="mt-3 ui-meta text-muted">Google sign-in is currently unavailable. You can still disconnect if you have a Kakshya password.</p>}
            {status.linked && !status.has_password && <p className="mt-3 ui-meta text-muted">Google is your only sign-in method. Set a Kakshya password before disconnecting.</p>}
            {status.enabled && !status.linked && !status.can_connect && <p className="mt-3 ui-meta text-muted">Google connection is unavailable for this account. A verified, eligible personal account with a password is required.</p>}
            {status.needs_reconnect && status.can_connect && <p className="mt-3 ui-meta text-muted">Verify Google and your current password to restore Google sign-in.</p>}
            {confirming && status.can_disconnect && (
              <form className="mt-4 space-y-3 border-t border-line pt-4" onSubmit={disconnect}>
                <p className="ui-body-sm text-ink">Disconnect Google and sign out other account sessions?</p>
                <label className="block">
                  <span className="ui-field-label">Confirm Kakshya password</span>
                  <input autoFocus type="password" autoComplete="current-password" required maxLength={512}
                    value={password} onChange={event => setPassword(event.target.value)} disabled={disabled || busy}
                    className="ui-control ui-control-md focus-ring w-full" />
                </label>
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" disabled={busy} className="focus-ring min-h-11 rounded-lg border border-line px-4 ui-label"
                    onClick={() => { setPassword(''); setConfirming(false); requestAnimationFrame(() => disconnectButton.current?.focus()) }}>Cancel</button>
                  <button type="submit" disabled={disabled || busy || !password}
                    className="focus-ring min-h-11 rounded-lg bg-danger px-4 ui-label text-white disabled:opacity-60">
                    {busy ? 'Disconnecting…' : 'Confirm disconnection'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      {error && <p role="alert" className="mt-3 ui-body-sm text-danger">{error}</p>}
      {message && <p role="status" className="mt-3 ui-body-sm text-success-strong">{message}</p>}
    </section>
  )
}
