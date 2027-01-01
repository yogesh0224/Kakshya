import test from 'node:test'
import assert from 'node:assert/strict'
import { lessonPollDelay, startLessonPolling } from '../src/lib/lessonPolling.js'

test('healthy reads spread out and repeated failures back off with jitter', () => {
  assert.equal(lessonPollDelay(0, null, () => 0), 4500)
  assert.equal(lessonPollDelay(0, null, () => 0.99), 5490)
  assert.equal(lessonPollDelay(1, '12', () => 0), 12000)
  assert.equal(lessonPollDelay(2, null, () => 0.5), 12500)
  assert.equal(lessonPollDelay(50, 'invalid', () => 0), 30000)
})

test('visibility and cleanup cannot overlap a read or bypass an outage timer', async () => {
  let wake, tick, delay, resolve
  const page = {
    hidden: false,
    addEventListener: (_, fn) => { wake = fn },
    removeEventListener: () => { wake = null },
  }
  const clock = {
    setTimeout(fn, ms) { tick = fn; delay = ms; return 1 },
    clearTimeout() { tick = null },
  }
  let calls = 0
  const stop = startLessonPolling(() => {
    calls++
    return new Promise(done => { resolve = done })
  }, page, clock)
  await wake()
  assert.equal(calls, 1)
  resolve({ ok: false, retrySeconds: '10' })
  await Promise.resolve()
  assert.ok(delay >= 10000)
  await wake()
  assert.equal(calls, 1)
  tick()
  resolve({ ok: true })
  await Promise.resolve()
  assert.ok(delay >= 4500 && delay < 5500)
  page.hidden = true
  tick()
  assert.equal(calls, 2)
  page.hidden = false
  void wake()
  assert.equal(calls, 3)
  stop()
  resolve({ ok: true })
  await Promise.resolve()
  assert.equal(wake, null)
  assert.equal(tick, null)
})
