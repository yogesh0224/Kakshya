function clamp(value, min, max) {
  return Math.min(Math.max(Number(value || 0), min), max)
}

export function presentationContentWidth(aspectRatio, kind = 'pdf') {
  const fallback =
    kind === 'slides' || kind === 'pptx'
      ? 16 / 9
      : kind === 'image'
        ? 4 / 3
        : 0.7727
  const ratio = Number(aspectRatio) > 0 ? Number(aspectRatio) : fallback
  const percent = clamp((86 * ratio) / (16 / 9), 36, 86)
  return percent.toFixed(2) + '%'
}

export function normalizePresentationViewport(viewport) {
  const safe = viewport && typeof viewport === 'object' ? viewport : {}
  return {
    zoom: clamp(safe.zoom || 1, 0.75, 2.5),
    panX: clamp(safe.panX || 0, -320, 320),
    panY: clamp(safe.panY || 0, -320, 320),
  }
}

 
// Expand a portrait document until its visible page width occupies the
// normal 86% content area. Panning then allows reading the cropped height.
// A fit action is a viewport change only: it never touches annotations.
export function fitPresentationViewportToWidth(contentWidth) {
  const width = Number.parseFloat(String(contentWidth || ''))
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 86
  return {
    zoom: Math.round(clamp(86 / safeWidth, 0.75, 2.5) * 100) / 100,
    panX: 0,
    panY: 0,
  }
}

 
// This normalizes pan values in workspace units rather than screen pixels,
// preserving the same navigation behavior across laptop and touch displays.
export function panPresentationViewport(initial, deltaX, deltaY, width, height) {
  const current = normalizePresentationViewport(initial)
  const safeWidth = Math.max(Number(width) || 1, 1)
  const safeHeight = Math.max(Number(height) || 1, 1)
  return normalizePresentationViewport({
    ...current,
    panX: current.panX + ((Number(deltaX) || 0) / safeWidth) * 1000,
    panY: current.panY + ((Number(deltaY) || 0) / safeHeight) * 1000,
  })
}

// Interrupted drags must never persist a partial viewport move. Keep the
// decision separate from React so cancellation and ordinary release can be
// regression-tested using the same normalized pan coordinates.
export function shouldCommitPanViewport(initial, next, cancelled = false) {
  if (cancelled) return false
  const before = normalizePresentationViewport(initial)
  const after = normalizePresentationViewport(next)
  return before.panX !== after.panX || before.panY !== after.panY
}
