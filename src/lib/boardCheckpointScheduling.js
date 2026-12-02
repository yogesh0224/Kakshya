// Scheduling only. This does not authorize a save, retry a write, or
// imply that a scheduled checkpoint has reached the server.
export const BOARD_CHECKPOINT_QUIET_MS = 650
export const BOARD_CHECKPOINT_MAX_WAIT_MS = 3000

export function createBoardCheckpointSchedule(now = () => performance.now()) {
  let firstDirtyAt = null
  return {
    delay() {
      const current = now()
      if (firstDirtyAt === null || current < firstDirtyAt) firstDirtyAt = current
      return Math.max(0, Math.min(
        BOARD_CHECKPOINT_QUIET_MS,
        BOARD_CHECKPOINT_MAX_WAIT_MS - (current - firstDirtyAt),
      ))
    },
    reset() { firstDirtyAt = null },
  }
}

// Server board_memory.py increments the locked TeachingSession revision
// exactly once for a successful full checkpoint, and returns its identity.
export function validBoardCheckpointReceipt(data, sessionId, expectedRevision) {
  return typeof sessionId === 'string' && sessionId.length > 0 &&
    Number.isSafeInteger(expectedRevision) && expectedRevision >= 0 &&
    Number.isSafeInteger(expectedRevision + 1) &&
    data?.saved === true && data.session_id === sessionId &&
    data.revision === expectedRevision + 1
}

export function validBoardFinishReceipt(data, sessionId) {
  return typeof sessionId === 'string' && sessionId.length > 0 &&
    data?.session_id === sessionId && data.saved === true && data.ended === true &&
    typeof data.memory_id === 'string' && data.memory_id.length > 0
}


// The lobby, memory and material endpoints serialize the same server
// datetime. Compare exact wire identity: Date.parse rounds away sub-ms
// precision, which must not collapse distinct turns by the same teacher.
export function validBoardTurnReceipt(data, shift) {
  return typeof shift?.id === 'string' && shift.id.length > 0 &&
    typeof shift.current_teacher_id === 'string' && shift.current_teacher_id.length > 0 &&
    typeof shift.teaching_started_at === 'string' &&
    Number.isFinite(Date.parse(shift.teaching_started_at)) &&
    data?.shift_id === shift.id && data.teacher_id === shift.current_teacher_id &&
    data.teaching_started_at === shift.teaching_started_at
}


// Equality with the last acknowledged local snapshot is insufficient after
// an ambiguous write. The server may have committed the unacknowledged ink.
// An explicit retry must use the existing revision/session fence, never
// silently rebase to a newly observed revision.
export function boardCheckpointAction(encoded, acknowledged, uncertain, explicitRetry = false) {
  if (uncertain) return explicitRetry ? 'send' : 'blocked'
  return encoded === acknowledged ? 'clean' : 'send'
}


// No unknown/private visibility, duplicate ID or foreign turn can enter the
// shared material picker. Server authorization still applies per file.
export function verifiedBoardMaterials(data, shift) {
  if (!validBoardTurnReceipt(data, shift) || (shift.class_id && data.class_id !== shift.class_id) ||
      !Array.isArray(data.materials)) return false
  const ids = new Set()
  return data.materials.every(item => {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) ||
        typeof item.name !== 'string' || !item.name.trim() ||
        !['pdf', 'pptx', 'image', 'link'].includes(item.kind) ||
        !['present-only', 'class-visible'].includes(item.visibility)) return false
    ids.add(item.id)
    return true
  })
}
