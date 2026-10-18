// Manual retry uses the *existing* serialized classroom write queue.
// Re-append is idempotent by clientKey; ink/stage writes use their revision
// guards. Never merge or retry across a real two-tab revision conflict.
export async function retryTeachingSaves({
  sessionId, queue, moments, annotationTargets, stage,
  appendMoment, saveAnnotation, saveStage, isConflicted,
}) {
  if (!sessionId || !queue || typeof appendMoment !== 'function' ||
      typeof saveAnnotation !== 'function' || typeof saveStage !== 'function') {
    return { ok: false, error: 'The lesson is not ready to retry saving.' }
  }

  const blocked = () => Boolean(isConflicted?.())
  if (blocked()) {
    return { ok: false, conflict: true, error: 'Another tab changed this lesson. Do not retry over newer work.' }
  }

  try {
    await queue.drain()
    if (blocked()) {
      return { ok: false, conflict: true, error: 'The lesson changed in another tab. Saving remains paused.' }
    }
    for (const moment of moments || []) {
      const result = await queue.enqueue(() => appendMoment(sessionId, moment))
      if (!result?.ok) {
        return { ok: false, phase: 'history', conflict: !!result?.conflict,
          error: result?.error || 'Could not save teaching history.' }
      }
      if (blocked()) {
        return { ok: false, conflict: true, error: 'Another tab changed this lesson.' }
      }
    }
    for (const target of annotationTargets || []) {
      const result = await queue.enqueue(() => saveAnnotation(sessionId, target))
      if (!result?.ok) {
        return { ok: false, phase: 'handwriting', conflict: !!result?.conflict,
          error: result?.error || 'Could not save handwriting.' }
      }
      if (blocked()) {
        return { ok: false, conflict: true, error: 'Another tab changed this lesson.' }
      }
    }
    const savedStage = await queue.enqueue(() => saveStage(sessionId, stage))
    if (!savedStage?.ok) {
      return { ok: false, phase: 'position', conflict: !!savedStage?.conflict,
        error: savedStage?.error || 'Could not save the teaching position.' }
    }
    await queue.drain()
    return blocked()
      ? { ok: false, conflict: true, error: 'Another tab changed this lesson.' }
      : { ok: true }
  } catch {
    return { ok: false, error: 'The teaching service could not complete the retry. Keep this class open.' }
  }
}
