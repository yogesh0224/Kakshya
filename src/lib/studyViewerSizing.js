// Page fit is the student default: every slide and its saved handwriting
// remain within the visible reading area without vertical/horizontal scroll.
// The letterbox on wide browser windows is intentional: a 16:9 slide cannot
// occupy a much wider, shorter viewport without cropping or distortion.
export function studyFitPageWidth(viewportWidth, viewportHeight, aspectRatio = 16 / 9) {
  const width = Math.max(1, Number(viewportWidth) || 1)
  const height = Math.max(1, Number(viewportHeight) || 1)
  const aspect = Number(aspectRatio) > 0 ? Number(aspectRatio) : 16 / 9
  const availableWidth = Math.max(1, width - 28)
  const availableHeight = Math.max(1, height - 28)
  return Math.min(availableWidth, availableHeight * aspect)
}

// Width fit is optional for closer reading. It intentionally scrolls
// vertically when the page gets taller than the viewer.
export function studyFitWidthZoom(viewportWidth, fittedWidth, maxZoom = 300) {
  const available = Math.max(Number(viewportWidth || 0) - 28, 1)
  const fitted = Math.max(Number(fittedWidth || 0), 1)
  return Math.max(100, Math.min(maxZoom, Math.round(available / fitted * 100)))
}

// Reader-only optional canvas crop. If any teacher stroke is near the stage
// edge, preserve the entire stage rather than risk hiding saved work.
// Coordinates are normalized to the 1000-by-1000 teaching overlay.
export function canCropSavedPresentationInk(strokes = [], scale = 1.1) {
  const zoom = Math.max(Number(scale) || 1, 1)
  const safeInset = ((1 - 1 / zoom) * 1000) / 2 + 12
  return strokes.every((stroke) =>
    (stroke?.points || []).every((point) => {
      const x = Number(point?.x)
      const y = Number(point?.y)
      return Number.isFinite(x) && Number.isFinite(y)
        && x >= safeInset && x <= 1000 - safeInset
        && y >= safeInset && y <= 1000 - safeInset
    }),
  )
}
