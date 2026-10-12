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
