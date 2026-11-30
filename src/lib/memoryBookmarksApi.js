import { requestKakshya } from './authenticateApi'
import { getAuthRevision } from './localAuth'

const bookmarkRequest = (path, options = {}) => requestKakshya(path, {
  ...options, expectedAuthRevision: getAuthRevision(),
})

function bookmarkPath(memoryId, bookmarkId = '') {
  const base = '/api/memories/' + encodeURIComponent(memoryId) + '/bookmarks/'
  return bookmarkId ? base + encodeURIComponent(bookmarkId) + '/' : base
}

function errorText(payload, fallback) {
  if (typeof payload?.detail === 'string' && payload.detail.trim()) return payload.detail
  return fallback
}

// Bookmarks are teacher-only, server-authoritative metadata. No changes to
// the immutable Class Memory snapshot or to the student playback payload.
export async function listTeacherMemoryBookmarks(memoryId) {
  try {
    const { response, payload } = await bookmarkRequest(bookmarkPath(memoryId))
    return response.ok && Array.isArray(payload)
      ? { ok: true, bookmarks: payload }
      : { ok: false, bookmarks: [], error: errorText(payload, 'Could not load teacher bookmarks.') }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload bookmarks before retrying; an already sent action may have completed.' }
    return { ok: false, bookmarks: [], error: 'Could not connect to the bookmarks service.' }
  }
}

export async function saveTeacherMemoryBookmark(memoryId, momentIndex, label) {
  try {
    const { response, payload } = await bookmarkRequest(bookmarkPath(memoryId), {
      method: 'POST', csrf: true, body: { moment_index: momentIndex, label },
    })
    return response.ok
      ? { ok: true, bookmark: payload }
      : { ok: false, error: errorText(payload, 'Could not save the bookmark.') }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload bookmarks before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not connect to save this bookmark.' }
  }
}

export async function removeTeacherMemoryBookmark(memoryId, bookmarkId) {
  try {
    const { response, payload } = await bookmarkRequest(bookmarkPath(memoryId, bookmarkId), {
      method: 'DELETE', csrf: true,
    })
    return response.ok ? { ok: true } :
      { ok: false, error: errorText(payload, 'Could not remove the bookmark.') }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reload bookmarks before retrying; an already sent action may have completed.' }
    return { ok: false, error: 'Could not connect to remove this bookmark.' }
  }
}
