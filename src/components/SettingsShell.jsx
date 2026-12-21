import {
  KeyRound,
  SlidersHorizontal,
  UserRound,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import WorkspaceShell from './WorkspaceShell'
import { useLocale } from '../lib/localization'

const settingsNav = [
  { id: 'profile', icon: UserRound, labelKey: 'settings.profile' },
  { id: 'security', icon: KeyRound, label: 'Security' },
  { id: 'preferences', icon: SlidersHorizontal, labelKey: 'settings.preferences' },
]

function SettingsShell({ children }) {
  const { t } = useLocale('account')

  return (
    <WorkspaceShell label="Settings">
      <div>
        <div className="app-page-enter ui-container-standard ui-page">
          <div>
            <h1 className="ui-page-title text-ink">{t('settings.title')}</h1>
            <p className="mt-1 max-w-[620px] ui-body text-muted">{t('settings.subtitle')}</p>
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-[190px_minmax(0,780px)] lg:items-start">
            <nav
              aria-label="Settings navigation"
              className="grid grid-cols-3 gap-1 rounded-row border border-line bg-surface p-1 shadow-panel lg:sticky lg:top-[84px] lg:grid-cols-1"
            >
              {settingsNav.map(({ id, icon: Icon, labelKey, label }) => (
                <NavLink
                  key={id}
                  to={'/settings/' + id}
                  className={({ isActive }) =>
                    [
                      'focus-ring flex min-h-11 min-w-0 flex-col items-center justify-start gap-1 rounded-lg px-1 py-2 text-center text-[12px] font-semibold sm:flex-row sm:justify-center sm:gap-2 sm:px-3 sm:text-[14px] lg:justify-start',
                      isActive ? 'bg-brand-soft text-brand' : 'text-[#42516A] hover:bg-subtle hover:text-ink',
                    ].join(' ')
                  }
                >
                  <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                  <span>{label || t(labelKey)}</span>
                </NavLink>
              ))}
            </nav>

            <div className="min-w-0">{children}</div>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default SettingsShell
