// Per-effect read polling only. Do not use this for persistence writes.
export function createBoundedReadPoll(task, timeoutMs) {
  let stopped = false
  let pending = null

  async function run(...args) {
    if (stopped || pending) return
    const controller = new AbortController()
    pending = controller
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      return await task(controller.signal, ...args)
    } finally {
      clearTimeout(timer)
      if (pending === controller) pending = null
    }
  }

  function stop() {
    stopped = true
    pending?.abort()
  }

  return { run, stop }
}
