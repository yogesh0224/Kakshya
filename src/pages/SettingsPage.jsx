import { useMemo, useState } from 'react'
import {
  BellRing,
  Check,
  Download,
  Languages,
  ShieldCheck,
  Video,
} from 'lucide-react'
import SettingsShell from '../components/SettingsShell'
import SecuritySettings from '../components/SecuritySettings'
import { Link } from 'react-router-dom'
import { getAuthSession, updateCurrentAccountProfile } from '../lib/localAuth'
import { updateKakshyaProfile } from '../lib/authenticateApi'
import { formatLocalePreview, useLocale } from '../lib/localization'
import {
  getLocaleSettings,
  getPreferences,
  getUserProfile,
  saveLocaleSettings,
  savePreferences,
  saveProfile,
} from '../lib/localSettings'

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
      aria-label={label}
      className={'focus-ring relative h-10 w-14 shrink-0 rounded-full transition-colors ' + (checked ? 'bg-success' : 'bg-[#D0D5DD]')}
    >
      <span className={'absolute top-2 h-6 w-6 rounded-full bg-white shadow-sm transition-all ' + (checked ? 'left-7' : 'left-1')} />
    </button>
  )
}

function SaveBanner({ message, error = false }) {
  if (!message) return null

  return (
    <div
      role="status"
      className={
        'mb-3 flex items-center gap-2 rounded-control border px-3 py-2.5 ui-meta font-medium ' +
        (error
          ? 'border-danger/20 bg-danger-soft text-danger'
          : 'border-success/20 bg-success-soft text-success-strong')
      }
    >
      <Check size={14} strokeWidth={2} aria-hidden="true" />
      {message}
    </div>
  )
}

function PreferenceRow({ title, detail, checked, onChange }) {
  return (
    <div className="flex min-h-[70px] items-center gap-4 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="ui-label text-ink">{title}</p>
        <p className="mt-0.5 ui-meta text-muted">{detail}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} />
    </div>
  )
}

function PreferenceGroup({ icon: Icon, title, detail, children }) {
  return (
    <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex items-start gap-3 border-b border-line px-4 py-3.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand">
          <Icon size={16.5} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div>
          <h2 className="ui-panel-title text-ink">{title}</h2>
          <p className="mt-0.5 ui-meta text-muted">{detail}</p>
        </div>
      </div>
      <div className="px-4">{children}</div>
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

  const [busy, setBusy] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [confirmedEmail, setConfirmedEmail] = useState(() => getAuthSession()?.email || initial.email)
  const isDjango = role === 'account' && getAuthSession()?.authSource === 'django'
  const emailChanged = isDjango && email.trim().toLowerCase() !== String(confirmedEmail || '').toLowerCase()

  async function save(event) {
    event.preventDefault()
    if (busy) return
    setMessage('')
    setError('')
    setErrorField('')
    if (!name.trim()) { setErrorField('name'); setError('Enter your name before saving.'); return }
    setBusy(true)
    try {
      if (isDjango) {
        const result = await updateKakshyaProfile({
          name: name.trim(), email: email.trim(), phone: phone.trim(),
          institution: institution.trim(), currentPassword,
        })
        if (!result.ok) {
          setErrorField(result.field || '')
          setError(result.error)
          return
        }
        setConfirmedEmail(result.session.email)
        setCurrentPassword('')
        setMessage('Saved to your Kakshya account. Changes will appear on other devices.')
        return
      }
      if (role === 'account') {
        const result = updateCurrentAccountProfile({ name: name.trim(), email: email.trim() })
        if (!result.ok) { setError(result.error); return }
        saveProfile('account', { phone: phone.trim(), institution: institution.trim() })
      } else {
        saveProfile(role, { name: name.trim(), email: email.trim(), phone: phone.trim(), institution: institution.trim() })
      }
      setMessage('Profile saved on this device.')
    } finally { setBusy(false) }
  }

  return (
    <form onSubmit={save}>
      <SaveBanner message={error || message} error={Boolean(error)} />

      <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
        <div>
          <h2 className="ui-panel-title text-ink">{t('settings.profile')}</h2>
          <p className="mt-1 ui-body-sm text-muted">
            The name and contact details connected to your Kakshya account.
          </p>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="ui-field-label">Name *</span>
            <input
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                if (error) setError('')
                setErrorField('')
              }}
              aria-invalid={errorField === 'name'}
              className="ui-control ui-control-md focus-ring w-full"
              required
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="ui-field-label">Email</span>
            <input
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                if (error) setError('')
                setErrorField('')
              }}
              aria-invalid={errorField === 'email'}
              placeholder="Optional for managed learner accounts"
              className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
            />
            <span className="ui-field-help">If present, this is also a sign-in identifier.</span>
          </label>

          <label className="block">
            <span className="ui-field-label">Phone</span>
            <input
              value={phone}
              onChange={(event) => { setPhone(event.target.value); setErrorField(''); setError('') }}
              aria-invalid={errorField === 'phone'}
              placeholder="Optional"
              className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
            />
          </label>

          <label className="block">
            <span className="ui-field-label">Institution</span>
            <input
              value={institution}
              onChange={(event) => { setInstitution(event.target.value); setErrorField(''); setError('') }}
              aria-invalid={errorField === 'institution'}
              placeholder="Optional"
              className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
            />
          </label>
        </div>

        {emailChanged ? (
          <label className="mt-4 block max-w-[420px]">
            <span className="ui-field-label">Current password to change email *</span>
            <input type="password" autoComplete="current-password" value={currentPassword}
              onChange={(event) => { setCurrentPassword(event.target.value); setErrorField(''); setError('') }}
              aria-invalid={errorField === 'current_password'}
              className="ui-control ui-control-md focus-ring w-full" required />
            <span className="ui-field-help">Changing the sign-in email requires your current password.</span>
          </label>
        ) : null}
        {isDjango ? <p className="mt-3 text-[12px] text-muted">Name, email, phone and institution are synced to your Kakshya account. Language and display preferences remain device-specific.</p> : null}
        <div className="mt-5 flex justify-end border-t border-line pt-4">
          <button
            type="submit"
            disabled={!name.trim() || busy || (emailChanged && !currentPassword)}
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:border-[#E4E7EC] disabled:bg-[#E4E7EC] disabled:text-muted"
          >
            {busy ? 'Saving…' : t('settings.saveChanges')}
          </button>
        </div>
      </section>

      <section className="mt-4 rounded-panel border border-line bg-surface p-4 shadow-panel">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-success-soft text-success">
            <ShieldCheck size={16.5} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div>
            <h2 className="ui-panel-title text-ink">Sign-in & security</h2>
            <p className="mt-1 ui-body-sm text-muted">
              Manage your password and sign out when using a shared device.
            </p>
            <Link to="/settings/security"
              className="focus-ring mt-3 inline-flex min-h-10 items-center rounded-control border border-line bg-white px-3 ui-label font-semibold text-brand hover:bg-brand-soft">
              Open security settings
            </Link>
          </div>
        </div>
      </section>
    </form>
  )
}

function PreferencesSettings({ role }) {
  const initial = useMemo(() => getPreferences(role), [role])
  const [preferences, setPreferences] = useState(initial)

  function patch(group, key, value) {
    const next = {
      ...preferences,
      [group]: {
        ...preferences[group],
        [key]: value,
      },
    }
    setPreferences(next)
    savePreferences(role, next)
  }

  return (
    <div>
      <p className="mb-3 ui-meta text-muted">Preferences save in this browser for this account. They are not synced to another device.</p>

      <div className="space-y-4">
      <PreferenceGroup
        icon={BellRing}
        title="Notifications"
        detail="Choose which class updates should reach your account."
      >
        <PreferenceRow
          title="Class reminders"
          detail="Upcoming classes and live-session reminders."
          checked={preferences.notifications.classReminders}
          onChange={(value) => patch('notifications', 'classReminders', value)}
        />
        <PreferenceRow
          title="Resource updates"
          detail="New or updated material shared by your classes."
          checked={preferences.notifications.resourceUpdates}
          onChange={(value) => patch('notifications', 'resourceUpdates', value)}
        />
      </PreferenceGroup>

      <PreferenceGroup
        icon={Video}
        title="Live class defaults"
        detail="Starting choices for preflight. You can still change them before joining."
      >
        <PreferenceRow
          title="Microphone on"
          detail="Begin preflight with your microphone enabled."
          checked={preferences.live.microphoneOn}
          onChange={(value) => patch('live', 'microphoneOn', value)}
        />
        <PreferenceRow
          title="Camera on"
          detail="Begin preflight with camera enabled. Camera remains optional."
          checked={preferences.live.cameraOn}
          onChange={(value) => patch('live', 'cameraOn', value)}
        />
        <PreferenceRow
          title="Automatic low-bandwidth mode"
          detail="Reduce video quality before audio or teaching material."
          checked={preferences.live.lowBandwidthAuto}
          onChange={(value) => patch('live', 'lowBandwidthAuto', value)}
        />
      </PreferenceGroup>

      <PreferenceGroup
        icon={Download}
        title="Data & accessibility"
        detail="Control offline updates and interface movement."
      >
        <PreferenceRow
          title="Ask before updating offline files"
          detail="Avoid unexpected data use when a newer resource is available."
          checked={preferences.downloads.askBeforeUpdates}
          onChange={(value) => patch('downloads', 'askBeforeUpdates', value)}
        />
        <PreferenceRow
          title="Reduce motion"
          detail="Keep state changes immediate and remove most interface movement."
          checked={preferences.accessibility.reducedMotion}
          onChange={(value) => patch('accessibility', 'reducedMotion', value)}
        />
      </PreferenceGroup>
      </div>
    </div>
  )
}

function LanguageSettings({ role }) {
  const { t } = useLocale(role)
  const initial = useMemo(() => getLocaleSettings(role), [role])
  const [locale, setLocale] = useState(initial)
  const [message, setMessage] = useState('')
  const preview = formatLocalePreview(locale)

  function patch(key, value) {
    setLocale((current) => ({ ...current, [key]: value }))
    setMessage('')
  }

  function apply() {
    saveLocaleSettings(role, locale)
    setMessage(locale.language === 'ne' ? 'यो ब्राउजरमा भाषा सेटिङ सुरक्षित भयो।' : 'Language preferences saved in this browser.')
  }

  return (
    <div className={locale.language === 'ne' ? 'font-devanagari' : ''}>
      <SaveBanner message={message} />

      <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand">
            <Languages size={16.5} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div>
            <h2 className="ui-panel-title text-ink">{t('settings.language')}</h2>
            <p className="mt-1 ui-body-sm text-muted">
              {t('settings.languageHelp')}
            </p>
          </div>
        </div>

        <fieldset className="mt-5">
          <legend className="ui-field-label">{t('settings.languageChoice')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              ['en', 'English', t('settings.englishDetail')],
              ['ne', 'नेपाली', t('settings.nepaliDetail')],
            ].map(([id, title, detail]) => (
              <button
                key={id}
                type="button"
                onClick={() => patch('language', id)}
                aria-pressed={locale.language === id}
                className={
                  'focus-ring rounded-row border p-3.5 text-left transition-colors ' +
                  (locale.language === id
                    ? 'border-brand bg-brand-soft'
                    : 'border-line bg-white hover:bg-subtle')
                }
              >
                <span className="block ui-label text-ink">{title}</span>
                <span className="mt-0.5 block ui-meta text-muted">{detail}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <p role="note" className="mt-3 rounded-control border border-line bg-subtle px-3.5 py-3 ui-body-sm text-muted">
          {t('settings.translationNotice')}
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="ui-field-label">{t('settings.timeFormat')}</span>
            <select
              value={locale.timeFormat}
              onChange={(event) => patch('timeFormat', event.target.value)}
              className="ui-control ui-control-md focus-ring w-full"
            >
              <option value="12">{t('settings.hour12')} · 6:00 PM</option>
              <option value="24">{t('settings.hour24')} · 18:00</option>
            </select>
          </label>

          <label className="block">
            <span className="ui-field-label">{t('settings.numerals')}</span>
            <select
              value={locale.numerals}
              onChange={(event) => patch('numerals', event.target.value)}
              className="ui-control ui-control-md focus-ring w-full"
            >
              <option value="latin">{t('settings.latin')} · 123</option>
              <option value="deva">{t('settings.devanagari')} · १२३</option>
            </select>
          </label>
        </div>

        <div className="mt-5 rounded-row border border-line bg-[#F8FAFD] p-3.5">
          <p className="ui-label text-muted">{t('settings.preview')}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {[
              [t('settings.date'), preview.date],
              [t('settings.classTime'), preview.time],
              [t('settings.students'), preview.students],
            ].map(([label, value]) => (
              <div key={label} className="rounded-control bg-surface p-3">
                <p className="ui-meta text-muted">{label}</p>
                <p className="mt-1 ui-label text-ink">{value}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="mt-3 ui-meta text-muted">
          {t('settings.localeNote')}
        </p>

        <div className="mt-5 flex justify-end border-t border-line pt-4">
          <button
            type="button"
            onClick={apply}
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
          >
            <Check size={14} strokeWidth={2} aria-hidden="true" />
            {t('settings.applyLanguage')}
          </button>
        </div>
      </section>
    </div>
  )
}

function SettingsPage({ role = 'account', section = 'profile' }) {
  return (
    <SettingsShell role={role}>
      {section === 'security' ? (
        <SecuritySettings />
      ) : section === 'preferences' ? (
        <PreferencesSettings role={role} />
      ) : section === 'language' ? (
        <LanguageSettings role={role} />
      ) : (
        <ProfileSettings role={role} />
      )}
    </SettingsShell>
  )
}

export default SettingsPage
