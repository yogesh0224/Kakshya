import { normalizeWhiteboardBackground } from './whiteboardBackground'
// Immutable whiteboard edit operations for a restricted shared board.
// The parent teaching desk checkpoints the resulting stroke state into the
// normal Django TeachingSession; these functions alone do not persist data.
export function temporaryBoardSheet(number, backgroundStyle = 'grid') {
  if (!Number.isInteger(number) || number < 1) throw new Error('Invalid board number')
  return {
    id: 'board-' + number,
    name: 'Whiteboard ' + number,
    backgroundStyle: normalizeWhiteboardBackground(backgroundStyle),
    strokes: [],
    undo: [],
    redo: [],
  }
}

export function commitTemporaryStrokes(sheet, next) {
  if (!sheet || !Array.isArray(next)) throw new Error('Invalid temporary stroke state')
  return {
    ...sheet,
    strokes: next,
    undo: [...sheet.undo.slice(-39), sheet.strokes],
    redo: [],
  }
}

export function undoTemporaryStrokes(sheet) {
  if (!sheet?.undo?.length) return sheet
  return {
    ...sheet,
    strokes: sheet.undo[sheet.undo.length - 1],
    undo: sheet.undo.slice(0, -1),
    redo: [...sheet.redo, sheet.strokes],
  }
}

export function redoTemporaryStrokes(sheet) {
  if (!sheet?.redo?.length) return sheet
  return {
    ...sheet,
    strokes: sheet.redo[sheet.redo.length - 1],
    redo: sheet.redo.slice(0, -1),
    undo: [...sheet.undo, sheet.strokes],
  }
}
