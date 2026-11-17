import { getAuthSession } from './localAuth'

// Teacher-only local emergency copy. Never POST this payload or silently
// merge it into Django: it may contain private pages and unsaved handwriting.
const STORAGE_PREFIX = 'kakshya:teaching-recovery-copy:v1:'
const TAB_ID_KEY = 'kakshya:teaching-recovery-tab:v1'

let fallbackTabId = ''

function tabIdentifier() {
  if (typeof window === 'undefined') return 'server-render'
  try {
    const prior = window.sessionStorage?.getItem(TAB_ID_KEY)
    if (prior) return prior
    const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : String(Date.now()) + '-' + Math.random().toString(36).slice(2)
    window.sessionStorage?.setItem(TAB_ID_KEY, id)
    if (!window.sessionStorage) fallbackTabId = fallbackTabId || id
    return window.sessionStorage ? id : fallbackTabId
  } catch {
    fallbackTabId = fallbackTabId || String(Date.now()) + '-' + Math.random().toString(36).slice(2)
    return fallbackTabId
  }
}

export function buildTeachingRecoveryCopy({
  classId, sessionId, userId, draft, reason = 'save-conflict', capturedAt = new Date().toISOString(),
}) {
  if (!classId || !sessionId || !userId || !draft || typeof draft !== 'object') return null
  if (String(draft.liveSessionId) !== String(sessionId)) return null
  return {
    kind: 'kakshya-in-person-teaching-recovery',
    version: 1,
    classId: String(classId),
    sessionId: String(sessionId),
    userId: String(userId),
    reason,
    capturedAt,
    // Preserve the exact local revision baselines and annotations. The copy
    // is an emergency export, not a server-confirmed lesson or an import file.
    draft: { ...draft, classId: String(classId) },
  }
}

function storageKey(copy, tabId) {
  return STORAGE_PREFIX + [
    copy.userId, copy.classId, copy.sessionId, tabId,
  ].map((part) => encodeURIComponent(part)).join(':')
}

export function saveTeachingRecoveryCopy(args, { tabId } = {}) {
  const copy = buildTeachingRecoveryCopy(args)
  if (!copy) return { ok: false, copy: null, error: 'No matching lesson draft is available.' }
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ok: false, copy, error: 'Local storage is not available; export this copy now.' }
  }
  try {
    window.localStorage.setItem(storageKey(copy, tabId || tabIdentifier()), JSON.stringify(copy))
    return { ok: true, copy }
  } catch {
    return { ok: false, copy, error: 'Browser storage is full or unavailable; download this copy now.' }
  }
}

export function listTeachingRecoveryCopies({ classId, sessionId, userId }) {
  if (!classId || !userId || typeof window === 'undefined' || !window.localStorage) return []
  try {
    const copies = []
    const store = window.localStorage
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i)
      if (!key?.startsWith(STORAGE_PREFIX)) continue
      let copy
      try { copy = JSON.parse(store.getItem(key)) } catch { continue }
      if (copy?.kind !== 'kakshya-in-person-teaching-recovery' ||
          copy.version !== 1 ||
          copy.classId !== String(classId) ||
          copy.userId !== String(userId) ||
          (sessionId && copy.sessionId !== String(sessionId)) ||
          copy.draft?.liveSessionId !== copy.sessionId) continue
      copies.push(copy)
    }
    return copies.sort((a, b) => String(b.capturedAt).localeCompare(String(a.capturedAt)))
  } catch {
    return []
  }
}

export function clearTeachingRecoveryCopiesForUser(userId) {
  // Explicit shared-device cleanup. Never run during automatic logout:
  // these files may contain the only surviving unsaved lesson ink.
  if (!userId || String(getAuthSession()?.userId || '') !== String(userId) ||
      typeof window === 'undefined' || !window.localStorage) {
    return { ok: false, removed: 0 }
  }
  try {
    const keys = []
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i)
      if (!key?.startsWith(STORAGE_PREFIX)) continue
      let copy
      try { copy = JSON.parse(window.localStorage.getItem(key)) } catch { continue }
      if (String(copy?.userId || '') === String(userId)) keys.push(key)
    }
    for (const key of keys) window.localStorage.removeItem(key)
    return { ok: true, removed: keys.length }
  } catch {
    return { ok: false, removed: 0 }
  }
}

export function summarizeTeachingRecoveryCopy(copy) {
  const draft = copy?.draft || {}
  const resources = new Map((draft.resources || []).map((item) => [String(item.id), item.name]))
  const boards = new Map((draft.boards || []).map((item) => [String(item.id), item.name]))
  const targets = []
  for (const [key, strokes] of Object.entries(draft.annotations || {})) {
    if (!Array.isArray(strokes) || !strokes.length) continue
    if (key.startsWith('whiteboard:')) {
      const id = key.slice('whiteboard:'.length)
      targets.push({ label: boards.get(id) || 'Whiteboard', strokes: strokes.length })
    } else {
      // UI checkpoints use "<uuid>:<page>"; imported/older snapshots may
      // retain the canonical "resource:<uuid>:<page>" target key.
      const normalized = key.startsWith('resource:') ? key.slice('resource:'.length) : key
      const separator = normalized.lastIndexOf(':')
      if (separator < 1) continue
      const id = normalized.slice(0, separator)
      const page = Number(normalized.slice(separator + 1))
      if (!Number.isInteger(page) || page < 1) continue
      targets.push({
        label: (resources.get(id) || 'Teaching material') + ' · page ' + page,
        strokes: strokes.length,
      })
    }
  }
  return { targets, strokeCount: targets.reduce((sum, target) => sum + target.strokes, 0) }
}

export function teachingRecoveryFilename(copy) {
  const timestamp = String(copy?.capturedAt || '').replace(/[^0-9]/g, '').slice(0, 14) || 'local'
  return 'kakshya-unsaved-teaching-' + timestamp + '.json'
}

export function downloadTeachingRecoveryCopy(copy) {
  if (!copy || typeof document === 'undefined' || typeof URL === 'undefined') return false
  try {
    const blob = new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = teachingRecoveryFilename(copy)
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    return true
  } catch {
    return false
  }
}
