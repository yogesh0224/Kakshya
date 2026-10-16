const MAX_CHECKPOINT_AGE_MS = 12 * 60 * 60 * 1000

// A local page-exit checkpoint may be ahead of the debounced Django writes.
// Never replay a different session's draft, even when it belongs to the same class.
export function matchingTeachingCheckpoint(draft, serverSessionId, now = Date.now()) {
  if (!draft?.pagehideCheckpoint || !serverSessionId) return null
  if (String(draft.liveSessionId) !== String(serverSessionId)) return null
  const savedAt = new Date(draft.savedAt || 0).getTime()
  const age = now - savedAt
  if (!Number.isFinite(age) || age < 0 || age > MAX_CHECKPOINT_AGE_MS) return null
  return draft
}

export function mergeRecoveredAnnotations(serverDocuments = [], checkpoint = null) {
  const fromServer = {}
  for (const document of serverDocuments) {
    const key = String(document?.target_key || '')
    if (key.startsWith('resource:')) {
      fromServer[key.slice('resource:'.length)] = document.strokes || []
    } else if (key.startsWith('whiteboard:')) {
      fromServer[key] = document.strokes || []
    }
  }
  if (!checkpoint) return fromServer
  // Local checkpoint was written synchronously when the browser left, so it
  // contains any strokes that hadn't reached Django's debounce yet.
  return { ...fromServer, ...(checkpoint.annotations || {}) }
}

export function checkpointAnnotationTargets(checkpoint) {
  if (!checkpoint) return []
  const targets = []
  for (const [key, strokes] of Object.entries(checkpoint.annotations || {})) {
    if (key.startsWith('whiteboard:')) {
      const boardId = key.slice('whiteboard:'.length)
      if (boardId) targets.push({ kind: 'whiteboard', boardId, strokes })
      continue
    }
    const separator = key.lastIndexOf(':')
    if (separator < 1) continue
    const resourceId = key.slice(0, separator)
    const page = Number(key.slice(separator + 1))
    if (resourceId && Number.isInteger(page) && page > 0) {
      targets.push({ kind: 'resource', resourceId, page, strokes })
    }
  }
  return targets
}
