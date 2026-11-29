import { planCheckpointDelta } from './boardCheckpointDelta.js'

// Deliberately disabled until isolated server/replay acceptance and measured
// cost benefit. Do not replace with an environment or user-facing switch yet.
export const BOARD_INCREMENTAL_CHECKPOINTS_ENABLED = false
const MAX_TOKEN_CHARS = 32768
const validRevision = value => Number.isSafeInteger(value) && value >= 0
const validToken = value => typeof value === 'string' && value.length <= MAX_TOKEN_CHARS &&
  /^[A-Za-z0-9_-]+\.[0-9a-f]{64}$/.test(value)
const blockedResult = () => ({
  ok: false, error: 'Checkpoint acknowledgement needs verification. Keep this board open; do not discard unsaved ink.',
})

// One controller for one authorized restored lesson. Never persist the
// token/snapshot to localStorage, or carry it across teaching turns.
// Caller retains the existing serial flush, dirty indicator and full finish.
export function createBoardCheckpointController({ sessionId, revision, send }) {
  if (typeof sessionId !== 'string' || !sessionId || !validRevision(revision) ||
      typeof send !== 'function') throw new Error('Invalid restored checkpoint scope')
  let acknowledgedRevision = revision
  let acknowledgedBase = null
  let baseToken = null
  let pending = false
  let blocked = false
  let stopped = false

  async function save(snapshot, expectedRevision) {
    if (stopped || blocked || pending || expectedRevision !== acknowledgedRevision ||
        acknowledgedRevision >= Number.MAX_SAFE_INTEGER) return blockedResult()
    pending = true
    try {
      // Capture exactly what the transport will serialize, detached from
      // later drawing. GET restore is not an acknowledged wire base.
      const submitted = JSON.parse(JSON.stringify(snapshot))
      const delta = baseToken && acknowledgedBase
        ? planCheckpointDelta(acknowledgedBase, submitted, {
          sessionId, revision: acknowledgedRevision, baseToken,
        }) : null
      const envelope = delta ? { delta } : {
        snapshot: submitted, expected_revision: acknowledgedRevision, request_base: true,
      }
      const result = await send(envelope)
      if (stopped) return blockedResult()
      const receipt = result?.data
      if (result?.ok !== true || receipt?.saved !== true ||
          receipt.session_id !== sessionId || receipt.revision !== acknowledgedRevision + 1) {
        // Even a timeout or malformed success could have committed. Do not
        // automatically resend full data or adopt a remote revision.
        blocked = true
        acknowledgedBase = null
        baseToken = null
        return result?.ok === false ? result : blockedResult()
      }
      acknowledgedRevision = receipt.revision
      baseToken = validToken(receipt.base_token) ? receipt.base_token : null
      acknowledgedBase = baseToken ? submitted : null
      return result
    } catch {
      blocked = true
      acknowledgedBase = null
      baseToken = null
      return blockedResult()
    } finally {
      pending = false
    }
  }

  function stop() {
    stopped = true
    acknowledgedBase = null
    baseToken = null
  }

  return { save, stop }
}
