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

export const BOARD_MAX_ZOOM = 3.5
export const BOARD_MAX_PAN = 1250

export function normalizePresentationViewport(viewport, board = false) {
  const safe = viewport && typeof viewport === 'object' ? viewport : {}
  return {
    zoom: clamp(safe.zoom || 1, 0.75, board ? BOARD_MAX_ZOOM : 2.5),
    panX: clamp(safe.panX || 0, board ? -BOARD_MAX_PAN : -320, board ? BOARD_MAX_PAN : 320),
    panY: clamp(safe.panY || 0, board ? -BOARD_MAX_PAN : -320, board ? BOARD_MAX_PAN : 320),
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
export function panPresentationViewport(initial, deltaX, deltaY, width, height, board = false) {
  const current = normalizePresentationViewport(initial, board)
  const safeWidth = Math.max(Number(width) || 1, 1)
  const safeHeight = Math.max(Number(height) || 1, 1)
  return normalizePresentationViewport({
    ...current,
    panX: current.panX + ((Number(deltaX) || 0) / safeWidth) * 1000,
    panY: current.panY + ((Number(deltaY) || 0) / safeHeight) * 1000,
  }, board)
}

// Interrupted drags must never persist a partial viewport move. Keep the
// decision separate from React so cancellation and ordinary release can be
// regression-tested using the same normalized pan coordinates.
export function shouldCommitPanViewport(initial, next, cancelled = false, board = false) {
  if (cancelled) return false
  const before = normalizePresentationViewport(initial, board)
  const after = normalizePresentationViewport(next, board)
  return before.panX !== after.panX || before.panY !== after.panY
}

const PRESENTATION_STAGE_ASPECT = 16 / 9

// Keep the annotation coordinate surface 16:9 across projector and laptop
// shapes, but size it against *both* available dimensions. Neither top-bar
// height nor window fullscreen must be guessed from the viewport.
export function fitPresentationStageBounds(availableWidth, availableHeight) {
  const width = Math.max(Number(availableWidth) || 1, 1)
  const height = Math.max(Number(availableHeight) || 1, 1)
  const fittedWidth = Math.min(width, height * PRESENTATION_STAGE_ASPECT)
  return {
    width: Math.max(1, Math.floor(fittedWidth)),
    height: Math.max(1, Math.floor(fittedWidth / PRESENTATION_STAGE_ASPECT)),
  }
}

// Default to the largest entire document that fits the annotation surface.
// Fit-width remains a separate, deliberate zoom/pan action.
export function presentationFitPageWidth(aspectRatio, kind = 'pdf') {
  const fallback = kind === 'slides' || kind === 'pptx'
    ? PRESENTATION_STAGE_ASPECT
    : kind === 'image' ? 4 / 3 : 0.7727
  const ratio = Number(aspectRatio) > 0 ? Number(aspectRatio) : fallback
  return Math.min(100, Math.max(1, 100 * ratio / PRESENTATION_STAGE_ASPECT)).toFixed(2) + '%'
}

// A landscape projector can be much wider than a 16:9 slide. The whole
// teaching area is writable while the slide keeps its natural proportions.
// Coordinates are anchored to the centred 16:9 slide, so existing 0–1000
// annotation positions keep pointing at the same part of the slide.
export function presentationWritingFrame(width, height) {
  const areaWidth = Math.max(Number(width) || 1, 1)
  const areaHeight = Math.max(Number(height) || 1, 1)
  const slide = fitPresentationStageBounds(areaWidth, areaHeight)
  const left = (areaWidth - slide.width) / 2
  const top = (areaHeight - slide.height) / 2
  const x = -1000 * left / slide.width
  const y = -1000 * top / slide.height
  const viewBoxWidth = 1000 * areaWidth / slide.width
  const viewBoxHeight = 1000 * areaHeight / slide.height
  return {
    width: areaWidth, height: areaHeight,
    slideWidth: slide.width, slideHeight: slide.height,
    left, top,
    viewBox: [x, y, viewBoxWidth, viewBoxHeight].join(' '),
  }
}

export function presentationWritingPoint(clientX, clientY, rect, frame) {
  if (!rect || !frame || !rect.width || !rect.height) return null
  const x = ((Number(clientX) - rect.left) / rect.width * frame.width - frame.left)
    / frame.slideWidth * 1000
  const y = ((Number(clientY) - rect.top) / rect.height * frame.height - frame.top)
    / frame.slideHeight * 1000
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
}

// The page is centred in the canonical writing frame, but the physical board
// can be wider/shorter. Measure it instead of guessing from a nominal 16:9.
export function fitBoardDocumentViewport(bounds, aspectRatio, kind, fit = 'page') {
  if (!bounds?.width || !bounds?.height) return normalizePresentationViewport(null, true)
  const frame = presentationWritingFrame(bounds.width, bounds.height)
  const ratio = Number(aspectRatio) > 0 ? Number(aspectRatio)
    : kind === 'slides' || kind === 'pptx' ? 16 / 9 : kind === 'image' ? 4 / 3 : 0.7727
  const pageWidth = frame.slideWidth * Number.parseFloat(presentationFitPageWidth(ratio, kind)) / 100
  const pageHeight = pageWidth / ratio
  const availableWidth = frame.width - 4, availableHeight = frame.height - 4
  const target = fit === 'width' ? availableWidth / pageWidth
    : Math.min(availableWidth / pageWidth, availableHeight / pageHeight)
  // The canonical frame already fits at 1x; do not shrink its writable gutters.
  // Deliberate manual zoom-out remains available through viewport normalization.
  const zoom = clamp(target, 1, BOARD_MAX_ZOOM)
  // Open the top of a magnified portrait page, not its cropped middle.
  const panY = fit === 'width' ? Math.max(0, (pageHeight * zoom - frame.height) / (2 * frame.height) * 1000) : 0
  return normalizePresentationViewport({ zoom, panY, panX: 0 }, true)
}
