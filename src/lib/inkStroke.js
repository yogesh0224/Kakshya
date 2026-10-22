// Render faithful ink using quadratic midpoints: no smoothing modifies the
// raw samples saved in Class Memory. The same geometry is used for teaching
// and replay so the teacher sees what students will later revisit.
const number = (value) => Number(value)

export function appendInkSamples(previous, samples, minimumDistance = 0.35) {
  const next = Array.isArray(previous) ? [...previous] : []
  for (const sample of samples || []) {
    const x = number(sample?.x)
    const y = number(sample?.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    const point = { x, y }
    const last = next[next.length - 1]
    if (last && Math.hypot(last.x - x, last.y - y) < minimumDistance) continue
    next.push(point)
  }
  return next
}

export function sanitizeInkPoints(points) {
  if (!Array.isArray(points) || !points.length) return []
  const valid = points
    .filter((p) => Number.isFinite(number(p?.x)) && Number.isFinite(number(p?.y)))
    .map((p) => ({ x: number(p.x), y: number(p.y) }))

  if (valid.length <= 1) return valid

  // Detect and strip outlier stray release spikes:
  // When stylus/finger lifts or driver sends (0,0) / off-screen release events,
  // bogus coordinates map to negative stage space (e.g., shooting towards (-300, -350)).
  const isStray = (pt, neighbor) => {
    if (pt.x < -60 || pt.x > 1060 || pt.y < -60 || pt.y > 1060) return true
    if (neighbor) {
      const dist = Math.hypot(pt.x - neighbor.x, pt.y - neighbor.y)
      if (dist > 280 && (pt.x < 10 || pt.y < 10 || pt.x > 990 || pt.y > 990)) return true
    }
    return false
  }

  let start = 0
  let end = valid.length

  while (end - start > 1 && isStray(valid[end - 1], valid[end - 2])) {
    end -= 1
  }
  while (end - start > 1 && isStray(valid[start], valid[start + 1])) {
    start += 1
  }

  const trimmed = valid.slice(start, end).filter((p) => p.x >= -60 && p.x <= 1060 && p.y >= -60 && p.y <= 1060)
  return trimmed.length > 0 ? trimmed : valid.slice(0, 1)
}

function coordinate(point) {
  return point.x + ' ' + point.y
}

export function inkStrokePath(points) {
  const sanitized = sanitizeInkPoints(points)
  if (!sanitized.length) return ''
  const positions = sanitized
  if (positions.length === 1) {
    const p = positions[0]
    // Degenerate line with round caps makes a tap visible as a pen dot.
    return 'M ' + coordinate(p) + ' l 0.01 0'
  }
  if (positions.length === 2) {
    return 'M ' + coordinate(positions[0]) + ' L ' + coordinate(positions[1])
  }
  const midpoint = (a, b) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  })
  let path = 'M ' + coordinate(positions[0])
  for (let i = 1; i < positions.length; i++) {
    const before = positions[i - 1]
    const current = positions[i]
    const mid = midpoint(before, current)
    path += ' Q ' + coordinate(before) + ' ' + coordinate(mid)
  }
  return path + ' L ' + coordinate(positions[positions.length - 1])
}


/**
 * Browser palm rejection: secondary contacts or barrel/right-click actions
 * must not start a drawing/eraser gesture. Older PointerEvent implementations
 * may omit isPrimary; only an explicit false is rejected.
 */
export function canStartInkPointer(event) {
  if (!event || event.isPrimary === false) return false
  return event.button === undefined || event.button === 0
}

/**
 * A cancelled pointer is *not* a teacher's completed stroke. The OS can
 * cancel touch/pen input when a palm lands or a window loses capture.
 * Persist only genuine pointerup completions; discard the preview otherwise.
 */
export function shouldCommitInkStroke(event) {
  return event?.type === 'pointerup'
}


/**
 * A Windows active pen and the teacher's resting palm can each report
 * isPrimary=true: they belong to different pointer types. Reject touch while
 * an active pen is down or briefly after a pen hover/move/release; allow
 * intentional finger drawing when the pen has not been nearby. Mouse input
 * and the pen itself are never suppressed by this guard.
 */
export function isPalmContactNearPen(event, penActivity, now = Date.now(), quietMs = 900) {
  if (event?.pointerType !== 'touch') return false
  if (penActivity?.activePointerId != null) return true
  const lastSeen = Number(penActivity?.lastSeen)
  return Number.isFinite(lastSeen) && lastSeen > 0 &&
    now >= lastSeen && now - lastSeen < quietMs
}
