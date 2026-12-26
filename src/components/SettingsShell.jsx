import { KeyRound, SlidersHorizontal, UserRound } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import WorkspaceShell from './WorkspaceShell'
import { useLocale } from '../lib/localization'
import '../pages/WorkspaceHome.css'
import '../styles/Settings.css'

const settingsNav = [
  { id: 'profile', icon: UserRound, label: 'Profile' },
  { id: 'security', icon: KeyRound, label: 'Security' },
  { id: 'preferences', icon: SlidersHorizontal, labelKey: 'settings.preferences' },
]

export default function SettingsShell({ children }) {
  const { t } = useLocale('account')
  return (
    <WorkspaceShell mode="home" hideClassShortcuts label="Settings">
      <div className="settings-page app-page-enter ui-container-standard ui-page">
        <h1 className="ui-page-title text-ink">{t('settings.title')}</h1>
        <nav aria-label="Settings navigation" className="settings-tabs border-line">
          {settingsNav.map(({ id, icon: Icon, labelKey, label }) => (
            <NavLink key={id} to={'/settings/' + id} className="text-muted">
              <Icon size={17} aria-hidden="true" />
              {label || t(labelKey)}
            </NavLink>
          ))}
        </nav>
        {children}
      </div>
    </WorkspaceShell>
  )
}
