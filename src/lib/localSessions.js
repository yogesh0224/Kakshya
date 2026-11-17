import { buildTeachingContextSnapshot, resolveTeachingContextSnapshot } from './classMemoryContext'
import { getAuthSession } from './localAuth'

const STORAGE_KEY = 'kakshya:class-sessions:v1'
const DRAFT_STORAGE_KEY = 'kakshya:class-memory-drafts:v1'
const SERVER_MEMORY_STORAGE_KEY = 'kakshya:server-class-memories:v1'
const MEMORY_EVENT_NAME = 'kakshya:class-memories-changed'

const demoMemory = {
  'dbms-tuition': [
    {
      id: 'memory-demo-dbms-2026-10-03',
      classId: 'dbms-tuition',
      memoryVersion: 2,
      topic: 'Normalization',
      teacherName: 'Suresh Adhikari',
      endedAt: '2026-10-03T13:05:00.000Z',
      durationSeconds: 3300,
      participantCount: 18,
      resourcesUsed: 2,
      usedResourceIds: ['dbms-notes', 'normalization-slides'],
      lastResourceId: 'normalization-slides',
      lastResourceName: 'Normalization Slides.pptx',
      lastPosition: 14,
      resourcePositions: {
        'dbms-notes': 14,
        'normalization-slides': 14,
      },
      annotationCount: 7,
      teachingTrace: [
        {
          id: 'trace-demo-notes',
          kind: 'resource',
          resourceId: 'dbms-notes',
          resourceName: 'DBMS Notes (Units 1–3).pdf',
          resourceKind: 'pdf',
          page: 14,
          atSeconds: 420,
        },
        {
          id: 'trace-demo-board',
          kind: 'whiteboard',
          boardId: 'board-1',
          boardName: 'Whiteboard 1',
          atSeconds: 1120,
        },
        {
          id: 'trace-demo-slides',
          kind: 'resource',
          resourceId: 'normalization-slides',
          resourceName: 'Normalization Slides.pptx',
          resourceKind: 'slides',
          page: 14,
          atSeconds: 2060,
        },
      ],
      resourceArtifacts: [
        {
          resourceId: 'dbms-notes',
          resourceName: 'DBMS Notes (Units 1–3).pdf',
          resourceKind: 'pdf',
          page: 14,
          contextSnapshot: buildTeachingContextSnapshot(
            { id: 'dbms-notes', name: 'DBMS Notes (Units 1–3).pdf', kind: 'pdf' },
            14,
          ),
          strokes: [
            {
              id: 'demo-highlight-1',
              tool: 'highlight',
              points: [
                { x: 190, y: 315 },
                { x: 310, y: 318 },
                { x: 470, y: 320 },
                { x: 650, y: 322 },
              ],
            },
            {
              id: 'demo-pen-1',
              tool: 'pen',
              points: [
                { x: 235, y: 500 },
                { x: 295, y: 455 },
                { x: 360, y: 500 },
              ],
            },
          ],
        },
        {
          resourceId: 'normalization-slides',
          resourceName: 'Normalization Slides.pptx',
          resourceKind: 'slides',
          page: 14,
          contextSnapshot: buildTeachingContextSnapshot(
            { id: 'normalization-slides', name: 'Normalization Slides.pptx', kind: 'slides' },
            14,
          ),
          strokes: [
            {
              id: 'demo-highlight-2',
              tool: 'highlight',
              points: [
                { x: 555, y: 520 },
                { x: 650, y: 520 },
                { x: 760, y: 520 },
              ],
            },
          ],
        },
      ],
      whiteboards: [
        {
          id: 'board-1',
          name: 'Whiteboard 1',
          strokes: [
            {
              id: 'demo-board-1',
              tool: 'pen',
              points: [
                { x: 160, y: 260 },
                { x: 260, y: 260 },
                { x: 260, y: 360 },
                { x: 160, y: 360 },
                { x: 160, y: 260 },
              ],
            },
            {
              id: 'demo-board-2',
              tool: 'pen',
              points: [
                { x: 360, y: 310 },
                { x: 520, y: 310 },
              ],
            },
            {
              id: 'demo-board-3',
              tool: 'pen',
              points: [
                { x: 500, y: 285 },
                { x: 535, y: 310 },
                { x: 500, y: 335 },
              ],
            },
            {
              id: 'demo-board-4',
              tool: 'pen',
              points: [
                { x: 610, y: 260 },
                { x: 760, y: 260 },
                { x: 760, y: 360 },
                { x: 610, y: 360 },
                { x: 610, y: 260 },
              ],
            },
          ],
        },
      ],
    },
  ],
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

function writeStore(store) {
  if (typeof window === 'undefined') return false

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
    return true
  } catch {
    return false
  }
}

function readServerMemoryStore() {
  if (typeof window === 'undefined') return {}

  try {
    const raw = window.localStorage.getItem(SERVER_MEMORY_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeServerMemoryStore(store) {
  if (typeof window === 'undefined') return false

  try {
    window.localStorage.setItem(SERVER_MEMORY_STORAGE_KEY, JSON.stringify(store))
    window.dispatchEvent(new Event(MEMORY_EVENT_NAME))
    return true
  } catch {
    return false
  }
}

function readDraftStore() {
  if (typeof window === 'undefined') return {}

  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeDraftStore(store) {
  if (typeof window === 'undefined') return false

  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(store))
    return true
  } catch {
    return false
  }
}

function uniqueById(items) {
  const seen = new Set()
  return items.filter((item) => {
    if (!item?.id || seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

export function getClassSessions(classId) {
  const store = readStore()
  const sessions = store[classId]
  return Array.isArray(sessions) ? sessions : []
}

// Server-backed teaching drafts must not share a class-only key across
// teachers on a shared computer. Keep the legacy key as a read-only recovery
// fallback only when its recorded owner matches the verified Django session.
// These are still plaintext browser files; use the explicit privacy cleanup
// below before handing a public computer to another person.
const accountDraftKey = (classId, userId) =>
  'account:' + encodeURIComponent(userId) + ':' + encodeURIComponent(classId)

export function getClassMemoryDraft(classId) {
  if (!classId) return null
  const store = readDraftStore()
  const userId = getAuthSession()?.userId
  if (userId) {
    const owned = store[accountDraftKey(classId, userId)]
    if (owned) return String(owned.userId || '') === String(userId) ? owned : null
    const legacy = store[classId]
    return legacy?.userId && String(legacy.userId) === String(userId) ? legacy : null
  }
  // No verified identity: never surface a server account's saved handwriting.
  const legacy = store[classId]
  return legacy && !legacy.userId ? legacy : null
}

export function saveClassMemoryDraft(classId, draft) {
  if (!classId || !draft) return false
  const userId = getAuthSession()?.userId || ''
  if (draft.userId && String(draft.userId) !== String(userId)) return false
  const store = readDraftStore()
  const key = userId ? accountDraftKey(classId, userId) : classId
  store[key] = {
    ...draft,
    ...(userId ? { userId } : {}),
    classId,
    savedAt: new Date().toISOString(),
  }
  return writeDraftStore(store)
}

export function clearClassMemoryDraft(classId) {
  if (!classId) return false
  const store = readDraftStore()
  const userId = getAuthSession()?.userId
  if (userId) {
    delete store[accountDraftKey(classId, userId)]
    // Do not erase another teacher's old class-scoped checkpoint.
    if (String(store[classId]?.userId || '') === String(userId)) delete store[classId]
  } else if (!store[classId]?.userId) {
    delete store[classId]
  }
  return writeDraftStore(store)
}

export function clearAccountLocalTeachingCopies(userId) {
  // Destructive cleanup is deliberately user-triggered from Security Settings.
  // Never wipe another account's drafts or a lesson during ordinary logout.
  if (!userId || String(getAuthSession()?.userId || '') !== String(userId) ||
      typeof window === 'undefined') return { ok: false, removed: 0 }
  try {
    const store = readDraftStore()
    const prefix = 'account:' + encodeURIComponent(userId) + ':'
    let removed = 0
    for (const [key, draft] of Object.entries(store)) {
      if (key.startsWith(prefix) || String(draft?.userId || '') === String(userId)) {
        delete store[key]
        removed += 1
      }
    }
    return { ok: writeDraftStore(store), removed }
  } catch {
    return { ok: false, removed: 0 }
  }
}

export function getLatestClassSession(classId) {
  return getClassSessions(classId)[0] || null
}

export function saveClassSession(session) {
  if (!session?.classId) return session

  const store = readStore()
  const current = Array.isArray(store[session.classId]) ? store[session.classId] : []
  store[session.classId] = [session, ...current.filter((item) => item.id !== session.id)]
  const persisted = writeStore(store)
  return persisted ? session : null
}

export function replaceServerClassMemories(classId, memories = []) {
  if (!classId) return []
  const store = readServerMemoryStore()
  const normalized = uniqueById(
    (Array.isArray(memories) ? memories : []).filter((memory) => memory?.id),
  )
  writeServerMemoryStore({ ...store, [classId]: normalized })
  return normalized
}

export function upsertServerClassMemory(classId, memory) {
  if (!classId || !memory?.id) return memory || null
  const store = readServerMemoryStore()
  const current = Array.isArray(store[classId]) ? store[classId] : []
  const next = [memory, ...current.filter((item) => item.id !== memory.id)]
  writeServerMemoryStore({ ...store, [classId]: uniqueById(next) })
  return memory
}

export function getClassMemories(classId) {
  const serverStore = readServerMemoryStore()
  if (Object.prototype.hasOwnProperty.call(serverStore, classId)) {
    const serverMemories = Array.isArray(serverStore[classId]) ? serverStore[classId] : []
    return uniqueById(serverMemories).sort(
      (a, b) => new Date(b.endedAt || 0).getTime() - new Date(a.endedAt || 0).getTime(),
    )
  }

  const saved = getClassSessions(classId).filter((session) => session?.memoryVersion)
  const seeded = demoMemory[classId] || []

  return uniqueById([...saved, ...seeded]).sort(
    (a, b) => new Date(b.endedAt || 0).getTime() - new Date(a.endedAt || 0).getTime(),
  )
}

export function getLatestClassMemory(classId) {
  return getClassMemories(classId)[0] || null
}

export function getMemoryDisplayTitle(session, fallback = 'Class memory') {
  if (!session) return fallback

  const topic = String(session.topic || '').trim()
  if (topic) return topic

  const contextualTitle = (session.resourceArtifacts || [])
    .map((artifact) => resolveTeachingContextSnapshot(artifact)?.title)
    .find((title) => String(title || '').trim())

  return contextualTitle || fallback
}

// Saved session titles and resource filenames are untouched. This formats
// machine-style upload filenames only for clearer, readable lesson headings.
export function getReadableMemoryTitle(session, fallback = 'Class memory') {
  const source = getMemoryDisplayTitle(session, fallback)
  const looksLikeFilename = /\.(?:pptx|pdf|png|jpe?g|webp)$/i.test(source)
  if (!looksLikeFilename) return source
  const clean = source
    .replace(/\.(?:pptx|pdf|png|jpe?g|webp)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : fallback
}

export function getAdjacentClassMemories(classId, sessionId) {
  const memories = getClassMemories(classId)
  const index = memories.findIndex((session) => session.id === sessionId)

  if (index < 0) return { newer: null, older: null }

  return {
    newer: index > 0 ? memories[index - 1] : null,
    older: index < memories.length - 1 ? memories[index + 1] : null,
  }
}


export function getClassMemory(classId, sessionId) {
  return getClassMemories(classId).find((session) => session.id === sessionId) || null
}

export function findClassMemory(sessionId) {
  if (!sessionId) return null

  const serverStore = readServerMemoryStore()
  for (const memories of Object.values(serverStore)) {
    const match = Array.isArray(memories)
      ? memories.find((memory) => memory?.id === sessionId)
      : null
    if (match) return match
  }

  const store = readStore()
  for (const sessions of Object.values(store)) {
    const match = Array.isArray(sessions)
      ? sessions.find((session) => session?.memoryVersion && session.id === sessionId)
      : null
    if (match) return match
  }

  for (const sessions of Object.values(demoMemory)) {
    const match = sessions.find((session) => session.id === sessionId)
    if (match) return match
  }

  return null
}

export function getResourceMemoryVersions(classId, resourceId) {
  return getClassMemories(classId)
    .map((session) => {
      const matching = (session.resourceArtifacts || []).filter(
        (artifact) => artifact.resourceId === resourceId,
      )
      if (!matching.length) return null

      const byPage = new Map()
      matching.forEach((artifact) => byPage.set(Number(artifact.page || 1), artifact))
      const artifacts = [...byPage.values()].sort((a, b) => Number(a.page || 1) - Number(b.page || 1))
      return { session, artifacts }
    })
    .filter(Boolean)
}

export function getMemoryArtifactCount(session) {
  if (!session) return 0
  return (session.resourceArtifacts?.length || 0) + (session.whiteboards?.length || 0)
}

export function subscribeToClassMemories(callback) {
  if (typeof window === 'undefined' || typeof callback !== 'function') {
    return () => undefined
  }
  window.addEventListener(MEMORY_EVENT_NAME, callback)
  return () => window.removeEventListener(MEMORY_EVENT_NAME, callback)
}


export function getMemoryTraceItems(session) {
  if (!session?.teachingTrace?.length) return []
  return session.teachingTrace.filter((entry) => entry.kind !== 'screen')
}
