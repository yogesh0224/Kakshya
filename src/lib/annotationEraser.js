import { isEditableAnnotationStroke } from './annotationEditing'

// A fine eraser sized for cursive and connected handwriting. The previous
// larger tip could overlap neighboring letters even with segment erasing.
export const PRECISE_ERASER_RADIUS = 8
export const MIN_ERASER_RADIUS = 5
export const MAX_ERASER_RADIUS = 40

export function normalizeEraserRadius(value) {
  const number = typeof value === 'number' ? value
    : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isFinite(number)
    ? Math.max(MIN_ERASER_RADIUS, Math.min(MAX_ERASER_RADIUS, Math.round(number)))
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

function cutStroke(stroke, start, end, radius) {
  // Saved older documents may have numeric-string coordinates. Normalize
  // only while editing; an untouched stroke is returned byte-for-byte.
  const raw = stroke?.points
  if (!Array.isArray(raw) || !raw.length) return null
  const points = raw.map(toPoint)
  if (!points.every(finitePoint)) return null
  const width = Number(stroke.width)
  const effectiveRadius = radius + (Number.isFinite(width) && width > 0
    ? Math.min(width, 40) / 2 : 2)
  const radiusSq = effectiveRadius * effectiveRadius
  const minX = Math.min(start.x, end.x) - effectiveRadius
  const maxX = Math.max(start.x, end.x) + effectiveRadius
  const minY = Math.min(start.y, end.y) - effectiveRadius
  const maxY = Math.max(start.y, end.y) + effectiveRadius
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
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]
    const to = points[i]
    const count = Math.max(1, Math.ceil(Math.hypot(to.x - from.x,
      to.y - from.y) / Math.max(3, radius / 2)))
    for (let j = 1; j <= count; j++) {
      const t = j / count
      visit({
        x: Math.round((from.x + (to.x - from.x) * t) * 10) / 10,
        y: Math.round((from.y + (to.y - from.y) * t) * 10) / 10,
      })
    }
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

export function eraseInkAlongSegment(strokes, start, end, { radius = PRECISE_ERASER_RADIUS, mode = 'resource' } = {}) {
  if (!Array.isArray(strokes) || !finitePoint(start) || !finitePoint(end)) {
    return { strokes, changed: false }
  }
  const brush = normalizeEraserRadius(radius)
  let changed = false
  const next = []
  for (const stroke of strokes) {
    if (!isEditableAnnotationStroke(stroke, mode)) {
      next.push(stroke)
      continue
    }
    const fragments = cutStroke(stroke, start, end, brush)
    if (fragments === null) next.push(stroke)
    else {
      changed = true
      next.push(...fragments)
    }
  }
  return { strokes: changed ? next : strokes, changed }
}
