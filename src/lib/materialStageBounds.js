import { presentationContentWidth } from './presentationViewport.js'

const STAGE_RATIO = 16 / 9
const MARGIN = 18

function wholeStage() {
  return { xMin: 0, yMin: 0, xMax: 1000, yMax: 1000, aspectRatio: STAGE_RATIO }
}

// The teacher's slide is centered within a 16:9 teaching canvas, padded by
// 3.5% of stage width. A saved workspace-v1 stroke uses a 1000x1000 stage
// coordinate system. Crop to the union of actual material AND teacher ink;
// never clip a handwritten explanation outside the slide.
export function materialStageBounds(aspectRatio, resourceKind = 'slides', strokes = []) {
  const fallback = ['slides', 'pptx'].includes(resourceKind)
    ? STAGE_RATIO : resourceKind === 'image' ? 4 / 3 : 0.7727
  const ratio = Number(aspectRatio) > 0 ? Number(aspectRatio) : fallback
  // The original stage's padding is 3.5% of its width on every side.
  const paddedWidthFraction = 0.93
  const paddedHeightFraction = 1 - 0.07 * STAGE_RATIO
  const contentWidth = Number.parseFloat(presentationContentWidth(ratio, resourceKind)) / 100
  const fractionWidth = Math.min(
    paddedWidthFraction * contentWidth,
    paddedHeightFraction * ratio / STAGE_RATIO,
  )
  const fractionHeight = fractionWidth * STAGE_RATIO / ratio

  let xMin = 500 - fractionWidth * 500
  let xMax = 500 + fractionWidth * 500
  let yMin = 500 - fractionHeight * 500
  let yMax = 500 + fractionHeight * 500

  for (const stroke of strokes || []) {
    // Unknown stroke geometry must not be discarded.
    if (!Array.isArray(stroke?.points) || !stroke.points.length) return wholeStage()
    for (const point of stroke.points) {
      const x = Number(point?.x), y = Number(point?.y)
      if (!Number.isFinite(x) || !Number.isFinite(y)
        || x < 0 || x > 1000 || y < 0 || y > 1000) return wholeStage()
      xMin = Math.min(xMin, x)
      xMax = Math.max(xMax, x)
      yMin = Math.min(yMin, y)
      yMax = Math.max(yMax, y)
    }
  }

  xMin = Math.max(0, xMin - MARGIN)
  xMax = Math.min(1000, xMax + MARGIN)
  yMin = Math.max(0, yMin - MARGIN)
  yMax = Math.min(1000, yMax + MARGIN)
  return {
    xMin, xMax, yMin, yMax,
    aspectRatio: STAGE_RATIO * (xMax - xMin) / (yMax - yMin),
  }
}
