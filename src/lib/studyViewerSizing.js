// The viewer provides two honest modes: see the whole page, or enlarge it to
// occupy the viewport's available reading width and scroll vertically.
export function studyFitWidthZoom(viewportWidth, fittedWidth, maxZoom = 300) {
  const available = Math.max(Number(viewportWidth || 0) - 28, 1)
  const fitted = Math.max(Number(fittedWidth || 0), 1)
  return Math.max(100, Math.min(maxZoom, Math.round(available / fitted * 100)))
}
