export function createAsyncWriteQueue() {
  let tail = Promise.resolve()
  const pending = new Map()

  function schedule(task) {
    const run = tail.then(task)
    tail = run.then(() => undefined, () => undefined)
    return run
  }

  function enqueue(task) {
    // Navigation, history, retries and final saves must see everything
    // scheduled before them, even if the teacher returns to the same page.
    pending.clear()
    return schedule(task)
  }

  // Only for complete snapshots. Never replace an in-flight request, a
  // delta, or a snapshot from another lesson, sheet or visit.
  function enqueueLatest(key, task) {
    const waiting = pending.get(key)
    if (waiting) {
      waiting.task = task
      return waiting.result
    }
    const slot = { task }
    pending.set(key, slot)
    slot.result = schedule(() => {
      if (pending.get(key) === slot) pending.delete(key)
      return slot.task()
    })
    return slot.result
  }

  function drain() {
    pending.clear()
    return tail
  }

  return { enqueue, enqueueLatest, drain }
}
