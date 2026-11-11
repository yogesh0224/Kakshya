import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  temporaryBoardSheet, commitTemporaryStrokes,
  undoTemporaryStrokes, redoTemporaryStrokes,
} from '../src/lib/sharedBoardInk.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('shared appliance mounts the same teaching desk controls as the original live page', () => {
  const live = read('src/pages/LiveTeachingPage.jsx')
  const board = read('src/components/SharedBoardTeachingDesk.jsx')
  const classBoard = read('src/pages/ClassBoardPage.jsx')
  const day = read('src/components/ClassBoardDayView.jsx')
  for (const component of [
    'LiveTopBar', 'DeskRail', 'PresenterToolbar', 'WhiteboardStage', 'AnnotationLayer',
  ]) {
    assert.match(live, new RegExp('export function ' + component + '\\('))
    assert.match(board, new RegExp('<' + component + '(?:\\s|>)'))
  }
  assert.match(day, /if \(view\.mode === 'teaching'\) return <SharedBoardTeachingDesk/)
  assert.match(classBoard, /if \(lobby && boardView\.mode === 'teaching'\)/)
  assert.match(board, /memorySaveState=\{visibleSaveState\}/)
  assert.match(live, /memorySaveState === 'board-ephemeral'/)
  assert.doesNotMatch(board, /startServerTeachingSession|fetchActiveTeachingSession|requestKakshya|hydrateClassResources|localStorage/)
  assert.doesNotMatch(board, /TeachingSaveIndicator state="saved"/)
})

test('shared smartboard matches the private classroom focus layout without leaking private APIs', () => {
  const privateDesk = read('src/pages/LiveTeachingPage.jsx')
  const board = read('src/components/SharedBoardTeachingDesk.jsx')
  const resource = read('src/components/BoardTeacherResourceStage.jsx')
  assert.match(privateDesk, /materialsOpen, setMaterialsOpen\] = useState\(!classroomTeaching\)/)
  assert.match(board, /materialsOpen, setMaterialsOpen\] = useState\(false\)/)
  assert.doesNotMatch(board, /if \(initial && incoming\.length\) setMaterialsOpen\(true\)/)
  assert.match(board, /\{!presentationFocus && <LiveTopBar/)
  assert.match(board, /focusMode=\{presentationFocus && mode === 'whiteboard'\}/)
  assert.match(board, /focusMode=\{presentationFocus && mode === 'resource'\}/)
  assert.match(board, /focusSurfaceControls=\{mode === 'resource' \? focusSurfaceControls : null\}/)
  assert.match(resource, /focusMode=\{focusMode\}/)
  assert.match(resource, /focusSurfaceControls=\{focusSurfaceControls\}/)
  assert.match(board, /<TeachingSurfaceSwitcher compact/)
  assert.match(board, /No materials shared with this class/)
  assert.match(board, /resource=\{null\} resources=\{materials\} boards=\{sheets\}/)
  assert.match(board, /onSelectResource=\{\(id\) => onMaterialEvent\('select', id\)\}/)
  assert.match(read('src/components/TeachingSurfaceSwitcher.jsx'), /emptyResourceMessage/)
  assert.match(board, /<TeachingSaveIndicator state=\{visibleSaveState\} compact/)
  assert.match(board, /aria-label="Exit presentation focus"/)
  assert.match(board, /ownedFullscreenRef\.current/)
  assert.match(board, /document\.addEventListener\('fullscreenchange'/)
  assert.match(board, /loadBoardTeacherMaterials\(shift\.id\)/)
  assert.match(board, /checkpointBoardTeachingMemory\(/)
  assert.doesNotMatch(board, /hydrateClassResources|localStorage|requestKakshya/)
})

test('temporary sheets are separate and deterministic', () => {
  const one = temporaryBoardSheet(1)
  const two = temporaryBoardSheet(2)
  assert.notEqual(one.id, two.id)
  assert.equal(one.name, 'Whiteboard 1')
  assert.equal(one.backgroundStyle, 'grid')
  assert.deepEqual(one.strokes, [])
  assert.throws(() => temporaryBoardSheet(0))
})

test('ink edits remain immutable and undo/redo restore the right revision', () => {
  const base = temporaryBoardSheet(1)
  const ink1 = { id: 'one', tool: 'pen', points: [{ x: 100, y: 200 }] }
  const ink2 = { id: 'two', tool: 'highlight', points: [{ x: 300, y: 400 }] }
  const first = commitTemporaryStrokes(base, [ink1])
  const second = commitTemporaryStrokes(first, [ink1, ink2])
  const undone = undoTemporaryStrokes(second)
  assert.deepEqual(undone.strokes, [ink1])
  assert.deepEqual(undone.undo, [[]])
  const redone = redoTemporaryStrokes(undone)
  assert.deepEqual(redone.strokes, [ink1, ink2])
  const edited = commitTemporaryStrokes(undone, [])
  assert.deepEqual(edited.redo, [])
  assert.deepEqual(base.strokes, [])
  assert.deepEqual(first.strokes, [ink1])
  assert.equal(undoTemporaryStrokes(base), base)
  assert.equal(redoTemporaryStrokes(base), base)
})

test('shared board truthfully labels unsaved annotations and loads only its teacher class materials', () => {
  const board = read('src/components/SharedBoardTeachingDesk.jsx')
  const live = read('src/pages/LiveTeachingPage.jsx')
  const resource = read('src/components/BoardTeacherResourceStage.jsx')
  assert.match(board, /Class Memory checkpoint:/)
  assert.match(board, /finishBoardTeachingMemory\(/)
  assert.match(board, /checkpointBoardTeachingMemory\(/)
  assert.match(board, /loadBoardTeachingMemory\(/)
  assert.match(board, /loadBoardTeacherMaterials\(shift\.id\)/)
  assert.match(board, /<BoardTeacherResourceStage/)
  assert.match(board, /Finish & hand over/)
  assert.match(resource, /loadBoardTeacherMaterialPreview\(shift\.id, resourceId\)/)
  assert.match(resource, /<PresentationWorkspace/)
  assert.match(resource, /<ResourceDocumentSurface/)
  assert.match(resource, /<AnnotationLayer/)
  assert.match(live, />\s*Not saved\s*</)
  assert.doesNotMatch(board, /startServerTeachingSession|fetchActiveTeachingSession|requestKakshya|hydrateClassResources|localStorage/)
})
