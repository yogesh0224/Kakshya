// Use spare horizontal space for context without shrinking or cropping
// the page. The full slide retains its original Page-fit dimensions.
export function lessonContextRailLayout(viewerWidth, slideWidth) {
  const viewer = Number(viewerWidth)
  const slide = Number(slideWidth)
  if (!Number.isFinite(viewer) || !Number.isFinite(slide) || viewer <= 0 || slide <= 0) return null
  const gap = 12
  const safeSpace = 16
  const available = Math.floor(viewer - slide - gap - safeSpace)
  if (available < 184) return null
  const railWidth = Math.min(234, available)
  return { railWidth, stageWidth: slide, totalWidth: slide + gap + railWidth, gap }
}
