import { useState } from 'react'
import { CheckCircle2, Eye, EyeOff, KeyRound, LogOut, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { changeKakshyaPassword, requestKakshya } from '../lib/authenticateApi'
import { clearAuthenticatedSession, getAuthSession } from '../lib/localAuth'
import { validatePasswordPair } from '../lib/authFormValidation'

function PasswordField({ id, label, value, onChange, autoComplete }) {
  const [visible, setVisible] = useState(false)
  return (
    <div>
      <label htmlFor={id} className="ui-field-label">{label}</label>
      <div className="relative mt-1.5">
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          spellCheck={false}
          required
          className="ui-control ui-control-md focus-ring w-full pr-12"
        />
        <button
          type="button"
          aria-label={visible ? 'Hide ' + label.toLowerCase() : 'Show ' + label.toLowerCase()}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
          className="focus-ring absolute inset-y-0 right-1 grid w-10 place-items-center rounded-control text-muted hover:bg-subtle hover:text-ink"
        >
          {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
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
      setNotice({ type: 'success', text: 'Password updated. You can continue using this device.' })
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
      // Do not claim sign-out if the authenticated server session may remain.
      setSignOutError('Could not confirm sign-out with Kakshya. Check your connection and try again.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
            <KeyRound size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="ui-panel-title text-ink">Change password</h2>
            <p className="mt-1 ui-body-sm text-muted">
              Keep your account secure by using a strong password you do not reuse elsewhere.
            </p>
          </div>
        </div>

        {serverAccount ? (
          <form onSubmit={changePassword} className="space-y-4 p-5">
            <p className="ui-body-sm text-muted">
              Confirm your current password before choosing a new one. Your account password is stored and verified by Kakshya's server, not in browser settings.
            </p>
            <PasswordField id="current-password" label="Current password"
              value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" />
            <PasswordField id="new-password" label="New password"
              value={newPassword} onChange={setNewPassword} autoComplete="new-password" />
            <PasswordField id="confirm-password" label="Confirm new password"
              value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
            <p className="ui-field-help">
              Use at least 8 characters. Extra password rules may apply on the server.
            </p>

            {notice.text ? (
              <div
                role={notice.type === 'error' ? 'alert' : 'status'}
                aria-live={notice.type === 'error' ? 'assertive' : 'polite'}
                className={
                  'flex items-start gap-2 rounded-control border p-3 ui-body-sm ' +
                  (notice.type === 'error'
                    ? 'border-danger/20 bg-danger-soft text-danger'
                    : 'border-success/20 bg-success-soft text-success-strong')
                }
              >
                {notice.type === 'error'
                  ? <TriangleAlert size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                  : <CheckCircle2 size={17} className="mt-0.5 shrink-0" aria-hidden="true" />}
                <span>{notice.text}</span>
              </div>
            ) : null}

            <div className="flex justify-end border-t border-line pt-4">
              <button
                type="submit"
                disabled={busy || signingOut || !currentPassword || !newPassword || !confirmPassword}
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-60"
              >
                <ShieldCheck size={17} aria-hidden="true" />
                {busy ? 'Updating password…' : 'Update password'}
              </button>
            </div>
          </form>
        ) : (
          <div role="note" className="p-5 ui-body-sm text-muted">
            Password changes are only available for verified Kakshya server accounts.
            This local/demo session does not offer a secure server-backed password change.
          </div>
        )}
      </section>

      <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-subtle text-[#526077]">
            <LogOut size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="ui-panel-title text-ink">Sign out on this device</h2>
            <p className="mt-1 ui-body-sm text-muted">
              Sign out when using a shared computer. This clears your Kakshya session from this browser;
              it does not delete your account.
            </p>
            <button
              type="button"
              onClick={signOut}
              disabled={signingOut || busy}
              className="ui-control ui-control-md ui-button focus-ring mt-4 border-line bg-white text-ink hover:bg-subtle disabled:cursor-wait disabled:opacity-60"
            >
              <LogOut size={16} aria-hidden="true" />
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
            {signOutError ? (
              <p role="alert" className="mt-3 ui-body-sm text-danger">{signOutError}</p>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  )
}
