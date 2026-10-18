import { requestKakshya } from './authenticateApi'

function errorText(payload, fallback) {
  return typeof payload?.detail === 'string' && payload.detail.trim()
    ? payload.detail : fallback
}

function validIndexes(payload) {
  if (!Array.isArray(payload?.moment_indexes) ||
      !payload.moment_indexes.every((value) => Number.isInteger(value) && value >= 0)) return null
  return [...new Set(payload.moment_indexes)].sort((a, b) => a - b)
}

export async function fetchClassMemoryBookmarks(memoryId) {
  try {
    const { response, payload } = await requestKakshya('/api/memories/' + memoryId + '/bookmarks/')
    const indexes = response.ok ? validIndexes(payload) : null
    return indexes
      ? { ok: true, indexes }
      : { ok: false, error: errorText(payload, 'Could not load your saved moment bookmarks.') }
  } catch {
    return { ok: false, error: 'Could not reach Django to load your bookmarks.' }
  }
}

export async function updateClassMemoryBookmark(memoryId, momentIndex, bookmarked) {
  if (!Number.isInteger(momentIndex) || momentIndex < 0 || typeof bookmarked !== 'boolean') {
    return { ok: false, error: 'Invalid teaching moment bookmark.' }
  }
  try {
    const { response, payload } = await requestKakshya(
      '/api/memories/' + memoryId + '/bookmarks/',
      {
        method: 'PUT', csrf: true,
        body: { moment_index: momentIndex, bookmarked },
      },
    )
    const indexes = response.ok ? validIndexes(payload) : null
    return indexes
      ? { ok: true, indexes }
      : { ok: false, error: errorText(payload, 'Could not update the moment bookmark.') }
  } catch {
    return { ok: false, error: 'Could not reach Django to update your bookmark.' }
  }
}
