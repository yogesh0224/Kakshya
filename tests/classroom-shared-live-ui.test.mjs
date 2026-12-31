import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createBoundedReadPoll } from '../src/lib/boundedReadPoll.js'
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
    'PresenterToolbar', 'WhiteboardStage', 'AnnotationLayer',
  ]) {
    assert.match(live, new RegExp('export function ' + component + '\\('))
    assert.match(board, new RegExp('<' + component + '(?:\\s|>)'))
  }
  assert.match(day, /if \(view\.mode === 'teaching'\) return <SharedBoardTeachingDesk/)
  assert.match(classBoard, /if \(lobby && boardView\.mode === 'teaching'\)/)
  assert.match(board, /<TeachingSaveIndicator state=\{visibleSaveState\}/)
  assert.match(live, /memorySaveState === 'board-ephemeral'/)
  assert.doesNotMatch(board, /startServerTeachingSession|fetchActiveTeachingSession|requestKakshya|hydrateClassResources|localStorage/)
  assert.doesNotMatch(board, /TeachingSaveIndicator state="saved"/)
})

test('shared smartboard uses a touch-first bottom dock without leaking private APIs', () => {
  const privateDesk = read('src/pages/LiveTeachingPage.jsx')
  const board = read('src/components/SharedBoardTeachingDesk.jsx')
  const resource = read('src/components/BoardTeacherResourceStage.jsx')
  assert.match(privateDesk, /materialsOpen, setMaterialsOpen\] = useState\(!classroomTeaching\)/)
  const dock = read('src/components/BoardSessionDock.jsx')
  assert.match(privateDesk, /classroomTeaching && <BoardSessionDock/)
  assert.match(privateDesk, /boardDock=\{classroomTeaching\} dockTarget=\{dockTarget\}/)
  assert.match(privateDesk, /boardTouch=\{classroomTeaching\} palmErase=\{palmErase\}/)
  assert.match(privateDesk, /boardPresentation=\{classroomTeaching\}/)
  assert.match(board, /<BoardSessionDock/)
  assert.match(dock, /<nav aria-label="Classroom board controls"/)
  assert.match(board, /mode="whiteboard" classroom boardDock/)
  assert.match(board, /focusMode=\{presentationFocus && mode === 'whiteboard'\}/)
  assert.match(board, /focusMode=\{presentationFocus && mode === 'resource'\}/)
  assert.match(resource, /mode="resource" classroom boardDock/)
  assert.match(resource, /focusMode=\{focusMode\}/)
  assert.match(board, /inkSettings=\{inkSettings\}/)
  assert.match(resource, /boardTouch palmErase=\{palmErase\}/)
  assert.match(board, /<TeachingSurfaceSwitcher compact touch/)
  assert.match(board, /No materials shared with this class/)
  assert.match(board, /resource=\{null\} resources=\{materials\} boards=\{sheets\}/)
  assert.match(board, /onSelectResource=\{\(id\) => onMaterialEvent\('select', id\)\}/)
  assert.match(read('src/components/TeachingSurfaceSwitcher.jsx'), /emptyResourceMessage/)
  assert.match(board, /<TeachingSaveIndicator state=\{visibleSaveState\} compact/)
  assert.match(dock, /aria-label="Exit presentation focus"/)
  assert.match(board, /ownedFullscreenRef\.current/)
  assert.match(board, /document\.addEventListener\('fullscreenchange'/)
  assert.match(board, /loadBoardTeacherMaterials\(shift\.id, signal, shift\.independent\)/)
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
  assert.match(board, /<TeachingSaveIndicator state=\{visibleSaveState\}/)
  assert.match(board, /finishBoardTeachingMemory\(/)
  assert.match(board, /checkpointBoardTeachingMemory\(/)
  assert.match(board, /loadBoardTeachingMemory\(/)
  assert.match(board, /loadBoardTeacherMaterials\(shift\.id, signal, shift\.independent\)/)
  assert.match(board, /<BoardTeacherResourceStage/)
  assert.match(board, /Finish & hand over/)
  assert.match(resource, /loadBoardTeacherMaterialPreview\(\{\s*id: shift\.id, independent: shift\.independent, current_teacher_id: shift\.current_teacher_id,\s*teaching_started_at: shift\.teaching_started_at,\s*\}, resourceId\)/)
  assert.match(resource, /<PresentationWorkspace/)
  assert.match(resource, /<ResourceDocumentSurface/)
  assert.match(resource, /<AnnotationLayer/)
  assert.match(live, />\s*Not saved\s*</)
  assert.doesNotMatch(board, /startServerTeachingSession|fetchActiveTeachingSession|requestKakshya|hydrateClassResources|localStorage/)
})


test('material read poll suppresses overlap and allows the next completed read', async () => {
  const releases = []
  const poll = createBoundedReadPoll((signal, initial) => new Promise(resolve => {
    releases.push({ resolve, signal, initial })
  }), 30000)
  const first = poll.run(true)
  await poll.run(false)
  assert.equal(releases.length, 1)
  assert.equal(releases[0].initial, true)
  releases[0].resolve('first')
  assert.equal(await first, 'first')
  const second = poll.run(false)
  assert.equal(releases.length, 2)
  assert.equal(releases[1].initial, false)
  releases[1].resolve('second')
  assert.equal(await second, 'second')
  poll.stop()
  await poll.run()
  assert.equal(releases.length, 2)
})

test('material read poll aborts on cleanup and recovers after a deadline', async () => {
  let calls = 0
  const poll = createBoundedReadPoll(signal => new Promise(resolve => {
    calls++
    signal.addEventListener('abort', () => resolve('aborted'), { once: true })
  }), 10)
  assert.equal(await poll.run(), 'aborted')
  const next = poll.run()
  assert.equal(calls, 2)
  poll.stop()
  assert.equal(await next, 'aborted')
  await poll.run()
  assert.equal(calls, 2)
})

test('board material polling retains its authorization interval and aborts on turn cleanup', () => {
  const board = read('src/components/SharedBoardTeachingDesk.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  assert.match(board, /createBoundedReadPoll\(async \(signal, initial = false\)/)
  assert.match(board, /loadBoardTeacherMaterials\(shift\.id, signal, shift\.independent\)/)
  assert.match(board, /\}, 30000\)\s*void materialPoll\.run\(true\)/)
  assert.match(board, /setInterval\(\(\) => \{ void materialPoll\.run\(false\) \}, 15000\)/)
  assert.match(board, /mounted = false\s*window\.clearInterval\(timer\)\s*materialPoll\.stop\(\)/)
  assert.match(board, /result\.status === 401 \|\| result\.status === 403/)
  assert.match(api, /loadBoardTeacherMaterials = \(shiftId, signal, independent\) => board\(boardMaterialRoot\(shiftId, independent\), \{ signal \}\)/)
  const deadline = read('src/lib/boardRequestDeadline.js')
  assert.match(api, /return withBoardRequestDeadline\(async \(context\) => \{/)
  assert.match(api, /signal: context\.signal/)
  assert.match(api, /\}, \{ signal, timeoutMs, write \}\)/)
  assert.match(deadline, /signal\?\.addEventListener\('abort', abort, \{ once: true \}\)/)
  assert.match(deadline, /const abort = \(\) => controller\.abort\(\)/)
  assert.match(deadline, /signal: controller\.signal/)
  assert.match(deadline, /signal\?\.removeEventListener\('abort', abort\)/)
})

import { boardContactTool, boardPalmEraserRadius, isPalmContactNearPen } from '../src/lib/inkStroke.js'
import { normalizeEraserRadius, BOARD_MAX_ERASER_RADIUS } from '../src/lib/annotationEraser.js'
const rect = { width: 1000, height: 1000 }
const touch = { pointerType: 'touch', isPrimary: true, button: 0, width: 50, height: 40 }
test('broad board touches never turn writing tools into erasers', () => {
  const broad = boardPalmEraserRadius(touch, rect)
  for (const enabled of [true, false]) {
    for (const tool of ['pen', 'highlight']) {
      assert.equal(boardContactTool(tool, broad, enabled), null)
      for (const event of [{ ...touch, pointerType: 'pen' }, { ...touch, width: 1, height: 1 }]) {
        assert.equal(boardContactTool(tool, boardPalmEraserRadius(event, rect), enabled), tool)
      }
    }
    assert.equal(boardContactTool('eraser', null, enabled), 'eraser')
    assert.equal(boardContactTool('eraser', broad, enabled), enabled ? 'eraser' : null)
  }
})

test('only broad primary touch supplies a board eraser radius', () => {
  assert.equal(boardPalmEraserRadius(touch, rect), 25)
  for (const event of [{ ...touch, width: 1, height: 1 }, {...touch, width: 15}, {...touch, pointerType: 'pen'}, {...touch, pointerType: 'mouse'}, {...touch, isPrimary: false}]) {
    assert.equal(boardPalmEraserRadius(event, rect), null)
  }
  assert.equal(boardPalmEraserRadius(touch, { width: 0, height: 1000 }), null)
  assert.equal(boardPalmEraserRadius(touch, rect, '0 0 2000 1000'), 50)
  assert.equal(boardPalmEraserRadius({ ...touch, width: 500, height: 500 }, rect), 100)
  assert.equal(isPalmContactNearPen(touch, { activePointerId: 2 }), true)
})
test('board eraser supports large tips without changing private teaching default limit', () => {
  assert.equal(normalizeEraserRadius(85), 40)
  assert.equal(normalizeEraserRadius(85, BOARD_MAX_ERASER_RADIUS), 85)
  assert.equal(normalizeEraserRadius(120, BOARD_MAX_ERASER_RADIUS), 100)
})

test('new shared sheets inherit the active sheet theme without changing earlier sheets', () => {
  const previous = temporaryBoardSheet(1, 'dark')
  const next = temporaryBoardSheet(2, previous.backgroundStyle)
  assert.equal(next.backgroundStyle, 'dark')
  assert.equal(temporaryBoardSheet(3, 'invalid').backgroundStyle, 'grid')
  assert.notEqual(next.id, previous.id)
  assert.deepEqual(next.strokes, [])
})

test('physical board keeps a single dock at scaled display widths', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  const desk = readFileSync(new URL('../src/components/SharedBoardTeachingDesk.jsx', import.meta.url), 'utf8')
  assert.match(css, /\.board-session-dock\s*\{ display:grid; grid-template-columns:auto minmax\(0,1fr\) auto;/)
  assert.doesNotMatch(css, /\.board-session-dock[^}]*overflow-x:\s*(auto|scroll)/)
  const dock = read('src/components/BoardSessionDock.jsx')
  assert.match(dock, /aria-label="Whiteboard"[^>]*[\s\S]*?<span>Whiteboard<\/span>/)
  assert.match(desk, /finishLabel="Finish & hand over"/)
  assert.match(dock, /aria-label=\{finishLabel\}[^>]*>Finish<\/button>/)
  const toolbar = read('src/pages/LiveTeachingPage.jsx')
  assert.match(toolbar, /aria-label="More board tools"/)
  assert.match(toolbar, /onGoToPage\?\.\(value\)/)
  assert.doesNotMatch(desk, /<header aria-label="Current lesson"/)
})
