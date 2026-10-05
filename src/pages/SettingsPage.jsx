import { useMemo, useState } from 'react'
import {
  BellRing,
  Check,
  CircleAlert,
  Download,
  Eye,
  Languages,
  Mic,
  MonitorSmartphone,
  Save,
  ShieldCheck,
  Video,
} from 'lucide-react'
import SettingsShell from '../components/SettingsShell'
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
      className={'focus-ring relative h-7 w-12 shrink-0 rounded-full transition-colors ' + (checked ? 'bg-success' : 'bg-[#D0D5DD]')}
    >
      <span className={'absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-all ' + (checked ? 'left-6' : 'left-1')} />
    </button>
  )
}

function SettingRow({ icon: Icon, title, detail, control }) {
  return (
    <div className="flex min-h-[64px] items-center gap-3 border-b border-line py-3 last:border-b-0">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
        <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10.5px] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[10.5px] leading-[14px] text-muted">{detail}</p>
      </div>
      {control}
    </div>
  )
}

function SaveBanner({ message }) {
  if (!message) return null
  return (
    <div role="status" className="mb-3 flex items-center gap-2 rounded-control border border-success/20 bg-success-soft px-3 py-2.5 text-[10.5px] font-medium text-success-strong">
      <Check size={14} strokeWidth={2} aria-hidden="true" />
      {message}
    </div>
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

  function save(event) {
    event.preventDefault()
    if (!name.trim()) return

    saveProfile(role, {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      institution: institution.trim(),
    })
    setMessage('Profile changes saved on this device.')
  }

  return (
    <form onSubmit={save}>
      <SaveBanner message={message} />

      <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
        <div>
          <h2 className="text-[14px] font-semibold text-ink">{t('settings.profile')}</h2>
          <p className="mt-1 text-[10.5px] leading-[15px] text-muted">
            {role === 'account'
              ? 'This is the identity attached to your Kakshya account across the classes you join or teach.'
              : role === 'student'
                ? 'Your class identity does not depend on having an email address.'
                : 'Keep the identity students see in classes and live sessions up to date.'}
          </p>
        </div>

        <div className="mt-4 grid gap-3">
          <div>
            <label htmlFor={role + '-profile-name'} className="mb-1.5 block text-[11px] font-semibold text-ink">Name</label>
            <input
              id={role + '-profile-name'}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="focus-ring h-10 w-full rounded-control border border-line px-3 text-[10.5px] outline-none"
              required
            />
          </div>

          <div>
            <label htmlFor={role + '-profile-email'} className="mb-1.5 block text-[11px] font-semibold text-ink">
              Email <span className="font-normal text-muted">{role === 'student' || role === 'account' ? '(optional for provisioned accounts)' : ''}</span>
            </label>
            <input
              id={role + '-profile-email'}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={role === 'student' || role === 'account' ? 'Optional contact email' : 'you@example.com'}
              className="focus-ring h-10 w-full rounded-control border border-line px-3 text-[10.5px] outline-none placeholder:text-muted"
            />
          </div>

          <div>
            <label htmlFor={role + '-profile-phone'} className="mb-1.5 block text-[11px] font-semibold text-ink">Phone <span className="font-normal text-muted">(optional)</span></label>
            <input
              id={role + '-profile-phone'}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="e.g. +977 98XXXXXXXX"
              className="focus-ring h-10 w-full rounded-control border border-line px-3 text-[10.5px] outline-none placeholder:text-muted"
            />
          </div>

          {role === 'teacher' ? (
            <div>
              <label htmlFor="teacher-profile-institution" className="mb-1.5 block text-[11px] font-semibold text-ink">Institution <span className="font-normal text-muted">(optional)</span></label>
              <input
                id="teacher-profile-institution"
                value={institution}
                onChange={(event) => setInstitution(event.target.value)}
                placeholder="College, tuition center or leave blank"
                className="focus-ring h-10 w-full rounded-control border border-line px-3 text-[10.5px] outline-none placeholder:text-muted"
              />
            </div>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={!name.trim()}
          className="focus-ring mt-4 inline-flex h-10 items-center gap-2 rounded-control bg-brand px-4 text-[10.5px] font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-[#E4E7EC] disabled:text-muted"
        >
          <Save size={14} strokeWidth={1.9} aria-hidden="true" />
          {t('settings.saveChanges')}
        </button>
      </section>

      <section className="mt-3 rounded-panel border border-line bg-surface p-4 shadow-panel">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-attention-soft text-attention">
            <ShieldCheck size={16} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[11px] font-semibold text-ink">Account & session</h2>
            <p className="mt-1 text-[10.5px] leading-[14px] text-muted">This browser is the current prototype session.</p>

            {email ? (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-attention-soft px-2 py-1 text-[10.5px] font-semibold text-attention-strong">
                <CircleAlert size={11.5} strokeWidth={1.8} aria-hidden="true" />
                Email verification required
              </div>
            ) : role === 'student' ? (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2 py-1 text-[10.5px] font-semibold text-brand">
                Email not required for class access
              </div>
            ) : null}

            <p className="mt-3 text-[10.5px] leading-[14px] text-muted">
              Password changes, session revocation and account deletion need the real authentication service before they can be safely enabled.
            </p>
          </div>
        </div>
      </section>
    </form>
  )
}

function PreferencesSettings({ role }) {
  const { t } = useLocale(role)
  const initial = useMemo(() => getPreferences(role), [role])
  const [preferences, setPreferences] = useState(initial)
  const [message, setMessage] = useState('')

  function patch(group, key, value) {
    setPreferences((current) => ({
      ...current,
      [group]: {
        ...current[group],
        [key]: value,
      },
    }))
  }

  function save() {
    savePreferences(role, preferences)
    setMessage('Preferences saved and applied.')
  }

  return (
    <div>
      <SaveBanner message={message} />

      <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
        <h2 className="text-[14px] font-semibold text-ink">{t('settings.preferences')}</h2>
        <p className="mt-1 text-[10.5px] leading-[15px] text-muted">Defaults are grouped by what they change in your teaching or learning flow.</p>

        <div className="mt-4">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted">Stay informed</p>
          <div className="mt-1">
            <SettingRow
              icon={BellRing}
              title="Class reminders"
              detail="Show reminders for upcoming and live classes."
              control={<Toggle checked={preferences.notifications.classReminders} onChange={(value) => patch('notifications', 'classReminders', value)} label="Class reminders" />}
            />
            <SettingRow
              icon={BellRing}
              title="Assignment updates"
              detail={role === 'teacher' ? 'Notify when submissions arrive or due dates need attention.' : 'Notify when assignments are created, changed or nearly due.'}
              control={<Toggle checked={preferences.notifications.assignmentUpdates} onChange={(value) => patch('notifications', 'assignmentUpdates', value)} label="Assignment updates" />}
            />
            <SettingRow
              icon={BellRing}
              title="Resource updates"
              detail="Notify when shared teaching material changes."
              control={<Toggle checked={preferences.notifications.resourceUpdates} onChange={(value) => patch('notifications', 'resourceUpdates', value)} label="Resource updates" />}
            />
          </div>
        </div>

        <div className="mt-5">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted">{role === 'teacher' ? 'Start teaching' : 'Join live class'}</p>
          <div className="mt-1">
            <SettingRow
              icon={Mic}
              title="Microphone on by default"
              detail="You can always change this in preflight before joining."
              control={<Toggle checked={preferences.live.microphoneOn} onChange={(value) => patch('live', 'microphoneOn', value)} label="Microphone on by default" />}
            />
            <SettingRow
              icon={Video}
              title="Camera on by default"
              detail={role === 'student' ? 'Camera remains optional in live classes.' : 'Video stays secondary to teaching material.'}
              control={<Toggle checked={preferences.live.cameraOn} onChange={(value) => patch('live', 'cameraOn', value)} label="Camera on by default" />}
            />
            <SettingRow
              icon={MonitorSmartphone}
              title="Automatic low-bandwidth mode"
              detail="Reduce video quality first while keeping audio and teaching material usable."
              control={<Toggle checked={preferences.live.lowBandwidthAuto} onChange={(value) => patch('live', 'lowBandwidthAuto', value)} label="Automatic low-bandwidth mode" />}
            />
          </div>
        </div>

        <div className="mt-5">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted">Downloads & accessibility</p>
          <div className="mt-1">
            <SettingRow
              icon={Download}
              title="Ask before updating offline files"
              detail="Avoid unexpected data use when a newer resource version is available."
              control={<Toggle checked={preferences.downloads.askBeforeUpdates} onChange={(value) => patch('downloads', 'askBeforeUpdates', value)} label="Ask before updating offline files" />}
            />
            <SettingRow
              icon={Eye}
              title="Reduce motion"
              detail="Remove most movement and keep state changes immediate."
              control={<Toggle checked={preferences.accessibility.reducedMotion} onChange={(value) => patch('accessibility', 'reducedMotion', value)} label="Reduce motion" />}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={save}
          className="focus-ring mt-4 inline-flex h-10 items-center gap-2 rounded-control bg-brand px-4 text-[10.5px] font-semibold text-white hover:bg-brand-strong"
        >
          <Save size={14} strokeWidth={1.9} aria-hidden="true" />
          {t('settings.savePreferences')}
        </button>
      </section>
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
  }

  function apply() {
    saveLocaleSettings(role, locale)
    setMessage(locale.language === 'ne' ? 'भाषा र क्षेत्रीय ढाँचा लागू गरियो।' : 'Language and locale preferences applied.')
  }

  return (
    <div className={locale.language === 'ne' ? 'font-devanagari' : ''}>
      <SaveBanner message={message} />

      <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
            <Languages size={16} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[14px] font-semibold text-ink">{t('settings.language')}</h2>
            <p className="mt-1 text-[10.5px] leading-[15px] text-muted">Choose interface language and how dates, times and numerals should appear.</p>
          </div>
        </div>

        <fieldset className="mt-4">
          <legend className="text-[11px] font-semibold text-ink">Interface language</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {[
              ['en', 'English', 'English interface'],
              ['ne', 'नेपाली', 'नेपाली इन्टरफेस'],
            ].map(([id, title, detail]) => (
              <button
                key={id}
                type="button"
                onClick={() => patch('language', id)}
                aria-pressed={locale.language === id}
                className={
                  'focus-ring rounded-row border p-3 text-left ' +
                  (locale.language === id ? 'border-brand bg-brand-soft' : 'border-line hover:bg-subtle')
                }
              >
                <span className="block text-[11px] font-semibold text-ink">{title}</span>
                <span className="mt-0.5 block text-[10.5px] text-muted">{detail}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={role + '-time-format'} className="mb-1.5 block text-[11px] font-semibold text-ink">Time format</label>
            <select
              id={role + '-time-format'}
              value={locale.timeFormat}
              onChange={(event) => patch('timeFormat', event.target.value)}
              className="focus-ring h-10 w-full rounded-control border border-line bg-surface px-3 text-[11px] text-ink outline-none"
            >
              <option value="12">12-hour · 6:00 PM</option>
              <option value="24">24-hour · 18:00</option>
            </select>
          </div>

          <div>
            <label htmlFor={role + '-numerals'} className="mb-1.5 block text-[11px] font-semibold text-ink">Numerals</label>
            <select
              id={role + '-numerals'}
              value={locale.numerals}
              onChange={(event) => patch('numerals', event.target.value)}
              className="focus-ring h-10 w-full rounded-control border border-line bg-surface px-3 text-[11px] text-ink outline-none"
            >
              <option value="latin">Latin · 123</option>
              <option value="deva">Devanagari · १२३</option>
            </select>
          </div>
        </div>

        <div className="mt-4 rounded-row border border-line bg-[#F8FAFD] p-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-muted">Preview</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <div className="rounded-control bg-surface p-2.5">
              <p className="text-[10.5px] text-muted">Date</p>
              <p className="mt-1 text-[11px] font-semibold text-ink">{preview.date}</p>
            </div>
            <div className="rounded-control bg-surface p-2.5">
              <p className="text-[10.5px] text-muted">Class time</p>
              <p className="mt-1 text-[11px] font-semibold text-ink">{preview.time}</p>
            </div>
            <div className="rounded-control bg-surface p-2.5">
              <p className="text-[10.5px] text-muted">Students</p>
              <p className="mt-1 text-[11px] font-semibold text-ink">{preview.students}</p>
            </div>
          </div>
        </div>

        <p className="mt-3 text-[10.5px] leading-[14px] text-muted">
          Class codes and verification codes keep unambiguous Latin characters. Bikram Sambat display is not enabled until the product calendar requirement is validated.
        </p>

        <button
          type="button"
          onClick={apply}
          className="focus-ring mt-4 inline-flex h-10 items-center gap-2 rounded-control bg-brand px-4 text-[10.5px] font-semibold text-white hover:bg-brand-strong"
        >
          <Check size={14} strokeWidth={2} aria-hidden="true" />
          {t('settings.applyLanguage')}
        </button>
      </section>
    </div>
  )
}

function SettingsPage({ role = 'account', section = 'profile' }) {
  return (
    <SettingsShell role={role}>
      {section === 'preferences' ? (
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
