// Both saved workspace formats are editable; the underlying document's
// content strokes must survive Clear, Undo and Eraser.
export function isEditableAnnotationStroke(stroke, mode) {
  if (mode !== 'resource') return true
  return stroke?.space === 'workspace-v1' || stroke?.space === 'workspace-v2'
}
export function editableAnnotationStrokes(strokes = [], mode = 'resource') {
  return (strokes || []).filter((stroke) => isEditableAnnotationStroke(stroke, mode))
}
export function retainedAnnotationStrokes(strokes = [], mode = 'resource') {
  return (strokes || []).filter((stroke) => !isEditableAnnotationStroke(stroke, mode))
}
