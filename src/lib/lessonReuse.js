// A lesson reuse request is only a suggestion of existing class resources.
// Never transfer a past lesson's strokes, whiteboards, teaching trace, or timer.
const MAX_RESOURCES = 200

function distinctIds(values) {
  const seen = new Set()
  const result = []
  for (const value of values || []) {
    const id = String(value || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    result.push(id)
    if (result.length >= MAX_RESOURCES) break
  }
  return result
}

export function buildLessonReuseRequest(memory, classId) {
  if (!memory?.id || !classId || String(memory.classId) !== String(classId)) return null
  const fromTrace = (memory.teachingTrace || [])
    .filter((moment) => moment?.kind === 'resource')
    .map((moment) => moment.resourceId)
  // Trace order is preferable to any implementation-specific file listing.
  const resourceIds = distinctIds(fromTrace.length ? fromTrace : memory.usedResourceIds)
  if (!resourceIds.length) return null
  return {
    classId: String(classId),
    memoryId: String(memory.id),
    resourceIds,
  }
}

export function resolveLessonReuseSelection(request, classId, resources = []) {
  if (!request || !classId || String(request.classId) !== String(classId) ||
      !request.memoryId || !Array.isArray(request.resourceIds)) return null

  const originalIds = distinctIds(request.resourceIds)
  const allowed = new Set((resources || []).map((resource) => String(resource.id)))
  const selectedIds = originalIds.filter((id) => allowed.has(id))
  return {
    memoryId: String(request.memoryId),
    selectedIds,
    requestedCount: originalIds.length,
    unavailableCount: originalIds.length - selectedIds.length,
  }
}
