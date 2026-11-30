// Manual retry reserves ONE position in the existing serialized classroom
// write queue. Later autosaves cannot interleave with an older captured retry
// snapshot. Individual server writes are not a database transaction.
// Re-append is idempotent by clientKey; ink/stage use their revision guards.
export async function retryTeachingSaves({
  sessionId, queue, moments, annotationTargets, stage,
  appendMoment, saveAnnotation, saveStage, isConflicted,
}) {
  if (!sessionId || typeof queue?.enqueue !== 'function' ||
      typeof appendMoment !== 'function' ||
      typeof saveAnnotation !== 'function' || typeof saveStage !== 'function') {
    return { ok: false, error: 'The lesson is not ready to retry saving.' }
  }

  const blocked = () => Boolean(isConflicted?.())
  const conflict = () => ({
    ok: false, conflict: true,
    error: 'Another tab changed this lesson. Saving remains paused.',
  })
  if (blocked()) {
    return { ok: false, conflict: true, error: 'Another tab changed this lesson. Do not retry over newer work.' }
  }

  try {
    // Enqueue synchronously, before the first await. A drain followed by
    // separately queued operations lets a newer edit land before old retry
    // ink/stage and be overwritten at the now-current revision.
    return await queue.enqueue(async () => {
      if (blocked()) return conflict()
      for (const moment of moments || []) {
        if (blocked()) return conflict()
        const result = await appendMoment(sessionId, moment)
        if (!result?.ok) {
          return { ok: false, phase: 'history', conflict: !!result?.conflict,
            error: result?.error || 'Could not save teaching history.' }
        }
      }
      for (const target of annotationTargets || []) {
        if (blocked()) return conflict()
        const result = await saveAnnotation(sessionId, target)
        if (!result?.ok) {
          return { ok: false, phase: 'handwriting', conflict: !!result?.conflict,
            error: result?.error || 'Could not save handwriting.' }
        }
      }
      if (blocked()) return conflict()
      const savedStage = await saveStage(sessionId, stage)
      if (!savedStage?.ok) {
        return { ok: false, phase: 'position', conflict: !!savedStage?.conflict,
          error: savedStage?.error || 'Could not save the teaching position.' }
      }
      return blocked() ? conflict() : { ok: true }
    })
  } catch {
    return { ok: false, error: 'The teaching service could not complete the retry. Keep this class open.' }
  }
}
