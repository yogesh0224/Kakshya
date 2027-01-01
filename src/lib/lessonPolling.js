// Each read finishes before the next timer starts. Keep retries spread out
// even when an entire class receives the same Retry-After value.
export function lessonPollDelay(failures, retrySeconds, random = Math.random) {
  if (!failures) return 4500 + Math.floor(random() * 1000)
  const base = Math.min(30000, 5000 * 2 ** Math.min(failures - 1, 3))
  const hint = Number(retrySeconds)
  const floor = Number.isFinite(hint) ? Math.max(base, Math.min(hint * 1000, 300000)) : base
  return floor + Math.floor(random() * base * 0.5)
}

export function startLessonPolling(read, page = document, clock = window) {
  let stopped = false
  let pending = false
  let failures = 0
  let timer

  async function poll() {
    if (stopped || page.hidden || pending || (failures && timer != null)) return
    clock.clearTimeout(timer)
    pending = true
    let result
    try {
      result = await read()
    } finally {
      pending = false
      if (!stopped) {
        failures = result?.ok || result?.forbidden || result?.notFound ? 0 : failures + 1
        timer = clock.setTimeout(() => {
          timer = null
          void poll()
        }, lessonPollDelay(failures, result?.retrySeconds))
      }
    }
  }

  page.addEventListener('visibilitychange', poll)
  void poll()
  return () => {
    stopped = true
    clock.clearTimeout(timer)
    page.removeEventListener('visibilitychange', poll)
  }
}
