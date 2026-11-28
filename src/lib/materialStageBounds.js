import { presentationContentWidth, presentationFitPageWidth } from './presentationViewport.js'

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


// A lesson may show the same document several times with different ink.
// Compute ONE read-only crop for the entire document, including strokes from
// every captured visit/page. Changing moments or toggling writing must not
// resize the document. This is derived only from the authorized memory.
export function lessonMaterialBounds(memory, resourceId, aspectRatio, resourceKind = 'slides') {
  if (!memory || !resourceId) return null
  const matches = (item) => String(item?.resourceId || '') === String(resourceId)
  const ink = []
  for (const artifact of memory.resourceArtifacts || []) {
    if (matches(artifact)) ink.push(...(artifact.strokes || []).filter(
      (stroke) => stroke?.space === 'workspace-v1',
    ))
  }
  for (const entry of memory.teachingTrace || []) {
    if (entry?.kind === 'resource' && matches(entry)) {
      ink.push(...(entry.strokes || []).filter(
        (stroke) => stroke?.space === 'workspace-v1',
      ))
    }
  }
  // Clean/legacy documents without stage ink are rendered at their native
  // aspect ratio; the extra classroom stage isn't needed.
  if (!ink.length) return null
  return materialStageBounds(aspectRatio, resourceKind, ink)
}

// Canonical 16:9 stage used by live workspace-v2 marks. Fit the union of
// material and stage ink, not a second landscape stage inside a portrait box.
export function replayMaterialBounds(memory, resourceId, page, aspectRatio, resourceKind = 'pdf') {
  if (!memory || !resourceId || resourceKind === 'link') return null
  const entries = [...(memory.resourceArtifacts || []), ...(memory.teachingTrace || [])]
    .filter(item => String(item?.resourceId || '') === String(resourceId))
  const stageStrokes = item => (item.strokes || []).filter(stroke =>
    stroke?.space === 'workspace-v1' || stroke?.space === 'workspace-v2')
  const stageInk = entries.flatMap(stageStrokes)
  if (!stageInk.length) return null
  const currentInk = entries.filter(item => Number(item.page || 1) === Number(page || 1)).flatMap(stageStrokes)
  const modern = stageInk.some(stroke => stroke.space === 'workspace-v2')
  const fallback = ['slides','pptx'].includes(resourceKind) ? STAGE_RATIO : resourceKind === 'image' ? 4/3 : 0.7727
  const ratio = Number.isFinite(Number(aspectRatio)) && Number(aspectRatio) > 0 ? Number(aspectRatio) : fallback
  const pageWidth = modern ? presentationFitPageWidth(ratio, resourceKind) : presentationContentWidth(ratio, resourceKind)
  const width = Number.parseFloat(pageWidth) * 10
  const height = width * STAGE_RATIO / ratio
  let xMin = 500 - width/2, xMax = 500 + width/2
  let yMin = 500 - height/2, yMax = 500 + height/2
  for (const stroke of currentInk) {
    if (!Array.isArray(stroke.points) || !stroke.points.length) {
      xMin=Math.min(xMin,0); xMax=Math.max(xMax,1000)
      yMin=Math.min(yMin,0); yMax=Math.max(yMax,1000)
      continue
    }
    for (const point of stroke.points) {
      const x=Number(point?.x), y=Number(point?.y)
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < -3000 || x > 4000 || y < -1000 || y > 2000) {
        xMin=Math.min(xMin,0); xMax=Math.max(xMax,1000)
        yMin=Math.min(yMin,0); yMax=Math.max(yMax,1000)
        continue
      }
      xMin=Math.min(xMin,x); xMax=Math.max(xMax,x)
      yMin=Math.min(yMin,y); yMax=Math.max(yMax,y)
    }
  }
  // Leave room for round stroke caps, including notes beyond 0..1000.
  const margin=28
  xMin-=margin; xMax+=margin; yMin-=margin; yMax+=margin
  return {xMin,xMax,yMin,yMax,aspectRatio:STAGE_RATIO*(xMax-xMin)/(yMax-yMin),pageWidth,modern}
}
