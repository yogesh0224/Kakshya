import FeedbackToast from './FeedbackToast'
import GoogleConnectionSettings from './GoogleConnectionSettings'
import { confirmAction } from '../lib/feedback.js'
import { useEffect, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { changeKakshyaPassword, requestKakshya } from '../lib/authenticateApi'
import { clearAuthenticatedSession, getAuthSession, getAuthRevision } from '../lib/localAuth'
import { validatePasswordPair } from '../lib/authFormValidation'
import { clearAccountLocalTeachingCopies } from '../lib/localSessions'
import { clearTeachingRecoveryCopiesForUser } from '../lib/teachingConflictRecovery'

function PasswordField({ id, label, value, onChange, autoComplete, describedBy }) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="ui-field-label">{label}</label>
      <div className="settings-password">
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          aria-describedby={describedBy}
          spellCheck={false}
          required
          className="min-w-0"
        />
        <button
          type="button"
          aria-label={visible ? 'Hide ' + label.toLowerCase() : 'Show ' + label.toLowerCase()}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
          className="grid h-11 w-11 place-items-center rounded-lg text-muted hover:bg-subtle hover:text-ink"
        >
          {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
    </div>
  )
}

export default function SecuritySettings() {
  const navigate = useNavigate()
  const account = getAuthSession()
  const authRevision = getAuthRevision()
  const serverAccount = account?.authSource === 'django'
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [notice, setNotice] = useState({ type: '', text: '' })
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const [connectionBusy, setConnectionBusy] = useState(false)
  const [passwordAvailable, setPasswordAvailable] = useState(null)
  const [privacyNotice, setPrivacyNotice] = useState({ type: '', text: '' })

  useEffect(() => { setConnectionBusy(false) }, [authRevision])

  function updatePassword(setValue, value) {
    setValue(value)
    if (notice.text) setNotice({ type: '', text: '' })
  }

  async function changePassword(event) {
    event.preventDefault()
    if (busy || signingOut || connectionBusy || !serverAccount || passwordAvailable === false) return
    setNotice({ type: '', text: '' })

    if (!currentPassword) {
      setNotice({ type: 'error', text: 'Enter your current password.' })
      return
    }
    const validationError = validatePasswordPair({ password: newPassword, confirm: confirmPassword })
    if (validationError) {
      setNotice({ type: 'error', text: validationError })
      return
    }
    if (currentPassword === newPassword) {
      setNotice({ type: 'error', text: 'Choose a different password from your current one.' })
      return
    }

    setBusy(true)
    try {
      const result = await changeKakshyaPassword({ currentPassword, newPassword })
      if (!result.ok) {
        setNotice({ type: 'error', text: result.error || 'Could not update your password.' })
        return
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setNotice({ type: 'success', text: account?.pendingEmail
        ? 'Password changed. You are still signed in. Request your email change again in Profile.'
        : 'Password changed successfully. You are still signed in on this device.' })
    } catch {
      setNotice({ type: 'error', text: 'Could not reach Kakshya. No password change was confirmed.' })
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    if (signingOut || busy || connectionBusy) return
    setSigningOut(true)
    setSignOutError('')
    try {
      if (serverAccount) {
        const { response } = await requestKakshya('/api/auth/logout/', {
          method: 'POST',
          csrf: true,
          timeoutMs: 12000,
        })
        if (!response.ok) throw new Error('Logout was not confirmed.')
      }
      clearAuthenticatedSession()
      navigate('/auth/login', { replace: true })
    } catch {
      setSignOutError('Could not confirm sign-out with Kakshya. Check your connection and try again.')
    } finally {
      setSigningOut(false)
    }
  }

  async function clearLocalTeachingData() {
    if (!account?.userId || busy || signingOut || connectionBusy) return
    if (!await confirmAction(
      'Remove this account’s locally saved teaching drafts and emergency recovery copies from this browser? ' +
      'This cannot be undone. Download any unsaved lessons you need before continuing.'
    )) return
    const drafts = clearAccountLocalTeachingCopies(account.userId)
    const recovery = clearTeachingRecoveryCopiesForUser(account.userId)
    setPrivacyNotice(drafts.ok && recovery.ok
      ? { type: 'success', text: 'Removed ' + (drafts.removed + recovery.removed) +
        ' local teaching copies for this account. Server-saved Class Memory was not changed.' }
      : { type: 'error', text: 'Some browser copies could not be cleared. Check your browser storage permissions.' })
  }

  const mismatch = Boolean(confirmPassword && newPassword !== confirmPassword)
  const reused = Boolean(newPassword && currentPassword === newPassword)

  return (
    <div className="settings-view space-y-4">
      <section className="settings-panel">
        <h2 className="ui-section-title text-ink">Change password</h2>
        {serverAccount && passwordAvailable === false ? (
          <p className="mt-3 ui-body-sm text-muted">You do not have a Kakshya password. To set one, sign out and use Forgot password on the sign-in page with your verified email.</p>
        ) : serverAccount ? (
          <form onSubmit={changePassword}>
            <fieldset className="settings-fields" disabled={busy || signingOut || connectionBusy}>
              <div className="settings-wide">
                <PasswordField id="current-password" label="Current password"
                  value={currentPassword} onChange={value => updatePassword(setCurrentPassword, value)}
                  autoComplete="current-password" />
              </div>
              <div>
                <PasswordField id="new-password" label="New password"
                  value={newPassword} onChange={value => updatePassword(setNewPassword, value)}
                  autoComplete="new-password" describedBy="new-password-guidance" />
                <p id="new-password-guidance" className={'mt-1 ui-meta ' + (reused ? 'text-danger' : 'text-muted')}>
                  {reused ? 'Choose a different password.' : 'At least 8 characters'}
                </p>
              </div>
              <div>
                <PasswordField id="confirm-password" label="Confirm new password"
                  value={confirmPassword} onChange={value => updatePassword(setConfirmPassword, value)}
                  autoComplete="new-password" describedBy="confirm-password-guidance" />
                <p id="confirm-password-guidance" aria-live="polite"
                  className={'mt-1 ui-meta ' + (mismatch ? 'text-danger' : 'text-success-strong')}>
                  {confirmPassword && (mismatch ? 'Passwords don’t match.' : 'Passwords match.')}
                </p>
              </div>
            </fieldset>
            <FeedbackToast message={notice.text} tone={notice.type} onDismiss={() => setNotice({ type: '', text: '' })} />
            <div className="settings-actions border-line">
              <button type="submit" className="settings-primary bg-brand text-white hover:bg-brand-strong"
                disabled={busy || signingOut || connectionBusy || !currentPassword || newPassword.length < 8 || !confirmPassword || reused || mismatch}>
                {busy ? 'Saving…' : 'Save new password'}
              </button>
            </div>
          </form>
        ) : (
          <p className="mt-3 ui-body-sm text-muted">Password changes are unavailable for local accounts.</p>
        )}
      </section>

      {serverAccount && <GoogleConnectionSettings key={authRevision} disabled={busy || signingOut}
        onBusyChange={setConnectionBusy} onPasswordAvailability={setPasswordAvailable} />}

      <div className="settings-panel settings-device divide-y divide-line">
        <section>
          <div>
            <h2 className="text-ink">Sign out of this device</h2>
            <p className="mt-1 ui-meta text-muted">Cached materials are cleared. Local teaching drafts stay on this device.</p>
          </div>
          <button type="button" onClick={signOut} disabled={signingOut || busy || connectionBusy}
            className="border border-line-strong text-ink hover:bg-subtle">
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </section>
        {serverAccount && (
          <section>
            <div>
              <h2 className="text-ink">Local teaching copies</h2>
              <p className="mt-1 ui-meta text-muted">
                Drafts and recovery copies may contain unsaved work. Download anything you need before clearing them.
              </p>
            </div>
            <button type="button" onClick={clearLocalTeachingData} disabled={signingOut || busy || connectionBusy}
              className="border border-danger/30 text-danger hover:bg-danger-soft">
              Remove local copies
            </button>
          </section>
        )}
      </div>
      <FeedbackToast message={signOutError} tone="error" onDismiss={() => setSignOutError('')} />
      <FeedbackToast message={privacyNotice.text} tone={privacyNotice.type} onDismiss={() => setPrivacyNotice({ type: '', text: '' })} />
    </div>
  )
}
