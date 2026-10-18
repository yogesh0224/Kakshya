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

function coordinate(point) {
  return point.x + ' ' + point.y
}

export function inkStrokePath(points) {
  const valid = (Array.isArray(points) ? points : []).filter(
    (p) => Number.isFinite(number(p?.x)) && Number.isFinite(number(p?.y)),
  )
  if (!valid.length) return ''
  const positions = valid.map((p) => ({ x: number(p.x), y: number(p.y) }))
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
