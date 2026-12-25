import { useState } from 'react'
import { Check, CheckCircle2, Eye, EyeOff, KeyRound, LogOut, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { changeKakshyaPassword, requestKakshya } from '../lib/authenticateApi'
import { clearAuthenticatedSession, getAuthSession } from '../lib/localAuth'
import { validatePasswordPair } from '../lib/authFormValidation'
import { clearAccountLocalTeachingCopies } from '../lib/localSessions'
import { clearTeachingRecoveryCopiesForUser } from '../lib/teachingConflictRecovery'

function PasswordField({ id, label, value, onChange, autoComplete, describedBy }) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[14px] font-semibold text-ink">{label}</label>
      <div className="relative">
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
          className="focus-ring block min-h-12 w-full rounded-[10px] border border-line-strong bg-white px-3.5 pr-12 text-[15px] text-ink outline-none transition-colors focus:border-brand"
        />
        <button
          type="button"
          aria-label={visible ? 'Hide ' + label.toLowerCase() : 'Show ' + label.toLowerCase()}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
          className="focus-ring absolute inset-y-1 right-1 grid w-10 place-items-center rounded-[8px] text-muted hover:bg-subtle hover:text-ink"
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
  const serverAccount = account?.authSource === 'django'
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [notice, setNotice] = useState({ type: '', text: '' })
  const [busy, setBusy] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const [privacyNotice, setPrivacyNotice] = useState({ type: '', text: '' })

  function updatePassword(setValue, value) {
    setValue(value)
    if (notice.text) setNotice({ type: '', text: '' })
  }

  async function changePassword(event) {
    event.preventDefault()
    if (busy || signingOut || !serverAccount) return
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
    if (signingOut || busy) return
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

  function clearLocalTeachingData() {
    if (!account?.userId || busy || signingOut) return
    if (!window.confirm(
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

  const hasEnoughCharacters = newPassword.length >= 8
  const differsFromCurrent = Boolean(newPassword && currentPassword && newPassword !== currentPassword)
  const passwordsMatch = Boolean(confirmPassword && newPassword === confirmPassword)

  return (
    <div className="mx-auto w-full max-w-[680px] space-y-5">
      <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
        <div className="border-b border-line px-5 py-5 sm:px-7">
          <div className="flex items-start gap-3.5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
              <KeyRound size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Change password</h2>
              <p className="mt-1 text-[13px] leading-5 text-muted">
                Secure your account with a password you don't use anywhere else.
              </p>
            </div>
          </div>
        </div>

        {serverAccount ? (
          <form onSubmit={changePassword} className="px-5 py-6 sm:px-7">
            <div className="max-w-[500px] space-y-5">
              <PasswordField id="current-password" label="Current password"
                value={currentPassword} onChange={(value) => updatePassword(setCurrentPassword, value)}
                autoComplete="current-password" />

              <div className="border-t border-line pt-5">
                <PasswordField id="new-password" label="New password"
                  value={newPassword} onChange={(value) => updatePassword(setNewPassword, value)}
                  autoComplete="new-password" describedBy="new-password-guidance" />
                <div id="new-password-guidance" className="mt-3 space-y-1.5 text-[12px] leading-5 text-muted">
                  <p className="font-medium text-[#526077]">Your new password should be:</p>
                  <p className="flex items-center gap-2">
                    <Check size={14} className={hasEnoughCharacters ? 'text-success' : 'text-muted'} aria-hidden="true" />
                    <span>At least 8 characters{hasEnoughCharacters ? ' — met' : ''}</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Check size={14} className={differsFromCurrent ? 'text-success' : 'text-muted'} aria-hidden="true" />
                    <span>Different from your current password{differsFromCurrent ? ' — met' : ''}</span>
                  </p>
                  <p>Additional server password rules may apply.</p>
                </div>
              </div>

              <div>
                <PasswordField id="confirm-password" label="Confirm new password"
                  value={confirmPassword} onChange={(value) => updatePassword(setConfirmPassword, value)}
                  autoComplete="new-password" describedBy="confirm-password-guidance" />
                <p id="confirm-password-guidance" className={
                  'mt-2 text-[12px] leading-5 ' +
                  (confirmPassword && !passwordsMatch ? 'text-danger' : 'text-muted')
                }>
                  {confirmPassword
                    ? passwordsMatch ? 'Passwords match.' : 'Your confirmation does not match yet.'
                    : 'Re-enter your new password to confirm it.'}
                </p>
              </div>

              {notice.text ? (
                <div
                  role={notice.type === 'error' ? 'alert' : 'status'}
                  aria-live={notice.type === 'error' ? 'assertive' : 'polite'}
                  className={
                    'flex items-start gap-2.5 rounded-[10px] border px-3.5 py-3 text-[13px] leading-5 ' +
                    (notice.type === 'error'
                      ? 'border-danger/20 bg-danger-soft text-danger'
                      : 'border-success/20 bg-success-soft text-success-strong')
                  }
                >
                  {notice.type === 'error'
                    ? <TriangleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                    : <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />}
                  <span>{notice.text}</span>
                </div>
              ) : null}

              <div className="border-t border-line pt-5">
                <button
                  type="submit"
                  disabled={busy || signingOut || !currentPassword || !newPassword || !confirmPassword}
                  className="focus-ring inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[9px] border border-brand bg-brand px-5 text-[14px] font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:border-line disabled:bg-subtle disabled:text-muted sm:w-auto"
                >
                  <ShieldCheck size={17} aria-hidden="true" />
                  {busy ? 'Saving new password…' : 'Save new password'}
                </button>
                <p className="mt-2.5 text-[12px] text-muted">You'll remain signed in after updating your password.</p>
              </div>
            </div>
          </form>
        ) : (
          <div role="note" className="px-5 py-6 text-[13px] leading-6 text-muted sm:px-7">
            Password changes are only available for verified Kakshya server accounts.
            This local/demo session does not offer a secure server-backed password change.
          </div>
        )}
      </section>

      <section className="rounded-panel border border-line bg-surface p-5 shadow-panel sm:p-7">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-subtle text-[#526077]">
              <LogOut size={18} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-ink">Sign out of this device</h2>
              <p className="mt-1 max-w-[360px] text-[13px] leading-5 text-muted">
                Signing out clears account access and cached server materials, but intentionally preserves unsaved local teaching recovery copies.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={signOut}
            disabled={signingOut || busy}
            className="focus-ring inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-2 self-start rounded-[9px] border border-line-strong bg-white px-4 text-[13px] font-semibold text-[#42516A] hover:bg-subtle disabled:cursor-wait disabled:opacity-60 sm:w-auto sm:self-center"
          >
            <LogOut size={16} aria-hidden="true" />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
        {signOutError ? (
          <p role="alert" className="mt-4 rounded-[9px] border border-danger/20 bg-danger-soft p-3 text-[13px] text-danger">
            {signOutError}
          </p>
        ) : null}
      </section>

      {serverAccount && <section className="rounded-panel border border-line bg-surface p-5 shadow-panel sm:p-7">
        <h2 className="text-[15px] font-semibold text-ink">Shared-device privacy</h2>
        <p className="mt-2 text-[13px] leading-5 text-muted">
          Local teaching drafts and emergency recovery copies can contain unsaved handwriting or private lesson pages.
          Signing out does not delete these copies. Download anything you need before clearing them on a shared computer.
        </p>
        <button type="button" onClick={clearLocalTeachingData} disabled={signingOut || busy}
          className="focus-ring mt-4 min-h-10 rounded-lg border border-danger/30 bg-white px-4 text-[13px] font-semibold text-danger hover:bg-danger-soft disabled:opacity-50">
          Remove my local teaching copies
        </button>
        {privacyNotice.text && <p role={privacyNotice.type === 'error' ? 'alert' : 'status'}
          className={'mt-3 text-[13px] ' + (privacyNotice.type === 'error' ? 'text-danger' : 'text-success-strong')}>
          {privacyNotice.text}
        </p>}
      </section>}
    </div>
  )
}
