/**
 * Fit the canonical 16:9 teaching workspace inside the student's available
 * stage without scrolling. Scaling its outer box preserves existing 0..1000
 * annotation coordinates and teacher-controlled pan/zoom transforms.
 */
// Use a stable design width and scale the entire slide. This scales PPTX
// fonts together with percentage-positioned text boxes and annotations.
export const STUDENT_STAGE_REFERENCE_WIDTH = 960
export const STUDENT_STAGE_REFERENCE_HEIGHT = 540

export function studentStageScale(fittedWidth) {
  const width = Number(fittedWidth)
  return Number.isFinite(width) && width > 0
    ? width / STUDENT_STAGE_REFERENCE_WIDTH
    : 1
}

export function fitStudentStage(width, height, aspectRatio = 16 / 9, inset = 24) {
  const w = Number(width)
  const h = Number(height)
  const ratio = Number(aspectRatio)
  const gutter = Math.max(0, Number(inset) || 0)

  if (!Number.isFinite(w) || !Number.isFinite(h) ||
      !Number.isFinite(ratio) || ratio <= 0 || w <= gutter || h <= gutter) {
    return { width: 0, height: 0 }
  }

  const fittedWidth = Math.min(w - gutter, (h - gutter) * ratio)
  return {
    width: Math.floor(fittedWidth),
    height: Math.floor(fittedWidth / ratio),
  }
}
