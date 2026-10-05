import {
  Languages,
  SlidersHorizontal,
  UserRound,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import WorkspaceShell from './WorkspaceShell'
import { useLocale } from '../lib/localization'

const settingsNav = [
  { id: 'profile', icon: UserRound, labelKey: 'settings.profile' },
  { id: 'preferences', icon: SlidersHorizontal, labelKey: 'settings.preferences' },
  { id: 'language', icon: Languages, labelKey: 'settings.language' },
]

function SettingsShell({ children }) {
  const { language, t } = useLocale('account')

  return (
    <WorkspaceShell>
      <div className={language === 'ne' ? 'font-devanagari' : ''}>
        <div className="app-page-enter ui-container-standard ui-page">
          <div>
            <p className="text-[12px] font-medium text-muted">Kakshya account</p>
            <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.035em] text-ink sm:text-[30px]">
              {t('settings.title')}
            </h1>
            <p className="mt-1 max-w-[620px] text-[13px] leading-5 text-muted">{t('settings.subtitle')}</p>
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-[220px_minmax(0,760px)] lg:items-start">
            <nav
              aria-label="Settings navigation"
              className="flex gap-1 overflow-x-auto rounded-row border border-line bg-surface p-1 shadow-panel lg:sticky lg:top-[84px] lg:flex-col lg:overflow-visible"
            >
              {settingsNav.map(({ id, icon: Icon, labelKey }) => (
                <NavLink
                  key={id}
                  to={'/settings/' + id}
                  className={({ isActive }) =>
                    [
                      'focus-ring flex h-11 shrink-0 items-center gap-2.5 rounded-[8px] px-3 text-[12px] font-semibold',
                      isActive ? 'bg-brand-soft text-brand' : 'text-[#42516A] hover:bg-subtle hover:text-ink',
                    ].join(' ')
                  }
                >
                  <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                  <span>{t(labelKey)}</span>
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
