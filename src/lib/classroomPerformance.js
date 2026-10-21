// In-memory performance diagnostic samples. No class, student or session IDs
// are stored: timings can be inspected in the browser Performance panel.
const LIMIT = 80
const entries = []
const labels = new Set([
  'student-class-ready', 'student-stage-ready',
  'active-session-request', 'class-memories-request',
  'class-materials-request',
])

export function recordClassroomTiming(label, durationMs, successful = true) {
  if (!labels.has(label) || !Number.isFinite(durationMs) || durationMs < 0) return null
  const entry = Object.freeze({
    label, durationMs: Math.round(durationMs), successful: Boolean(successful),
  })
  entries.push(entry)
  if (entries.length > LIMIT) entries.shift()
  if (typeof performance !== 'undefined' && typeof performance.mark === 'function') {
    // Generic labels only: no learner/class identifiers are exposed in marks.
    try {
      performance.mark('kakshya:' + label + ':' + (successful ? 'ok' : 'error'), {
        detail: { durationMs: entry.durationMs },
      })
    } catch { /* browser Performance API is optional */ }
  }
  return entry
}

export function getClassroomTimingSummary() {
  return [...labels].map((label) => {
    const samples = entries.filter((item) => item.label === label)
    const times = samples.map((item) => item.durationMs).sort((a, b) => a - b)
    return {
      label, count: samples.length,
      failures: samples.filter((item) => !item.successful).length,
      p50Ms: times.length ? times[Math.floor((times.length - 1) * .50)] : null,
      p95Ms: times.length ? times[Math.floor((times.length - 1) * .95)] : null,
    }
  })
}

export function resetClassroomTimings() {
  entries.length = 0
}
