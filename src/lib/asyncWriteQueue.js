export function createAsyncWriteQueue() {
  let tail = Promise.resolve()

  function enqueue(task) {
    const run = tail
      .catch(() => undefined)
      .then(() => task())

    tail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  function drain() {
    return tail.catch(() => undefined)
  }

  return { enqueue, drain }
}
