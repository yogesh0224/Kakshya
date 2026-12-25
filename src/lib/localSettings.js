const STORAGE_KEY = 'kakshya:user-settings:v1'
const EVENT_NAME = 'kakshya:settings-changed'
const AUTH_SESSION_KEY = 'kakshya:auth-session:v2'
let memoryProfile = null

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
  },
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function mergeSettings(role, saved) {
  const base = clone(defaults[role] || defaults.account)
  if (!saved || typeof saved !== 'object') return base

  const { locale: _retiredLocale, ...savedWithoutLocale } = saved
  return {
    ...base,
    ...savedWithoutLocale,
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
  }
}

// Only explicitly supported boolean device preferences may persist.
// Old versions wrote full account profiles; scrub every scope, not just
// the signed-in account. No lesson drafts or unrelated keys are touched.
function preferenceOnly(value) {
  const preferences = {}
  for (const [group, fields] of Object.entries(defaults.account.preferences)) {
    const selected = {}
    for (const key of Object.keys(fields)) {
      const candidate = value?.preferences?.[group]?.[key]
      if (typeof candidate === 'boolean') selected[key] = candidate
    }
    if (Object.keys(selected).length) preferences[group] = selected
  }
  return { preferences }
}

function readStore() {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    const clean = Object.fromEntries(Object.entries(parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {})
      .filter(([scope]) => /^(account(?::[A-Za-z0-9_-]{1,128})?|teacher|student)$/.test(scope))
      .map(([scope, value]) => [scope, preferenceOnly(value)]))
    const encoded = JSON.stringify(clean)
    if (encoded !== raw) {
      try { window.localStorage.setItem(STORAGE_KEY, encoded) } catch { /* retry at next read */ }
    }
    return clean
  } catch {
    try { window.localStorage.removeItem(STORAGE_KEY) } catch { /* blocked storage */ }
    return {}
  }
}

// Clean legacy profile data even when the visitor has not signed in.
readStore()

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
  const next = { ...store, [scope]: preferenceOnly(value) }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { role, scope } }))
  return value
}

export function getUserSettings(role = 'account') {
  const scope = settingsScope(role)
  const settings = mergeSettings(role, readStore()[scope])
  if (memoryProfile?.scope === scope) settings.profile = { ...settings.profile, ...memoryProfile.profile }
  return settings
}

export function getUserProfile(role = 'account') {
  return getUserSettings(role).profile
}

export function getPreferences(role = 'account') {
  return getUserSettings(role).preferences
}

// Compatibility for older date views: English with Latin numerals only.
export function getLocaleSettings() {
  return { language: 'en', timeFormat: '12', numerals: 'latin' }
}

export function clearPrivateProfile() {
  memoryProfile = null
  readStore()
}

export function saveProfile(role, profilePatch) {
  const current = getUserSettings(role).profile
  const profile = { ...current }
  for (const key of Object.keys(defaults.account.profile)) {
    if (Object.prototype.hasOwnProperty.call(profilePatch, key)) profile[key] = profilePatch[key]
  }
  const scope = settingsScope(role)
  memoryProfile = { scope, profile }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { role, scope } }))
  }
  return profile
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

export function applyDocumentSettings(role = 'account') {
  if (typeof document === 'undefined') return
  const settings = getUserSettings(role)
  document.documentElement.lang = 'en'
  document.documentElement.dataset.reducedMotion = settings.preferences.accessibility.reducedMotion ? 'true' : 'false'
  document.documentElement.dataset.numerals = 'latin'
}

export function subscribeToSettingsChanges(listener) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, listener)
  return () => window.removeEventListener(EVENT_NAME, listener)
}
