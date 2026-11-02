// English-only interface copy. Classroom labels retain stable keys.
const messages = {
  en: {
    'nav.home': 'Home',
    'nav.classes': 'Classes',
    'nav.library': 'Library',
    'nav.materials': 'Materials',
    'nav.settings': 'Settings',
    'nav.tasks': 'Tasks',
    'nav.downloads': 'Downloads',
    'utility.search': 'Search',
    'utility.notifications': 'Notifications',
    'role.account': 'Kakshya account',
    'role.teacher': 'Teacher',
    'role.student': 'Student',
    'settings.title': 'Settings',
    'settings.subtitle': 'Manage your account, security, and preferences.',
    'settings.profile': 'Profile & Account',
    'settings.preferences': 'Preferences',
    'settings.saveChanges': 'Save changes',
    'settings.savePreferences': 'Save preferences',
  },
}

export function translate(_language, key, params = {}) {
  const template = messages.en[key] || ''
  return Object.entries(params).reduce(
    (value, [name, replacement]) => value.replaceAll('{' + name + '}', String(replacement)),
    template,
  )
}

export function formatAppDateLabel(dateLabel) {
  const parsed = new Date(dateLabel)
  if (Number.isNaN(parsed.getTime())) return dateLabel
  return new Intl.DateTimeFormat('en-NP-u-nu-latn', {
    weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
  }).format(parsed)
}

const translateEnglish = (key, params) => translate('en', key, params)

// The language switcher is retired. Return a stable translator for callers.
export function useLocale() {
  return { language: 'en', t: translateEnglish }
}
