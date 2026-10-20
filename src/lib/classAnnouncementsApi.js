import { requestKakshya } from './authenticateApi'

function normalized(item) {
  if (!item || typeof item.text !== 'string' || !item.id) return null
  return {
    id: item.id,
    classId: item.class_id,
    text: item.text,
    author: item.posted_by_name || 'Teacher',
    posted: item.created_at ? new Date(item.created_at).toLocaleString() : '',
    createdAt: item.created_at,
  }
}

export async function fetchLatestClassAnnouncement(classId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + encodeURIComponent(classId) + '/announcements/',
      { timeoutMs: 12000 },
    )
    return response.ok
      ? { ok: true, announcement: normalized(payload?.announcement) }
      : { ok: false, error: payload?.detail || 'Could not load the class announcement.' }
  } catch {
    return { ok: false, error: 'Could not reach Django to load the announcement.' }
  }
}

export async function postClassAnnouncement(classId, text) {
  const clean = String(text || '').trim()
  if (!clean || clean.length > 280) return { ok: false, error: 'Enter 1–280 characters.' }
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + encodeURIComponent(classId) + '/announcements/',
      { method: 'POST', csrf: true, body: { text: clean } },
    )
    return response.ok
      ? { ok: true, announcement: normalized(payload) }
      : { ok: false, error: payload?.detail || 'Announcement was not posted.' }
  } catch {
    return { ok: false, error: 'Could not post. Your text is still here; try again.' }
  }
}
