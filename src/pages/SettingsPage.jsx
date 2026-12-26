import FeedbackToast from '../components/FeedbackToast'
import { useMemo, useState } from 'react'
import SettingsShell from '../components/SettingsShell'
import SecuritySettings from '../components/SecuritySettings'
import { getAuthSession, updateCurrentAccountProfile } from '../lib/localAuth'
import { updateKakshyaProfile, resendKakshyaEmailVerification } from '../lib/authenticateApi'
import { useLocale } from '../lib/localization'
import {
  getPreferences,
  getUserProfile,
  savePreferences,
  saveProfile,
} from '../lib/localSettings'

function PreferenceRow({ title, checked, onChange }) {
  return (
    <button type="button" className="settings-toggle text-ink" aria-pressed={checked}
      onClick={() => onChange(!checked)}>
      {title}
      <span className="settings-track" aria-hidden="true" />
    </button>
  )
}

function PreferenceGroup({ title, children }) {
  return (
    <section className="settings-group">
      <h2 className="text-ink">{title}</h2>
      <div className="divide-y divide-line">{children}</div>
    </section>
  )
}

function ProfileSettings({ role }) {
  const { t } = useLocale(role)
  const initial = useMemo(() => getUserProfile(role), [role])
  const [name, setName] = useState(initial.name)
  const [email, setEmail] = useState(initial.email)
  const [phone, setPhone] = useState(initial.phone)
  const [institution, setInstitution] = useState(initial.institution)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [errorField, setErrorField] = useState('')

  const [action, setAction] = useState('')
  const busy = Boolean(action)
  const [saved, setSaved] = useState(initial)
  const [currentPassword, setCurrentPassword] = useState('')
  const [confirmedEmail, setConfirmedEmail] = useState(() => getAuthSession()?.email || initial.email)
  const [emailVerified, setEmailVerified] = useState(() => Boolean(getAuthSession()?.emailVerified))
  const [pendingEmail, setPendingEmail] = useState(() => getAuthSession()?.pendingEmail || '')
  const isDjango = role === 'account' && getAuthSession()?.authSource === 'django'
  const emailChanged = isDjango && email.trim().toLowerCase() !== String(confirmedEmail || '').toLowerCase()

  const changed = name.trim() !== saved.name || email.trim() !== saved.email ||
    phone.trim() !== saved.phone || institution.trim() !== saved.institution

  function markSaved({ name, email, phone, institution }) {
    const profile = { name, email, phone, institution }
    setSaved(profile)
    setName(profile.name)
    setEmail(profile.email)
    setPhone(profile.phone)
    setInstitution(profile.institution)
  }

  async function save(event) {
    event.preventDefault()
    if (busy || !changed) return
    setMessage('')
    setError('')
    setErrorField('')
    if (!name.trim()) { setErrorField('name'); setError('Enter your name before saving.'); return }
    setAction('save')
    try {
      if (isDjango) {
        const result = await updateKakshyaProfile({
          name: name.trim(), email: email.trim(), phone: phone.trim(),
          institution: institution.trim(), currentPassword: emailChanged ? currentPassword : '',
        })
        if (!result.ok) {
          setErrorField(result.field || '')
          setError(result.error)
          return
        }
        setConfirmedEmail(result.session.email || '')
        markSaved(result.session)
        setPendingEmail(result.session.pendingEmail || '')
        setEmailVerified(Boolean(result.session.emailVerified))
        setCurrentPassword('')
        setMessage(emailChanged && result.session.pendingEmail
          ? 'Profile saved. Check your new inbox for the verification link.'
          : 'Profile saved.')
        return
      }
      if (role === 'account') {
        const result = updateCurrentAccountProfile({ name: name.trim(), email: email.trim() })
        if (!result.ok) { setError(result.error); return }
        saveProfile('account', { phone: phone.trim(), institution: institution.trim() })
      } else {
        saveProfile(role, { name: name.trim(), email: email.trim(), phone: phone.trim(), institution: institution.trim() })
      }
      markSaved({ name: name.trim(), email: email.trim(), phone: phone.trim(), institution: institution.trim() })
      setMessage('Profile saved on this device.')
    } catch {
      setError('Could not save all changes on this device.')
    } finally { setAction('') }
  }

  async function resendVerification() {
    if (busy) return
    setError('')
    setMessage('')
    setErrorField('')
    setAction('verify')
    const result = await resendKakshyaEmailVerification({ email: pendingEmail || confirmedEmail })
    setAction('')
    if (!result.ok) { setError(result.error); return }
    setMessage('Check your inbox for a verification link.')
  }

  return (
    <form onSubmit={save} className="settings-panel settings-view">
      <FeedbackToast message={error || message} tone={error ? 'error' : 'success'}
        onDismiss={() => { setErrorField(''); setError(''); setMessage('') }} />
      <h2 className="ui-section-title text-ink">Personal details</h2>
      <fieldset className="settings-fields" disabled={busy}>
        <label>
          <span className="ui-field-label">Full name</span>
          <input required autoComplete="name" value={name} aria-invalid={errorField === 'name'}
            onChange={event => { setName(event.target.value); setError(''); setErrorField('') }} />
        </label>
        <div>
          <label>
            <span className="ui-field-label">Email</span>
            <input type="email" autoComplete="email" value={email} aria-invalid={errorField === 'email'}
              onChange={event => {
                setEmail(event.target.value)
                setCurrentPassword('')
                setError('')
                setErrorField('')
              }} />
          </label>
          {isDjango && !emailChanged && (pendingEmail || confirmedEmail) && (
            <div className="settings-verification text-muted">
              <span role="status">{pendingEmail ? 'Pending verification · ' + pendingEmail :
                emailVerified ? 'Verified' : 'Unverified'}</span>
              {(pendingEmail || !emailVerified) && (
                <button type="button" onClick={resendVerification} className="font-semibold text-brand">
                  {action === 'verify' ? 'Sending…' : pendingEmail ? 'Resend link' : 'Verify email'}
                </button>
              )}
            </div>
          )}
        </div>
        {emailChanged && (
          <label className="settings-wide">
            <span className="ui-field-label">Current password</span>
            <input type="password" autoComplete="current-password" value={currentPassword} required
              onChange={event => { setCurrentPassword(event.target.value); setErrorField(''); setError('') }}
              aria-invalid={errorField === 'current_password'} aria-describedby="email-change-note" />
            <span id="email-change-note" className="ui-field-help">Your sign-in email stays the same until you verify the new address.</span>
          </label>
        )}
        <label>
          <span className="ui-field-label">Phone</span>
          <input type="tel" autoComplete="tel" value={phone} placeholder="Optional"
            aria-invalid={errorField === 'phone'}
            onChange={event => { setPhone(event.target.value); setErrorField(''); setError('') }} />
        </label>
        <label>
          <span className="ui-field-label">Institution</span>
          <input autoComplete="organization" value={institution} placeholder="Optional"
            aria-invalid={errorField === 'institution'}
            onChange={event => { setInstitution(event.target.value); setErrorField(''); setError('') }} />
        </label>
      </fieldset>
      <div className="settings-actions border-line">
        <button type="submit" className="settings-primary bg-brand text-white hover:bg-brand-strong"
          disabled={!changed || !name.trim() || busy || (emailChanged && !currentPassword)}>
          {action === 'save' ? 'Saving…' : t('settings.saveChanges')}
        </button>
      </div>
    </form>
  )
}

function PreferencesSettings({ role }) {
  const initial = useMemo(() => getPreferences(role), [role])
  const [preferences, setPreferences] = useState(initial)
  const [error, setError] = useState('')

  function patch(group, key, value) {
    const next = {
      ...preferences,
      [group]: {
        ...preferences[group],
        [key]: value,
      },
    }
    try {
      setPreferences(savePreferences(role, next))
      setError('')
    } catch {
      setError('Could not save preferences in this browser.')
    }
  }

  return (
    <div className="settings-panel settings-view settings-preferences">
      <FeedbackToast tone="error" message={error} onDismiss={() => setError('')} />
      <PreferenceGroup title="Notifications">
        <PreferenceRow
          title="Class reminders"
          checked={preferences.notifications.classReminders}
          onChange={(value) => patch('notifications', 'classReminders', value)}
        />
        <PreferenceRow
          title="Resource updates"
          checked={preferences.notifications.resourceUpdates}
          onChange={(value) => patch('notifications', 'resourceUpdates', value)}
        />
      </PreferenceGroup>

      <PreferenceGroup title="Live class defaults">
        <PreferenceRow
          title="Start with microphone on"
          checked={preferences.live.microphoneOn}
          onChange={(value) => patch('live', 'microphoneOn', value)}
        />
        <PreferenceRow
          title="Start with camera on"
          checked={preferences.live.cameraOn}
          onChange={(value) => patch('live', 'cameraOn', value)}
        />
        <PreferenceRow
          title="Automatic low-bandwidth mode"
          checked={preferences.live.lowBandwidthAuto}
          onChange={(value) => patch('live', 'lowBandwidthAuto', value)}
        />
      </PreferenceGroup>

      <PreferenceGroup title="Data & accessibility">
        <PreferenceRow
          title="Ask before updating offline files"
          checked={preferences.downloads.askBeforeUpdates}
          onChange={(value) => patch('downloads', 'askBeforeUpdates', value)}
        />
        <PreferenceRow
          title="Reduce motion"
          checked={preferences.accessibility.reducedMotion}
          onChange={(value) => patch('accessibility', 'reducedMotion', value)}
        />
      </PreferenceGroup>
      <p className="ui-meta text-muted">Preferences save in this browser for this account and are not synced to another device.</p>
    </div>
  )
}

function SettingsPage({ role = 'account', section = 'profile' }) {
  return (
    <SettingsShell>
      {section === 'security' ? (
        <SecuritySettings />
      ) : section === 'preferences' ? (
        <PreferencesSettings role={role} />
      ) : (
        <ProfileSettings role={role} />
      )}
    </SettingsShell>
  )
}

export default SettingsPage
