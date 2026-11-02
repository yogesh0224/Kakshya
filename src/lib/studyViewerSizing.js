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


const SLIDE_FRAME_ASPECT = 16 / 9

// A Class Memory reader must preserve the complete teacher workspace,
// including notes written outside the clean slide frame and unmarked moments.
export function savedWritingWorkspaceAspect(memory, resourceId) {
  const id = String(resourceId || '')
  if (!id || !memory) return SLIDE_FRAME_ASPECT
  let aspect = SLIDE_FRAME_ASPECT
  for (const entry of [...(memory.resourceArtifacts || []), ...(memory.teachingTrace || [])]) {
    if (String(entry?.resourceId || '') !== id) continue
    for (const stroke of entry?.strokes || []) {
      if (stroke?.space !== 'workspace-v2') continue
      const ratio = Number(stroke.workspaceAspectRatio)
      if (Number.isFinite(ratio) && ratio >= SLIDE_FRAME_ASPECT && ratio <= 8) {
        aspect = Math.max(aspect, ratio)
      }
    }
  }
  return aspect
}

// Fit the complete lesson stage. Slide-only cropping would silently remove
// teacher writing; clean slides belong to the separate Materials view.
export function studyLessonStageAspect(materialAspect, workspaceAspect) {
  const slide = Number(materialAspect) > 0 ? Number(materialAspect) : SLIDE_FRAME_ASPECT
  const saved = Number(workspaceAspect)
  return Number.isFinite(saved) && saved > SLIDE_FRAME_ASPECT && saved <= 8
    ? saved : slide
}
