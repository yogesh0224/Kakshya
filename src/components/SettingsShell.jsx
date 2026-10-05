import {
  Languages,
  SlidersHorizontal,
  UserRound,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import AppShell from './AppShell'
import WorkspaceShell from './WorkspaceShell'
import StudentShell from './StudentShell'
import { studentExperience } from '../data/studentExperience'
import { teacherHome } from '../data/teacherHome'
import { useLocale } from '../lib/localization'

const settingsNav = [
  { id: 'profile', icon: UserRound, labelKey: 'settings.profile' },
  { id: 'preferences', icon: SlidersHorizontal, labelKey: 'settings.preferences' },
  { id: 'language', icon: Languages, labelKey: 'settings.language' },
]

function SettingsShell({ role = 'account', children }) {
  const { language, t } = useLocale(role)
  const base = role === 'student' ? '/student/settings' : '/settings'

  const content = (
    <div className={language === 'ne' ? 'font-devanagari' : ''}>
      <div className="mx-auto max-w-[1040px] px-4 pb-8 pt-5 sm:px-5 lg:px-7 lg:pt-7">
        <div>
          <p className="text-[10.5px] font-medium text-muted">
            {role === 'account' ? 'Kakshya account' : role === 'student' ? t('role.student') : t('role.teacher')}
          </p>
          <h1 className="mt-0.5 text-[26px] font-semibold tracking-[-0.035em] text-ink sm:text-[30px]">{t('settings.title')}</h1>
          <p className="mt-1 max-w-[620px] text-[11px] leading-5 text-muted">{t('settings.subtitle')}</p>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-[210px_minmax(0,720px)] lg:items-start">
          <nav
            aria-label="Settings navigation"
            className="flex gap-1 overflow-x-auto rounded-row border border-line bg-surface p-1 shadow-panel lg:sticky lg:top-[84px] lg:flex-col lg:overflow-visible"
          >
            {settingsNav.map(({ id, icon: Icon, labelKey }) => (
              <NavLink
                key={id}
                to={base + '/' + id}
                className={({ isActive }) =>
                  [
                    'focus-ring flex h-10 shrink-0 items-center gap-2 rounded-[8px] px-3 text-[10.5px] font-semibold',
                    isActive ? 'bg-brand-soft text-brand' : 'text-[#42516A] hover:bg-subtle hover:text-ink',
                  ].join(' ')
                }
              >
                <Icon size={15.5} strokeWidth={1.8} aria-hidden="true" />
                <span>{t(labelKey)}</span>
              </NavLink>
            ))}
          </nav>

          <div className="min-w-0">{children}</div>
        </div>
      </div>
    </div>
  )

  if (role === 'account') {
    return <WorkspaceShell>{content}</WorkspaceShell>
  }

  if (role === 'student') {
    return (
      <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
        {content}
      </StudentShell>
    )
  }

  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      {content}
    </AppShell>
  )
}

export default SettingsShell
