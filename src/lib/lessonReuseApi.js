import { requestKakshya } from './authenticateApi'
import { hydrateClassResources } from './classResourcesApi'

function failureMessage(payload, fallback) {
  if (typeof payload?.detail === 'string' && payload.detail.trim()) return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.join(' ')
  return fallback
}

export function eligibleReuseDestinations(payload, sourceClassId) {
  return (Array.isArray(payload) ? payload : [])
    .filter((entry) => entry?.id && String(entry.id) !== String(sourceClassId) &&
      entry.membership_role === 'teacher' && entry.operational_status === 'active')
    .map((entry) => ({ id: String(entry.id), name: entry.name || 'Untitled class' }))
}

export async function fetchLessonReuseDestinations(sourceClassId) {
  try {
    const { response, payload } = await requestKakshya('/api/classes/')
    if (!response.ok || !Array.isArray(payload)) {
      return { ok: false, classes: [], error: failureMessage(payload, 'Could not load your classes.') }
    }
    return { ok: true, classes: eligibleReuseDestinations(payload, sourceClassId) }
  } catch {
    return { ok: false, classes: [], error: 'Cannot reach Django to load your classes.' }
  }
}

export async function fetchLessonReusePreview({ memoryId, targetClassId, shareWithStudents = false }) {
  if (!memoryId || !targetClassId) {
    return { ok: false, error: 'Choose a saved lesson and a destination class.' }
  }
  const visibility = shareWithStudents ? 'class-visible' : 'teacher-private'
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + encodeURIComponent(targetClassId) +
      '/reuse-memory/' + encodeURIComponent(memoryId) +
      '/?visibility=' + encodeURIComponent(visibility),
    )
    if (!response.ok || !payload?.preview ||
        payload.destination_class_id !== targetClassId ||
        !Array.isArray(payload.resources) || !Array.isArray(payload.skipped_items)) {
      return { ok: false, error: failureMessage(payload, 'Could not verify the copy preview.') }
    }
    return { ok: true, preview: payload }
  } catch {
    return { ok: false, error: 'Could not reach Django to preview the material copy.' }
  }
}

export async function copyLessonMaterialsToClass({ memoryId, targetClassId, shareWithStudents = false }) {
  if (!memoryId || !targetClassId) {
    return { ok: false, error: 'Choose a past lesson and destination class.' }
  }
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + targetClassId + '/reuse-memory/' + memoryId + '/',
      {
        method: 'POST',
        csrf: true,
        body: { visibility: shareWithStudents ? 'class-visible' : 'teacher-private' },
      },
    )
    if (!response.ok) {
      return { ok: false, error: failureMessage(payload, 'Could not reuse these materials.') }
    }
    if (payload?.destination_class_id !== targetClassId ||
        !Array.isArray(payload.resource_ids)) {
      return { ok: false, error: 'The server returned an invalid reuse result.' }
    }
    const refreshed = await hydrateClassResources(targetClassId)
    if (!refreshed.ok) {
      return { ok: false, copied: true, result: payload, error: 'Materials were copied in Django, but the destination did not refresh. Open the destination class and retry loading its materials; do not copy again.' }
    }
    return {
      ok: true,
      result: payload,
      lessonReuse: {
        classId: targetClassId,
        memoryId,
        resourceIds: payload.resource_ids,
      },
    }
  } catch {
    return { ok: false, error: 'Could not reach Django to reuse the materials.' }
  }
}
