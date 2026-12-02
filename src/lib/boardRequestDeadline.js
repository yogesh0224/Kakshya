// Bound CSRF lookup, request dispatch, response body and any confirmed CSRF
// rejection retry with one deadline. Aborting HTTP cannot undo a server write.
export const BOARD_REQUEST_TIMEOUT_MS = 15000
export const BOARD_SAVE_TIMEOUT_MS = 45000

export async function withBoardRequestDeadline(work, {
  signal, timeoutMs = BOARD_REQUEST_TIMEOUT_MS, write = false,
} = {}) {
  const controller = new AbortController()
  let dispatched = false
  let timedOut = false
  let rejectStopped
  const stopped = new Promise((_, reject) => { rejectStopped = reject })
  const abort = () => controller.abort()
  const onStopped = () => rejectStopped(new Error('Board request stopped'))
  controller.signal.addEventListener('abort', onStopped, { once: true })
  if (signal?.aborted) abort()
  else signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(() => { timedOut = true; abort() }, timeoutMs)
  const assertActive = () => {
    if (controller.signal.aborted) throw new Error('Board request stopped')
  }
  const context = {
    signal: controller.signal,
    assertActive,
    markDispatched() { assertActive(); dispatched = true },
    // Only after a confirmed pre-execution rejection, not a lost response.
    markRejected() { assertActive(); dispatched = false },
  }
  try {
    // Also bound transports/test doubles which do not settle when aborted.
    const result = await Promise.race([stopped, Promise.resolve().then(() => {
      assertActive()
      return work(context)
    })])
    assertActive()
    return result
  } catch {
    const uncertain = write && dispatched
    return {
      ok: false,
      kind: timedOut ? 'timeout' : controller.signal.aborted ? 'cancelled' : 'unavailable',
      uncertain,
      error: uncertain
        ? 'The classroom request was not confirmed. It may have completed on the server. Check the current state before retrying.'
        : timedOut ? 'The classroom service took too long to respond. Check the connection and try again.'
          : controller.signal.aborted ? 'The classroom request was cancelled.'
            : 'Cannot reach or verify the classroom service. Check your connection.',
    }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
    controller.signal.removeEventListener('abort', onStopped)
  }
}
