const STORAGE_KEY = 'kakshya:user-settings:v1'
const EVENT_NAME = 'kakshya:settings-changed'
const AUTH_SESSION_KEY = 'kakshya:auth-session:v2'

const defaults = {
  account: {
    profile: {
      name: 'Kakshya User',
      email: '',
      phone: '',
      institution: '',
      emailVerified: false,
    },
    preferences: {
      notifications: {
        classReminders: true,
        assignmentUpdates: true,
        resourceUpdates: true,
      },
      live: {
        microphoneOn: true,
        cameraOn: false,
        lowBandwidthAuto: true,
      },
      downloads: {
        askBeforeUpdates: true,
      },
      accessibility: {
        reducedMotion: false,
      },
    },
    locale: {
      language: 'en',
      timeFormat: '12',
      numerals: 'latin',
    },
  },
  teacher: {
    profile: {
      name: 'Suresh Adhikari',
      email: 'suresh@example.com',
      phone: '',
      institution: '',
      emailVerified: false,
    },
    preferences: {
      notifications: {
        classReminders: true,
        assignmentUpdates: true,
        resourceUpdates: true,
      },
      live: {
        microphoneOn: true,
        cameraOn: true,
        lowBandwidthAuto: true,
      },
      downloads: {
        askBeforeUpdates: true,
      },
      accessibility: {
        reducedMotion: false,
      },
    },
    locale: {
      language: 'en',
      timeFormat: '12',
      numerals: 'latin',
    },
  },
  student: {
    profile: {
      name: 'Aarav Shrestha',
      email: '',
      phone: '',
      institution: '',
      emailVerified: false,
    },
    preferences: {
      notifications: {
        classReminders: true,
        assignmentUpdates: true,
        resourceUpdates: true,
      },
      live: {
        microphoneOn: true,
        cameraOn: false,
        lowBandwidthAuto: true,
      },
      downloads: {
        askBeforeUpdates: true,
      },
      accessibility: {
        reducedMotion: false,
      },
    },
    locale: {
      language: 'en',
      timeFormat: '12',
      numerals: 'latin',
    },
  },
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function mergeSettings(role, saved) {
  const base = clone(defaults[role] || defaults.account)
  if (!saved || typeof saved !== 'object') return base

  return {
    ...base,
    ...saved,
    profile: { ...base.profile, ...(saved.profile || {}) },
    preferences: {
      ...base.preferences,
      ...(saved.preferences || {}),
      notifications: {
        ...base.preferences.notifications,
        ...(saved.preferences?.notifications || {}),
      },
      live: {
        ...base.preferences.live,
        ...(saved.preferences?.live || {}),
      },
      downloads: {
        ...base.preferences.downloads,
        ...(saved.preferences?.downloads || {}),
      },
      accessibility: {
        ...base.preferences.accessibility,
        ...(saved.preferences?.accessibility || {}),
      },
    },
    locale: { ...base.locale, ...(saved.locale || {}) },
  }
}

function readStore() {
  if (typeof window === 'undefined') return {}

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function settingsScope(role) {
  if (role !== 'account' || typeof window === 'undefined') return role

  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_KEY)
    const session = raw ? JSON.parse(raw) : null
    return session?.userId ? 'account:' + session.userId : 'account:anonymous'
  } catch {
    return 'account:anonymous'
  }
}

function writeRole(role, value) {
  if (typeof window === 'undefined') return value
  const store = readStore()
  const scope = settingsScope(role)
  const next = { ...store, [scope]: value }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { role, scope } }))
  return value
}

export function getUserSettings(role = 'account') {
  return mergeSettings(role, readStore()[settingsScope(role)])
}

export function getUserProfile(role = 'account') {
  return getUserSettings(role).profile
}

export function getPreferences(role = 'account') {
  return getUserSettings(role).preferences
}

export function getLocaleSettings(role = 'account') {
  return getUserSettings(role).locale
}

export function saveProfile(role, profilePatch) {
  const current = getUserSettings(role)
  const next = {
    ...current,
    profile: {
      ...current.profile,
      ...profilePatch,
    },
  }
  return writeRole(role, next).profile
}

export function savePreferences(role, preferencesPatch) {
  const current = getUserSettings(role)
  const next = {
    ...current,
    preferences: {
      ...current.preferences,
      ...preferencesPatch,
      notifications: {
        ...current.preferences.notifications,
        ...(preferencesPatch.notifications || {}),
      },
      live: {
        ...current.preferences.live,
        ...(preferencesPatch.live || {}),
      },
      downloads: {
        ...current.preferences.downloads,
        ...(preferencesPatch.downloads || {}),
      },
      accessibility: {
        ...current.preferences.accessibility,
        ...(preferencesPatch.accessibility || {}),
      },
    },
  }
  writeRole(role, next)
  applyDocumentSettings(role)
  return next.preferences
}

export function saveLocaleSettings(role, localePatch) {
  const current = getUserSettings(role)
  const next = {
    ...current,
    locale: {
      ...current.locale,
      ...localePatch,
    },
  }
  writeRole(role, next)
  applyDocumentSettings(role)
  return next.locale
}

export function applyDocumentSettings(role = 'account') {
  if (typeof document === 'undefined') return
  const settings = getUserSettings(role)
  document.documentElement.lang = settings.locale.language === 'ne' ? 'ne' : 'en'
  document.documentElement.dataset.reducedMotion = settings.preferences.accessibility.reducedMotion ? 'true' : 'false'
  document.documentElement.dataset.numerals = settings.locale.numerals
}

export function subscribeToSettingsChanges(listener) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, listener)
  return () => window.removeEventListener(EVENT_NAME, listener)
}
