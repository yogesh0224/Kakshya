// Metadata is not a replay. Never synthesize trace entries from counts.
export function normalizeStudentMemoryIndex(payload, classId, scope = 'all') {
  if (!classId || !['all', 'latest'].includes(scope) || payload?.scope !== scope
      || !Array.isArray(payload.results) || (scope === 'latest' && payload.results.length > 2)) return null
  const ids = new Set()
  const memories = []
  for (const row of payload.results) {
    if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id)
        || row.classroom_id !== classId || typeof row.title !== 'string'
        || typeof row.created_at !== 'string' || !Number.isFinite(Date.parse(row.created_at))
        || !Number.isSafeInteger(row.moment_count) || row.moment_count <= 0
        || typeof row.started_at !== 'string' || typeof row.ended_at !== 'string') return null
    ids.add(row.id)
    const endedAt = Number.isFinite(Date.parse(row.ended_at)) ? row.ended_at : row.created_at
    const start = Date.parse(row.started_at), end = Date.parse(row.ended_at)
    memories.push({ id: row.id, classId, topic: row.title, endedAt,
      ...(typeof row.expires_at === 'string' ? { expiresAt: row.expires_at } : {}),
      durationSeconds: Number.isFinite(start) && Number.isFinite(end) && end > start ? Math.round((end-start)/1000) : 0,
      serverBacked: true, summaryOnly: true, studentMomentCount: row.moment_count })
  }
  return memories
}
export function memoryMomentCount(memory) {
  if (memory?.summaryOnly && Number.isSafeInteger(memory.studentMomentCount) && memory.studentMomentCount > 0) return memory.studentMomentCount
  return Array.isArray(memory?.teachingTrace) ? memory.teachingTrace.filter(entry => entry.kind !== 'screen').length : 0
}
