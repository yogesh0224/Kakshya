// All strokes live in the diagram's coordinates. A narrow view crops the
// landscape, while a saved lesson includes every mark, even in the margins.
export function boardView(width, height, expanded) {
  const aspect = width / height
  const span = width <= 520 ? 646 : width <= 710 ? 770 : Math.max(1280, aspect * 412)
  if (expanded) {
    const w = Math.max(span, aspect * 412)
    return [639 - w / 2, 206 - w / aspect / 2, w, w / aspect]
  }
  if (width <= 520) return [316, -63, 646, 475]
  if (width <= 710) return [230, 0, 770, 412]
  return [640 - span / 2, 0, span, 412]
}

export function readerView(narrow, strokes) {
  let [x, y, width, height] = narrow ? [316, -63, 646, 475] : [0, 0, 1280, 412]
  let right = x + width,
    bottom = y + height
  for (const stroke of strokes) {
    const pad = stroke.weight / 2 + 2
    for (const [a, b] of stroke.points) {
      x = Math.min(x, a - pad)
      y = Math.min(y, b - pad)
      right = Math.max(right, a + pad)
      bottom = Math.max(bottom, b + pad)
    }
  }
  return [x, y, right - x, bottom - y]
}

// Test the segment between samples so a fast stroke is still erasable.
export function touchesStroke({ points, weight }, [px, py]) {
  return points.some(([x, y], i) => {
    const [a, b] = points[i - 1] || points[i]
    const dx = x - a,
      dy = y - b
    const t = Math.min(1, Math.max(0, ((px - a) * dx + (py - b) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(px - a - dx * t, py - b - dy * t) < 25 + weight / 2
  })
}
