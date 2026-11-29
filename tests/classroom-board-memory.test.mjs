import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assembleBoardMemory, hydrateBoardMemory } from '../src/lib/boardMemorySnapshot.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('whiteboard and resource-page ink round-trip through native memory payload', () => {
  const ink = [{ id: 'mark', points: [{ x: 0.2, y: 0.5 }] }]
  const sheets = [{
    id: 'board-1', name: 'Whiteboard 1', backgroundStyle: 'grid',
    strokes: ink, undo: [[]], redo: [],
  }]
  const resourceId = 'b93b837a-962c-4181-a7d5-c63240481d63'
  const assembled = assembleBoardMemory({
    sheets,
    resourceInk: {
      [resourceId + ':2']: { strokes: ink, undo: [], redo: [] },
    },
    resourcePages: { [resourceId]: 2 },
    visits: [
      { kind: 'whiteboard', id: 'board-1', strokes_snapshot: ink },
      { kind: 'resource', id: resourceId, page: 2 },
    ],
    mode: 'resource', activeId: 'board-1', resourceId,
  })
  assert.deepEqual(assembled.boards[0].strokes, ink)
  assert.equal(assembled.pages[0].page, 2)
  assert.equal(assembled.stage.mode, 'resource')
  assert.equal(JSON.stringify(assembled).includes('"undo"'), false)
  const restored = hydrateBoardMemory({
    ...assembled, revision: 7,
  })
  assert.equal(restored.revision, 7)
  assert.equal(restored.resourcePages[resourceId], 2)
  assert.deepEqual(restored.resourceInk[resourceId + ':2'].strokes, ink)
  assert.deepEqual(restored.sheets[0].strokes, ink)
  assert.deepEqual(restored.sheets[0].undo, [])
  assert.deepEqual(restored.visits[0].strokes_snapshot, ink)
})

test('board-only handoff cannot bypass native Class Memory commit', () => {
  const ui = read('src/components/SharedBoardTeachingDesk.jsx')
  const page = read('src/pages/ClassBoardPage.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  const views = read('backend/classroom_access/teaching_views.py')
  const urls = read('backend/classroom_access/urls.py')
  assert.match(ui, /loadBoardTeachingMemory\(shift\.id\)/)
  assert.match(ui, /checkpointBoardTeachingMemory\(/)
  assert.match(ui, /finishBoardTeachingMemory\(/)
  assert.match(ui, /if \(!await flushCheckpoint\(\)\) return/)
  assert.match(ui, /onFinish\(shift, result\.data\)/)
  assert.match(page, /if \(!receipt\?\.saved \|\| !receipt\?\.memory_id \|\| !receipt\?\.ended\)/)
  assert.doesNotMatch(page, /endBoardTeacher\(/)
  assert.match(views, /Save and hand over through the Class Memory finish action/)
  assert.match(urls, /BoardMemoryFinishView\.as_view\(\)/)
  assert.match(api, /expected_revision: expectedRevision/)
})

test('board writes use existing teaching persistence and room/PIN checks', () => {
  const backend = read('backend/classroom_access/board_memory.py')
  const claim = read('backend/classroom_access/teaching_services.py')
  const personal = read('backend/teaching/views.py')
  assert.match(claim, /start_teaching_session\(/)
  assert.match(backend, /upsert_annotation_document\(/)
  assert.match(backend, /append_moment\(/)
  assert.match(backend, /end_teaching_session\(/)
  assert.match(backend, /end_shift_teacher\(/)
  assert.match(backend, /BoardRevisionConflict/)
  assert.match(backend, /current_board_material_owner\(/)
  assert.match(backend, /pin|room|board/i)
  assert.match(personal, /session\.current_stage\.get\("board_turn"\)/)
})

test('an unacknowledged checkpoint cannot be presented as a successful save', () => {
  const ui = read('src/components/SharedBoardTeachingDesk.jsx')
  assert.match(ui, /setSaveState\('error'\)/)
  assert.match(ui, /setSaveError\(result\.error/)
  assert.match(ui, /Class Memory checkpoint:/)
  assert.match(ui, /Save failed — handoff blocked/)
  assert.match(ui, /revisionRef\.current = result\.data\.revision/)
})

test('checkpoint comparison reuses the encoded snapshot and acknowledges the submitted revision', () => {
  const ui = read('src/components/SharedBoardTeachingDesk.jsx')
  assert.match(ui, /const checkpoint = useMemo\(\(\) => \(\{ snapshot, encoded: JSON\.stringify\(snapshot\) \}\), \[snapshot\]\)/)
  assert.match(ui, /const snapshotJson = checkpoint\.encoded/)
  assert.match(ui, /latestCheckpointRef\.current = checkpoint/)
  const flush = ui.slice(ui.indexOf('const flushCheckpoint ='), ui.indexOf('const selectedResource ='))
  assert.ok(flush.includes('while (true)'))
  assert.match(flush, /while \(true\) \{\s*const \{ snapshot: pending, encoded \} = latestCheckpointRef\.current/)
  assert.doesNotMatch(flush, /JSON\.stringify/)
  assert.match(flush, /if \(encoded === acknowledgedRef\.current\)/)
  assert.match(flush, /await checkpointBoardTeachingMemory\(\s*shift\.id, pending, revisionRef\.current,/)
  assert.match(flush, /if \(!result\.ok\) \{[\s\S]*?return false[\s\S]*?revisionRef\.current = result\.data\.revision\s*acknowledgedRef\.current = encoded/)
  assert.match(ui, /if \(!await flushCheckpoint\(\)\) return\s*const latest = latestCheckpointRef\.current\.snapshot/)
  assert.match(ui, /finishBoardTeachingMemory\(\s*shift\.id, latest, revisionRef\.current,/)
})


test('board checkpoint batches existing keys under the lesson lock without bypassing identity checks', () => {
  const source = read('backend/classroom_access/board_memory.py')
  const checkpoint = source.slice(source.indexOf('def checkpoint_board_memory('), source.indexOf('def finish_board_memory('))
  assert.match(checkpoint, /board_lesson\(shift=authorized, teacher=teacher, state=state, for_update=True\)/)
  assert.match(checkpoint, /existing_boards = \{[\s\S]*?session\.whiteboards\.filter\(\s*client_key__in=/)
  assert.match(checkpoint, /row = existing_boards\.get\(sheet\["id"\]\)\s*if row is None:\s*row, _ = create_whiteboard/)
  assert.ok(checkpoint.lastIndexOf('upsert_annotation_document(') < checkpoint.indexOf('existing_moments ='))
  assert.match(checkpoint, /existing_moments = \{[\s\S]*?session\.moments\.filter\(\s*client_key__in=visit_keys/)
  assert.match(checkpoint, /moment = existing_moments\.get\(client_key\)/)
  assert.match(checkpoint, /item = _resource_or_denied\(shift, teacher, visit\["id"\]\)\s*if moment is None:/)
  assert.match(checkpoint, /if \(moment\.kind != visit\["kind"\][\s\S]*?Teaching visit identity changed/)
  assert.match(checkpoint, /apply_viewport_updates\(session, viewport_updates\)/)
})


test('checkpoint compares requested annotation documents in one batch under the session lock', () => {
  const source = read('backend/classroom_access/board_memory.py')
  const checkpoint = source.slice(source.indexOf('def checkpoint_board_memory('), source.indexOf('def finish_board_memory('))
  assert.ok(checkpoint.indexOf('if session.revision != expected_revision:') < checkpoint.indexOf('annotation_targets = []'))
  assert.match(checkpoint, /item = _resource_or_denied\(shift, teacher, entry\["resourceId"\]\)/)
  assert.match(checkpoint, /existing_documents = \{[\s\S]*?session\.annotation_documents\.filter\(\s*target_key__in=\[target\["target_key"\] for target in annotation_targets\]/)
  assert.doesNotMatch(checkpoint, /annotation_documents\.filter\(target_key=key\)\.first\(\)/)
  assert.match(checkpoint, /old = existing_documents\.get\(key\)\s*if old is None or old\.strokes != target\["strokes"\]:/)
  assert.match(checkpoint, /existing_documents\[key\] = upsert_annotation_document\(\s*session=session,\s*expected_revision=old\.revision if old else 0,\s*\*\*target,/)
  assert.ok(checkpoint.indexOf('existing_documents[key] = upsert_annotation_document(') < checkpoint.indexOf('existing_moments ='))
})


test('experimental server delta path is off by default and shares native locked persistence', () => {
  const settings = read('backend/kakshya/settings.py')
  const backend = read('backend/classroom_access/board_memory.py')
  const views = read('backend/classroom_access/board_memory_views.py')
  assert.match(settings, /KAKSHYA_BOARD_CHECKPOINT_DELTA_ENABLED = False/)
  assert.match(backend, /if not _delta_enabled\(\) or allow_finalization or payload is not None:/)
  const save = backend.slice(backend.indexOf('def checkpoint_board_memory('), backend.indexOf('def finish_board_memory('))
  const lock = save.indexOf('session = board_lesson(shift=authorized, teacher=teacher, state=state, for_update=True)')
  const conflict = save.indexOf('if session.revision != expected_revision:')
  const proof = save.indexOf('base = recover_verified_base(')
  const rebuild = save.indexOf('payload = reconstruct_checkpoint(')
  const validate = save.lastIndexOf('boards, pages, visits = validate_checkpoint(payload)')
  const write = save.indexOf('annotation_targets = []')
  const acknowledge = save.indexOf('token = issue_base_token(')
  assert.ok(lock >= 0 && lock < conflict && conflict < proof && proof < rebuild && rebuild < validate && validate < write)
  assert.ok(save.indexOf('session.save(update_fields=["current_stage", "revision"])') < acknowledge)
  assert.match(save, /if _delta_enabled\(\) and not allow_finalization and \(request_base is True or delta is not None\):/)
  assert.match(views, /"code": "checkpoint_base_mismatch"/)
  assert.match(views, /Finishing a lesson requires a full checkpoint/)
  assert.match(read('src/lib/boardCheckpointController.js'), /BOARD_INCREMENTAL_CHECKPOINTS_ENABLED = false/)
  const desk = read('src/components/SharedBoardTeachingDesk.jsx')
  assert.match(desk, /if \(BOARD_INCREMENTAL_CHECKPOINTS_ENABLED\) \{/)
  assert.match(desk, /incrementalRef\.current = createBoardCheckpointController\(/)
  assert.match(desk, /if \(controller && incrementalRef\.current !== controller\) return false/)
  assert.doesNotMatch(desk, /planCheckpointDelta|base_token/)
})
