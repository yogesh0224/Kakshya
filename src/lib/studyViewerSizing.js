// The viewer provides two honest modes: see the whole page, or enlarge it to
// occupy the viewport's available reading width and scroll vertically.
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
