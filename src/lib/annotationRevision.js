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

  function canRecover(checkpoint) {
    if (!checkpoint) return true
    const targets = Object.entries(checkpoint.annotations || {})
    for (const [localKey, strokes] of targets) {
      const key = localKey.startsWith('whiteboard:')
        ? localKey : 'resource:' + localKey
      const current = versions.get(key) || 0
      const baseline = checkpoint.annotationRevisions?.[key]
      if (Number.isInteger(baseline) && baseline >= 0) {
        if (baseline !== current) return false
      } else if (current > 0 &&
          JSON.stringify(serverDocuments.get(key) || []) !== JSON.stringify(strokes)) {
        // Pre-revision browser checkpoints cannot prove that Django hasn't
        // received a newer edit. Never overwrite it on a best guess.
        return false
      }
    }
    return true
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
    save,
    isConflicted: () => conflicted,
  }
}
