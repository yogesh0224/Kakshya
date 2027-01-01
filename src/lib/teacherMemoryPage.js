// Display-only teacher history. Never persist raw snapshots or annotations
// from a list response, even when the server sends unexpected extra fields.
// Saved lesson details require a separate authorized /api/memories/:id/ GET.
export function normalizeTeacherMemoryPage(payload, classId, page = 1, limit = 20) {
  if (!classId || !Number.isInteger(page) || page < 1 ||
      !Number.isInteger(limit) || limit < 1 || limit > 50 ||
      !payload || !Array.isArray(payload.results) ||
      payload.page !== page || typeof payload.has_more !== 'boolean' ||
      payload.results.length > limit ||
      (payload.has_more && (payload.results.length === 0 || payload.next_page !== page + 1)) ||
      (!payload.has_more && payload.next_page != null)) return null

  const seen = new Set()
  const memories = []
  for (const item of payload.results) {
    if (!item || typeof item.id !== 'string' || !item.id ||
        seen.has(item.id) || String(item.classroom_id) !== String(classId) ||
        typeof item.title !== 'string' ||
        typeof item.created_at !== 'string' || !item.created_at) return null
    seen.add(item.id)
    memories.push({
      id: item.id,
      classId: String(classId),
      topic: item.title,
      ...(typeof item.expires_at === 'string' ? { expiresAt: item.expires_at } : {}),
      endedAt: item.created_at,
      serverBacked: true,
      summaryOnly: true,
    })
  }
  return { memories, page, hasMore: payload.has_more }
}
