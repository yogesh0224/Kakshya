// KEOP protocol prototype; intentionally not imported by the live save path.
// The caller must establish an exact server-confirmed base token, session and
// revision. A normal GET/restore or a revision number alone is NOT that base.
const limits = { boards: 20, pages: 160, visits: 400 }
const collections = Object.keys(limits)
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonempty = value => typeof value === 'string' && value.length > 0
const pageNumber = value => Number.isInteger(value) && value >= 1 && value <= 400
const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length

function identity(collection, row) {
  if (!isObject(row)) return null
  if (collection === 'boards') {
    return nonempty(row.id) ? [row.id] : null
  }
  if (collection === 'pages') {
    return nonempty(row.resourceId) && pageNumber(row.page) ? [row.resourceId, row.page] : null
  }
  if (!nonempty(row.client_key) || !nonempty(row.id)) return null
  if (row.kind === 'whiteboard') return [row.client_key, row.kind, row.id]
  if (row.kind === 'resource' && pageNumber(row.page)) return [row.client_key, row.kind, row.id, row.page]
  return null
}

function keys(collection, rows) {
  if (!Array.isArray(rows) || rows.length > limits[collection]) return null
  const result = []
  const seen = new Set()
  for (const row of rows) {
    const id = identity(collection, row)
    if (!id) return null
    const unique = JSON.stringify(collection === 'visits' ? id[0] : id)
    if (seen.has(unique)) return null
    seen.add(unique)
    result.push(JSON.stringify(id))
  }
  return result
}

// Full snapshots remain the fallback for missing stable keys, insertion or
// reordering, removal, identity rebinding, or an inefficient delta.
// Replacements contain COMPLETE target state (including an erased [] array),
// not append-only pen operations. No deletion or arbitrary JSON path edits.
export function planCheckpointDelta(base, next, { sessionId, revision, baseToken } = {}) {
  if (!nonempty(sessionId) || !nonempty(baseToken) ||
      !Number.isSafeInteger(revision) || revision < 0 ||
      !isObject(base) || !isObject(next) || !isObject(base.stage) || !isObject(next.stage) ||
      [base, next].some(value => Object.keys(value).sort().join(',') !== 'boards,pages,stage,visits')) return null
  const changes = {}
  for (const collection of collections) {
    const before = base[collection]
    const after = next[collection]
    const oldKeys = keys(collection, before)
    const newKeys = keys(collection, after)
    if (!oldKeys || !newKeys || oldKeys.length > newKeys.length ||
        oldKeys.some((key, index) => key !== newKeys[index])) return null
    const updates = []
    for (let index = 0; index < after.length; index++) {
      if (index >= before.length || JSON.stringify(before[index]) !== JSON.stringify(after[index])) {
        updates.push({ index, value: after[index] })
      }
    }
    if (updates.length) changes[collection] = { base_count: before.length, updates }
  }
  const delta = {
    version: 1, session_id: sessionId, expected_revision: revision, base_token: baseToken,
    changes, stage: next.stage,
  }
  if (!Object.keys(changes).length && JSON.stringify(base.stage) === JSON.stringify(next.stage)) return null
  return bytes({ delta }) < bytes({ snapshot: next, expected_revision: revision }) ? delta : null
}
