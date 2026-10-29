// A target is one resource page (resource:<uuid>:<page>) or whiteboard
// (whiteboard:<uuid>). Django owns the canonical stroke document.
export function annotationTargetKey(target) {
  if (target?.kind === 'whiteboard') return 'whiteboard:' + String(target.boardId || '')
  if (target?.kind === 'resource') {
    return 'resource:' + String(target.resourceId || '') + ':' + Number(target.page || 1)
  }
  return ''
}

export function createAnnotationRevisionGuard() {
  let sessionId = ''
  let versions = new Map()
  let conflicted = false
  let serverDocuments = new Map()

  function hydrate(id, documents = []) {
    sessionId = String(id || '')
    versions = new Map()
    serverDocuments = new Map()
    conflicted = false
    if (!sessionId) return false
    for (const document of documents) {
      const key = String(document?.target_key || '')
      const version = document?.revision
      if (!key || !Number.isInteger(version) || version < 0) {
        sessionId = ''
        return false
      }
      versions.set(key, version)
      serverDocuments.set(key, document.strokes || [])
    }
    return true
  }

  function snapshot() {
    return Object.fromEntries(versions)
  }

  function recoveryPlan(checkpoint) {
    const pendingKeys = []
    const conflictedKeys = []
    if (!checkpoint) return { pendingKeys, conflictedKeys }

    for (const [localKey, strokes] of Object.entries(checkpoint.annotations || {})) {
      const key = localKey.startsWith('whiteboard:') || localKey.startsWith('resource:')
        ? localKey : 'resource:' + localKey
      const current = versions.get(key) || 0
      const baseline = checkpoint.annotationRevisions?.[key]
      const storedStrokes = serverDocuments.get(key) || []

      // A queued autosave may have landed *after* pagehide captured its
      // revision. Equal content needs no replay regardless of revision.
      // This avoids a false conflict and an unnecessary version increment.
      if (JSON.stringify(storedStrokes) === JSON.stringify(strokes)) continue

      // Different content must never be replayed if Django has advanced
      // beyond the checkpoint's acknowledged version.
      if (Number.isInteger(baseline) && baseline >= 0) {
        if (baseline === current) pendingKeys.push(localKey)
        else conflictedKeys.push(localKey)
      } else if (current === 0) {
        // An unversioned checkpoint can create a document that does not yet
        // exist, but cannot replace any existing nonempty server document.
        pendingKeys.push(localKey)
      } else {
        conflictedKeys.push(localKey)
      }
    }
    return { pendingKeys, conflictedKeys }
  }

  function canRecover(checkpoint) {
    return recoveryPlan(checkpoint).conflictedKeys.length === 0
  }

  function hasUnsavedAnnotations(annotations = {}) {
    return Object.entries(annotations).some(([localKey, strokes]) => {
      const key = localKey.startsWith('whiteboard:') || localKey.startsWith('resource:')
        ? localKey : 'resource:' + localKey
      return JSON.stringify(strokes || []) !== JSON.stringify(serverDocuments.get(key) || [])
    })
  }

  async function save(id, target, persist) {
    const key = annotationTargetKey(target)
    if (!key || !sessionId || sessionId !== String(id)) {
      return { ok: false, error: 'Annotation state is not ready. Reload the lesson safely.' }
    }
    if (conflicted) {
      return { ok: false, conflict: true, error: 'Another tab changed this lesson. Ink saves are paused.' }
    }
    const version = versions.get(key) || 0
    // The browser can schedule the same debounced ink PUT repeatedly while
    // editing its stage. A no-op must not consume a server revision or
    // turn another tab's harmless refresh into a handwriting conflict.
    if (JSON.stringify(target.strokes || []) === JSON.stringify(serverDocuments.get(key) || [])) {
      return { ok: true, unchanged: true, annotation: { revision: version } }
    }
    const result = await persist(sessionId, target, version)
    if (result?.ok) {
      const next = result.annotation?.revision
      if (!Number.isInteger(next) || next !== version + 1) {
        conflicted = true
        return { ok: false, conflict: true, error: 'Invalid annotation revision. Ink saves are paused.' }
      }
      versions.set(key, next)
      serverDocuments.set(key, target.strokes || [])
    } else if (result?.conflict) {
      conflicted = true
    }
    return result
  }

  return {
    hydrate,
    snapshot,
    canRecover,
    recoveryPlan,
    hasUnsavedAnnotations,
    save,
    isConflicted: () => conflicted,
  }
}
