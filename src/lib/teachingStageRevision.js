// Stage revisions are scoped to one active lesson and advanced only after
// a confirmed Django response. The teaching write queue must call save()
// serially; this guard intentionally does not perform silent conflict merges.
export function createTeachingStageRevisionGuard() {
  let sessionId = ''
  let revision = null
  let conflicted = false
  let acknowledgedViewportJson = null

  function hydrate(session) {
    acknowledgedViewportJson = null
    const nextRevision = session?.revision
    if (!session?.id || !Number.isInteger(nextRevision) || nextRevision < 0) {
      sessionId = ''
      revision = null
      conflicted = false
      return false
    }
    sessionId = String(session.id)
    revision = nextRevision
    conflicted = false
    return true
  }

  async function save(targetSessionId, currentStage, persist) {
    if (!sessionId || sessionId !== String(targetSessionId) || revision === null) {
      return {
        ok: false,
        error: 'Teaching stage is not ready to save. Refresh the lesson after checking your connection.',
      }
    }
    if (conflicted) {
      return {
        ok: false,
        conflict: true,
        error: 'This lesson changed in another tab or device. Saving is paused on this tab.',
      }
    }
    // Viewport history is append-only and persisted atomically with this
    // stage revision. Resend the full history whenever it differs from the
    // last confirmed payload; an omitted update leaves history unchanged.
    // Never skip the stage PATCH itself or infer acknowledgement on hydrate.
    const updates = currentStage?.viewportUpdates
    const encoded = Array.isArray(updates) && updates.length
      ? JSON.stringify(updates) : null
    let outgoingStage = currentStage
    if (encoded !== null && encoded === acknowledgedViewportJson) {
      const { viewportUpdates: _acknowledged, ...stageWithoutHistory } = currentStage
      outgoingStage = stageWithoutHistory
    }
    const result = await persist(sessionId, outgoingStage, revision)
    if (result?.ok) {
      const updatedRevision = result.session?.revision
      if (!Number.isInteger(updatedRevision) || updatedRevision <= revision) {
        conflicted = true
        return {
          ok: false,
          conflict: true,
          error: 'The server returned an invalid stage revision. Saving is paused.',
        }
      }
      revision = updatedRevision
      acknowledgedViewportJson = encoded
    } else if (result?.conflict) {
      conflicted = true
    }
    return result
  }

  return {
    hydrate,
    save,
    isConflicted: () => conflicted,
    currentRevision: () => revision,
  }
}
