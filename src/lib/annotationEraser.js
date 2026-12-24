import { isEditableAnnotationStroke } from './annotationEditing'

// A fine eraser sized for cursive and connected handwriting. The previous
// larger tip could overlap neighboring letters even with segment erasing.
export const PRECISE_ERASER_RADIUS = 8
export const MIN_ERASER_RADIUS = 5
export const MAX_ERASER_RADIUS = 40
export const BOARD_MAX_ERASER_RADIUS = 100

export function normalizeEraserRadius(value, maxRadius = MAX_ERASER_RADIUS) {
  const number = typeof value === 'number' ? value
    : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isFinite(number)
    ? Math.max(MIN_ERASER_RADIUS, Math.min(maxRadius, Math.round(number)))
    : PRECISE_ERASER_RADIUS
}

// A precise, swept circular eraser in the same slide-relative coordinates as
// pen strokes. Only the touched fragments are removed; original document ink
// is excluded. Unchanged input keeps its identity (no wasted rerenders/saves).
const coordinate = (v) =>
  typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
const toPoint = (p) => p && { x: coordinate(p.x), y: coordinate(p.y) }
const finitePoint = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)
const distanceSq = (p, a, b) => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1,
    ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0
  const x = a.x + dx * t - p.x
  const y = a.y + dy * t - p.y
  return x * x + y * y
}

// Clip an ink segment to the eraser sweep's bounding box before sampling.
// A malformed/legacy stroke can span millions of units; subdividing its
// entire length on every pointermove would freeze the teaching stage.
function candidateInterval(from, to, bounds) {
  let enter = 0
  let exit = 1
  for (const [begin, delta, min, max] of [
    [from.x, to.x - from.x, bounds.minX, bounds.maxX],
    [from.y, to.y - from.y, bounds.minY, bounds.maxY],
  ]) {
    if (delta === 0) {
      if (begin < min || begin > max) return null
      continue
    }
    const first = (min - begin) / delta
    const second = (max - begin) / delta
    enter = Math.max(enter, Math.min(first, second))
    exit = Math.min(exit, Math.max(first, second))
    if (enter > exit) return null
  }
  return [enter, exit]
}

// A rectangle containing every normalized point also contains every
// straight segment between them. Strict separation is a safe rejection;
// touching edges must reach the original precise cutting algorithm.
function pointBounds(points) {
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
  for (const point of points) {
    bounds.minX = Math.min(bounds.minX, point.x)
    bounds.maxX = Math.max(bounds.maxX, point.x)
    bounds.minY = Math.min(bounds.minY, point.y)
    bounds.maxY = Math.max(bounds.maxY, point.y)
  }
  return bounds
}

function outside(bounds, minX, maxX, minY, maxY) {
  return bounds.maxX < minX || bounds.minX > maxX ||
    bounds.maxY < minY || bounds.minY > maxY
}

function cutStroke(stroke, start, end, radius, boundsCache) {
  // Saved older documents may have numeric-string coordinates. Normalize
  // only while editing; an untouched stroke is returned byte-for-byte.
  const raw = stroke?.points
  if (!Array.isArray(raw) || !raw.length) return null
  // Uncached callers retain the original validation order. The gesture
  // path may skip normalization only with known immutable-array bounds.
  let points = null
  const cached = boundsCache?.get(raw)
  if (cached === null) return null
  if (!cached) {
    points = raw.map(toPoint)
    if (!points.every(finitePoint)) {
      boundsCache?.set(raw, null)
      return null
    }
  }
  const width = Number(stroke.width)
  const effectiveRadius = radius + (Number.isFinite(width) && width > 0
    ? Math.min(width, 40) / 2 : 2)
  const radiusSq = effectiveRadius * effectiveRadius
  const minX = Math.min(start.x, end.x) - effectiveRadius
  const maxX = Math.max(start.x, end.x) + effectiveRadius
  const minY = Math.min(start.y, end.y) - effectiveRadius
  const maxY = Math.max(start.y, end.y) + effectiveRadius
  if (boundsCache) {
    const bounds = cached || pointBounds(points)
    if (!cached) boundsCache.set(raw, bounds)
    if (outside(bounds, minX, maxX, minY, maxY)) return null
    if (!points) points = raw.map(toPoint)
  }
  // Quick bounding check skips almost all unrelated handwriting.
  if (!points.some((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY)
    && !points.some((p, i) => i > 0 &&
      Math.max(p.x, points[i - 1].x) >= minX &&
      Math.min(p.x, points[i - 1].x) <= maxX &&
      Math.max(p.y, points[i - 1].y) >= minY &&
      Math.min(p.y, points[i - 1].y) <= maxY)) return null

  const pieces = []
  let current = []
  let hit = false
  function visit(p) {
    if (distanceSq(p, start, end) <= radiusSq) {
      hit = true
      if (current.length) pieces.push(current)
      current = []
    } else if (!current.length ||
      Math.hypot(current[current.length - 1].x - p.x,
        current[current.length - 1].y - p.y) > 0.05) {
      current.push(p)
    }
  }
  visit(points[0])
  const sampleStep = Math.max(3, radius / 2)
  // Sample one step outside the contact area so a split retains the
  // untouched portion immediately adjacent to the eraser's edge.
  const pad = sampleStep * 2
  const bounds = {
    minX: minX - pad, maxX: maxX + pad,
    minY: minY - pad, maxY: maxY + pad,
  }
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]
    const to = points[i]
    const candidate = candidateInterval(from, to, bounds)
    if (!candidate) {
      // No part of this segment can touch the eraser. Preserve its endpoint
      // without manufacturing thousands of off-target intermediate points.
      visit(to)
      continue
    }
    const [enter, exit] = candidate
    const dx = to.x - from.x
    const dy = to.y - from.y
    const segmentLength = Math.hypot(dx, dy)
    if (enter > 0) visit({ x: from.x + dx * enter, y: from.y + dy * enter })
    const count = Math.min(4096, Math.max(1,
      Math.ceil(segmentLength * (exit - enter) / sampleStep)))
    for (let j = 1; j <= count; j++) {
      const t = enter + (exit - enter) * j / count
      visit({
        x: Math.round((from.x + dx * t) * 10) / 10,
        y: Math.round((from.y + dy * t) * 10) / 10,
      })
    }
    if (exit < 1) visit(to)
  }
  if (current.length) pieces.push(current)
  if (!hit) return null
  return pieces.map((part, index) => ({
    ...stroke,
    // Split segments retain space, aspect, tool, width and color for replay.
    id: pieces.length === 1 ? stroke.id : stroke.id + ':cut-' + index,
    points: part,
  }))
}

// Standalone calls remain uncached, including callers with mutable inputs.
export function eraseInkAlongSegment(strokes, start, end, options = {}) {
  return eraseSweep(strokes, start, end, options)
}

// One instance per unfinished eraser gesture. Committed annotation arrays
// are immutable; splitting creates new arrays, so fragments cannot inherit
// stale bounds, even when their stroke IDs are retained. Weak keys avoid
// retaining removed point arrays. No normalized ink or auth state is cached.
export function createInkEraserGesture() {
  const boundsCache = new WeakMap()
  return (strokes, start, end, options = {}) =>
    eraseSweep(strokes, start, end, options, boundsCache)
}

function eraseSweep(strokes, start, end, { radius = PRECISE_ERASER_RADIUS, mode = 'resource', maxRadius = MAX_ERASER_RADIUS }, boundsCache) {
  if (!Array.isArray(strokes) || !finitePoint(start) || !finitePoint(end)) {
    return { strokes, changed: false }
  }
  const brush = normalizeEraserRadius(radius, maxRadius)
  let changed = false
  const next = []
  for (const stroke of strokes) {
    if (!isEditableAnnotationStroke(stroke, mode)) {
      next.push(stroke)
      continue
    }
    const fragments = cutStroke(stroke, start, end, brush, boundsCache)
    if (fragments === null) next.push(stroke)
    else {
      changed = true
      next.push(...fragments)
    }
  }
  return { strokes: changed ? next : strokes, changed }
}
