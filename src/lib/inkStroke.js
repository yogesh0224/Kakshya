// Render faithful ink using quadratic midpoints: no smoothing modifies the
// raw samples saved in Class Memory. The same geometry is used for teaching
// and replay so the teacher sees what students will later revisit.
const number = (value) => Number(value)

export function appendInkSamples(previous, samples, minimumDistance = 0.35) {
  const next = Array.isArray(previous) ? [...previous] : []
  appendInkDraftSamples(next, samples, minimumDistance)
  return next
}

// Only call with the private, unfinished gesture's owned array. Existing
// point objects are never modified; every accepted sample is a new object.
// Published previews and saved/undo snapshots must not own this array.
export function appendInkDraftSamples(next, samples, minimumDistance = 0.35) {
  const before = next.length
  for (const sample of samples || []) {
    const x = number(sample?.x)
    const y = number(sample?.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    const point = { x, y }
    const last = next[next.length - 1]
    if (last && Math.hypot(last.x - x, last.y - y) < minimumDistance) continue
    next.push(point)
  }
  return next.length - before
}

// Detach the point array before publishing a React preview. The draft can
// continue collecting between frames without changing an earlier preview.
export function snapshotInkDraft(stroke) {
  return { ...stroke, points: [...stroke.points] }
}

export function sanitizeInkPoints(points, space = null) {
  if (!Array.isArray(points) || !points.length) return []
  const valid = points
    .filter((p) => Number.isFinite(number(p?.x)) && Number.isFinite(number(p?.y)))
    .map((p) => ({ x: number(p.x), y: number(p.y) }))

  if (valid.length <= 1) return valid

  // Slide-anchored workspace-v2 notes may occupy genuine left/right gutters
  // outside the 0..1000 slide box. Keep v1's strict spike limits unchanged.
  const extended = space === 'workspace-v2'
  const minX = extended ? -3000 : -60
  const maxX = extended ? 4000 : 1060
  const minY = extended ? -1000 : -60
  const maxY = extended ? 2000 : 1060
  const isStray = (pt, neighbor) => {
    if (pt.x < minX || pt.x > maxX || pt.y < minY || pt.y > maxY) return true
    if (neighbor) {
      const dist = Math.hypot(pt.x - neighbor.x, pt.y - neighbor.y)
      if (dist > 280 && (pt.x < minX + 70 || pt.y < minY + 70 ||
        pt.x > maxX - 70 || pt.y > maxY - 70)) return true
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

  const trimmed = valid.slice(start, end).filter((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY)
  return trimmed.length > 0 ? trimmed : valid.slice(0, 1)
}

function coordinate(point) {
  return point.x + ' ' + point.y
}

export function inkStrokePath(points, space = null) {
  const sanitized = sanitizeInkPoints(points, space)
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


// Contact size may veto a gesture, but must never select a different tool.
export function boardContactTool(tool, palmRadius, palmErase) {
  if (palmRadius === null) return tool
  return tool === 'eraser' && palmErase ? 'eraser' : null
}

// A browser that reports the default 1×1 touch footprint cannot identify a
// palm. A broad primary contact supplies size information only.
export function boardPalmEraserRadius(event, rect, viewBox = '0 0 1000 1000') {
  if (event?.pointerType !== 'touch' || !canStartInkPointer(event)) return null
  const w = Number(event.width), h = Number(event.height)
  if (!Number.isFinite(w) || !Number.isFinite(h) || Math.min(w, h) < 26 || Math.max(w, h) < 42) return null
  const [, , vw, vh] = String(viewBox).split(/\s+/).map(Number)
  if (!(rect?.width > 0 && rect?.height > 0 && vw > 0 && vh > 0)) return null
  const radius = Math.max(w / rect.width * vw, h / rect.height * vh) / 2
  return Math.max(20, Math.min(100, Math.round(radius)))
}

// Suppress sub-pixel drag jitter, without rounding corners or moving endpoints.
// Work in screen units so the result is equally fine on a projected document
// and a full whiteboard. The preview and committed points use the same filter.
export function smoothBoardInkPoints(points, rect, viewBox = '0 0 1000 1000') {
  if (!Array.isArray(points) || points.length < 3) return points || []
  const [, , vw, vh] = String(viewBox).split(/\s+/).map(Number)
  const sx = rect?.width / vw, sy = rect?.height / vh
  if (!(sx > 0 && sy > 0)) return points
  return points.map((p, i) => {
    if (!i || i === points.length - 1) return p
    const a = points[i-1], b = points[i+1]
    const ax = (p.x - a.x)*sx, ay = (p.y - a.y)*sy
    const bx = (b.x - p.x)*sx, by = (b.y - p.y)*sy
    const d1 = Math.hypot(ax,ay), d2 = Math.hypot(bx,by)
    // Preserve actual corners and long, sparse pen movements.
    if (!d1 || !d2 || Math.max(d1,d2) > 12 || (ax*bx + ay*by)/(d1*d2) < 0.2) return p
    const dx = (bx-ax)/4, dy = (by-ay)/4
    const amount = Math.hypot(dx,dy)
    const scale = amount > 0.7 ? 0.7/amount : 1
    return {x: Math.round((p.x + dx*scale/sx)*10)/10, y: Math.round((p.y + dy*scale/sy)*10)/10}
  })
}
