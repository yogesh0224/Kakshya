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
  assert.match(ui, /loadBoardTeachingMemory\(shift\.id, shift\.independent\)/)
  assert.match(ui, /checkpointBoardTeachingMemory\(/)
  assert.match(ui, /finishBoardTeachingMemory\(/)
  assert.match(ui, /if \(!await flushCheckpoint\(\)\) return/)
  assert.match(ui, /onFinish\(shift, result\.data\)/)
  assert.match(page, /if \(!receipt\?\.saved \|\| !receipt\?\.memory_id \|\| !receipt\?\.ended\)/)
  assert.doesNotMatch(page, /endBoardTeacher\(/)
  assert.match(views, /Save and hand over through the Class Memory finish action/)
  assert.match(urls, /BoardMemoryFinishView\.as_view\(\)/)
  assert.match(api, /expected_revision: expectedRevision, expected_session_id: expectedSessionId/)
  assert.equal((api.match(/expected_session_id: expectedSessionId/g) || []).length, 2)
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
  assert.match(ui, /<TeachingSaveIndicator state=\{visibleSaveState\}/)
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
  assert.match(flush, /while \(true\) \{\s*const submitted = pendingCheckpointRef.current \|\| latestCheckpointRef.current\s*const \{ snapshot: pending, encoded \} = submitted/)
  assert.doesNotMatch(flush, /JSON\.stringify/)
  assert.match(flush, /boardCheckpointAction\(encoded, acknowledgedRef\.current, uncertainWriteRef\.current, explicitRetry\)/)
  assert.match(flush, /if \(action === 'clean'\)/)
  assert.match(flush, /await checkpointBoardTeachingMemory\(\s*shift\.id, pending, expectedRevision, expectedLessonId,/)
  assert.match(flush, /const expectedRevision = pendingCheckpointRef.current\?\.revision \?\? revisionRef.current/)
  assert.match(flush, /const expectedLessonId = pendingCheckpointRef.current\?\.sessionId \?\? lessonIdRef.current/)
  assert.match(flush, /if \(!result\.ok\) \{[\s\S]*?return false/)
  assert.match(flush, /if \(!validBoardCheckpointReceipt\(result\.data, expectedLessonId, expectedRevision\)\) \{[\s\S]*?return false\s*\}\s*revisionRef\.current = result\.data\.revision\s*acknowledgedRef\.current = encoded/)
  const finish = ui.slice(ui.indexOf('const finish = async'), ui.indexOf('const index = Math.max', ui.indexOf('const finish = async')))
  const flushGuard = finish.indexOf('if (!await flushCheckpoint()) return')
  const identityGuard = finish.indexOf('if (lessonIdRef.current !== expectedLessonId)')
  const reference = finish.indexOf('const marker = createBoardFinishMarker(shift.id, expectedLessonId, revisionRef.current)')
  const persisted = finish.indexOf('if (!marker || (!shift.independent && !writeBoardFinishMarker(marker)))')
  const snapshot = finish.indexOf('const latest = { ...latestCheckpointRef.current.snapshot, finish_attempt_id: marker.attemptId }')
  const dispatch = finish.indexOf('await finishBoardTeachingMemory(')
  assert.ok(flushGuard >= 0 && flushGuard < identityGuard && identityGuard < reference && reference < persisted && persisted < snapshot && snapshot < dispatch)
  assert.match(finish, /if \(!marker \|\| \(!shift\.independent && !writeBoardFinishMarker\(marker\)\)\) \{[\s\S]*?return\s*\}/)
  assert.match(finish, /finalAttempt = \{ shift, snapshot: latest, revision: revisionRef.current, sessionId: expectedLessonId, marker \}/)
  assert.match(ui, /finishBoardTeachingMemory\(\s*shift\.id, latest, finalAttempt.revision, expectedLessonId,/)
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

test('board checkpoint schedule preserves normal quiet debounce and bounds continuous edits', async () => {
  const { createBoardCheckpointSchedule } = await import('../src/lib/boardCheckpointScheduling.js')
  let now = 0
  const schedule = createBoardCheckpointSchedule(() => now)
  assert.equal(schedule.delay(), 650)
  for (now = 200; now <= 2200; now += 200) assert.equal(schedule.delay(), 650)
  now = 2500
  assert.equal(schedule.delay(), 500)
  now = 2999
  assert.equal(schedule.delay(), 1)
  now = 3000
  assert.equal(schedule.delay(), 0)
  now = 5000
  assert.equal(schedule.delay(), 0)
  schedule.reset()
  assert.equal(schedule.delay(), 650)
})

test('clean state or explicit flush resets checkpoint deadline without retrying', async () => {
  const { createBoardCheckpointSchedule } = await import('../src/lib/boardCheckpointScheduling.js')
  let now = 5000
  const schedule = createBoardCheckpointSchedule(() => now)
  assert.equal(schedule.delay(), 650)
  now += 2800
  assert.equal(schedule.delay(), 200)
  schedule.reset()
  assert.equal(schedule.delay(), 650)
  now = 4000
  assert.equal(schedule.delay(), 650)
})

test('checkpoint receipt must acknowledge exact next revision and same lesson', async () => {
  const { validBoardCheckpointReceipt } = await import('../src/lib/boardCheckpointScheduling.js')
  const valid = { saved: true, session_id: 'lesson-a', revision: 8 }
  assert.equal(validBoardCheckpointReceipt(valid, 'lesson-a', 7), true)
  for (const data of [null, {}, { ...valid, saved: false }, { ...valid, saved: 1 },
    { ...valid, session_id: 'lesson-b' }, { ...valid, revision: 7 },
    { ...valid, revision: 9 }, { ...valid, revision: '8' }]) {
    assert.equal(validBoardCheckpointReceipt(data, 'lesson-a', 7), false)
  }
  assert.equal(validBoardCheckpointReceipt(valid, '', 7), false)
  assert.equal(validBoardCheckpointReceipt(valid, 'lesson-a', NaN), false)
  assert.equal(validBoardCheckpointReceipt(valid, 'lesson-a', -1), false)
  assert.equal(validBoardCheckpointReceipt(valid, 'lesson-a', Number.MAX_SAFE_INTEGER), false)
})

test('board finish requires confirmed saved and ended receipt for restored lesson', async () => {
  const { validBoardFinishReceipt } = await import('../src/lib/boardCheckpointScheduling.js')
  const valid = { saved: true, ended: true, session_id: 'lesson-a', memory_id: 'memory-a' }
  assert.equal(validBoardFinishReceipt(valid, 'lesson-a'), true)
  for (const data of [null, {}, { ...valid, ended: false }, { ...valid, saved: false },
    { ...valid, session_id: 'lesson-b' }, { ...valid, memory_id: '' },
    { ...valid, memory_id: true }]) {
    assert.equal(validBoardFinishReceipt(data, 'lesson-a'), false)
  }
})

test('board autosave deadline and receipt checks are wired before acknowledgement and finish', () => {
  const ui = read('src/components/SharedBoardTeachingDesk.jsx')
  assert.match(ui, /const checkpointSchedule = useMemo\(\(\) => createBoardCheckpointSchedule\(\), \[\]\)/)
  assert.match(ui, /lessonIdRef\.current = result\.data\.session_id/)
  assert.match(ui, /if \(flushPromiseRef\.current\) return flushPromiseRef\.current\s*checkpointSchedule\.reset\(\)/)
  assert.match(ui, /snapshotJson === acknowledgedRef\.current\) \{\s*checkpointSchedule\.reset\(\)/)
  assert.match(ui, /if \(!finishingRef\.current\) void flushCheckpoint\(\)\s*\}, checkpointSchedule\.delay\(\)\)/)
  assert.match(ui, /if \(!result\.ok \|\| !validBoardFinishReceipt\(result\.data, expectedLessonId\) \|\|\s*!verifiedFinishAttemptReceipt\(result.data, marker\)\) \{[\s\S]*?return[\s\S]*?await onFinish\(shift, result\.data\)/)
})


test('board session identity is required and checked before any teaching mutation', () => {
  const source = read('backend/classroom_access/board_memory.py')
  const checkpoint = source.slice(source.indexOf('def checkpoint_board_memory('), source.indexOf('def finish_board_memory('))
  const locked = checkpoint.indexOf('board_lesson(shift=authorized, teacher=teacher, state=state, for_update=True)')
  const fence = checkpoint.indexOf('if str(session.pk) != expected_session_id:')
  const revision = checkpoint.indexOf('if session.revision != expected_revision:')
  assert.ok(locked >= 0 && fence > locked && revision > fence)
  assert.ok(revision < checkpoint.indexOf('existing_boards ='))
  const finish = source.slice(source.indexOf('def finish_board_memory('))
  assert.match(finish, /expected_session_id=expected_session_id, allow_finalization=True/)
  assert.ok(finish.indexOf('if str(session.pk) != expected_session_id:') < finish.indexOf('end_teaching_session('))
  const views = read('backend/classroom_access/board_memory_views.py')
  assert.equal((views.match(/expected_session_id=request.data.get\("expected_session_id"\)/g) || []).length, 2)
  assert.equal((views.match(/"code": "stale_board_memory_session"/g) || []).length, 2)
})


test('teaching reads must match the exact displayed shift, teacher and turn start', async () => {
  const { validBoardTurnReceipt } = await import('../src/lib/boardCheckpointScheduling.js')
  const shift = { id: 'shift-a', current_teacher_id: 'teacher-a', teaching_started_at: '2026-12-01T03:00:00.123456Z' }
  const valid = { shift_id: shift.id, teacher_id: shift.current_teacher_id, teaching_started_at: shift.teaching_started_at }
  assert.equal(validBoardTurnReceipt(valid, shift), true)
  for (const data of [null, {}, { ...valid, shift_id: 'shift-b' },
    { ...valid, teacher_id: 'teacher-b' }, { ...valid, teaching_started_at: '2026-12-01T03:00:00.123457Z' },
    { ...valid, teaching_started_at: undefined }, { ...valid, teacher_id: null }]) {
    assert.equal(validBoardTurnReceipt(data, shift), false)
  }
  assert.equal(validBoardTurnReceipt(valid, null), false)
  assert.equal(validBoardTurnReceipt({ ...valid, teaching_started_at: 'invalid' }, { ...shift, teaching_started_at: 'invalid' }), false)
  assert.equal(validBoardTurnReceipt({ ...valid, teacher_id: '' }, { ...shift, current_teacher_id: '' }), false)
})

test('shared desk checks read receipt before accepting restored session or material metadata', () => {
  const ui = read('src/components/SharedBoardTeachingDesk.jsx')
  const list = ui.slice(ui.indexOf('const materialPoll ='), ui.indexOf('// Restore acknowledged ink'))
  assert.match(list, /const wrongTurn = result\.ok && !validBoardTurnReceipt\(result\.data, shift\)/)
  assert.match(list, /if \(wrongTurn \|\| invalidMaterials \|\| result\.status === 401 \|\| result\.status === 403\) \{[\s\S]*?setMaterials\(\[\]\)/)
  assert.ok(list.indexOf('validBoardTurnReceipt(result.data, shift)') < list.indexOf('const incoming ='))
  const restore = ui.slice(ui.indexOf('// Restore acknowledged ink'), ui.indexOf('const captureTargetKey'))
  assert.ok(restore.indexOf('!validBoardTurnReceipt(result.data, shift)') >= 0)
  assert.ok(restore.indexOf('!validBoardTurnReceipt(result.data, shift)') < restore.indexOf('hydrateBoardMemory(result.data)'))
  assert.ok(restore.indexOf('!validBoardTurnReceipt(result.data, shift)') < restore.indexOf('lessonIdRef.current = result.data.session_id'))
  const memory = read('backend/classroom_access/board_memory.py')
  assert.match(memory, /"shift_id": str\(shift.pk\),\s*"teacher_id": str\(teacher.pk\),\s*"teaching_started_at": state.started_at,\s*"session_id": str\(session.pk\)/)
  const materials = read('backend/classroom_access/board_materials.py')
  assert.match(materials, /return \(shift, teacher, state\) if include_state else \(shift, teacher\)/)
  assert.match(materials, /"teaching_started_at": state.started_at/)
})


test('undo to last acknowledged ink cannot clear an uncertain checkpoint', async () => {
  const { boardCheckpointAction } = await import('../src/lib/boardCheckpointScheduling.js')
  assert.equal(boardCheckpointAction('old', 'old', false), 'clean')
  assert.equal(boardCheckpointAction('new', 'old', false), 'send')
  assert.equal(boardCheckpointAction('old', 'old', true), 'blocked')
  assert.equal(boardCheckpointAction('new', 'old', true), 'blocked')
  assert.equal(boardCheckpointAction('old', 'old', true, true), 'send')
  assert.equal(boardCheckpointAction('new', 'old', true, true), 'send')
  assert.equal(boardCheckpointAction('new', 'new', false, true), 'clean')
})

test('uncertain board writes block autosave and handoff until explicit verified retry', () => {
  const ui = read('src/components/SharedBoardTeachingDesk.jsx')
  const flush = ui.slice(ui.indexOf('const flushCheckpoint ='), ui.indexOf('const selectedResource ='))
  assert.ok(flush.indexOf("if (action === 'blocked') return false") < flush.indexOf("setSaveState('saved')"))
  assert.ok(flush.indexOf('uncertainWriteRef.current = true') < flush.indexOf('await checkpointBoardTeachingMemory('))
  assert.ok(flush.indexOf('validBoardCheckpointReceipt(result.data, expectedLessonId, expectedRevision)') < flush.indexOf('uncertainWriteRef.current = false'))
  assert.match(flush, /if \(!memoryReady \|\| finishingRef\.current \|\| uncertainWriteRef\.current/)
  assert.match(ui, /void flushCheckpoint\(true\)/)
  const finish = ui.slice(ui.indexOf('const finish = async'), ui.indexOf('const index = Math.max'))
  assert.ok(finish.indexOf('if (!await flushCheckpoint()) return') < finish.indexOf('await finishBoardTeachingMemory('))
  assert.ok(finish.indexOf('uncertainWriteRef.current = true') < finish.indexOf('await finishBoardTeachingMemory('))
  assert.ok(finish.indexOf('validBoardFinishReceipt(result.data, expectedLessonId)') < finish.indexOf('uncertainWriteRef.current = false'))
})

test('ambiguous checkpoint and finish retries preserve the exact submitted payload and block handoff', () => {
  const ui = read('src/components/SharedBoardTeachingDesk.jsx')
  const page = read('src/pages/ClassBoardPage.jsx')
  const backend = read('backend/classroom_access/board_memory.py')
  assert.match(ui, /pendingCheckpointRef.current = \{ snapshot: pending, encoded, revision: expectedRevision, sessionId: expectedLessonId \}/)
  assert.match(ui, /acknowledgedRef.current = encoded\s*pendingCheckpointRef.current = null/)
  assert.match(backend, /session.current_stage.get\("board_checkpoint"\) == checkpoint_identity/)
  assert.match(backend, /lesson.current_stage.get\("board_checkpoint"\) != _checkpoint_identity\(payload, expected_revision, "finish"\)/)
  assert.match(page, /finishBoardTeachingMemory\(attempt.shift.id, attempt.snapshot, attempt.revision, attempt.sessionId\)/)
  assert.ok(page.indexOf('if (finishPending) return <Shell compact>') < page.indexOf("if (lobby && boardView.mode === 'teaching')"))
})


test('lost finish receipt reacquires authority locks and confirms the original PIN generation', () => {
  const source = read('backend/classroom_access/board_memory.py')
  const lock = source.slice(source.indexOf('def _lock_checkpoint_scope('), source.indexOf('def checkpoint_board_memory('))
  const replay = source.slice(source.indexOf('def _confirmed_finished_board_receipt('), source.indexOf('def finish_board_memory('))
  const order = ['Classroom.objects.select_for_update()', 'ClassShift.objects.select_for_update()', 'ShiftTeachingState.objects.select_for_update()', 'RoomDevice.objects.select_for_update()', 'Institution.objects.select_for_update()'].map(key => lock.indexOf(key))
  assert.ok(order.every((index, i) => index >= 0 && (!i || index > order[i-1])))
  assert.ok(replay.indexOf('_lock_checkpoint_scope(shift_id=shift_id, board=board)') < replay.indexOf('now = timezone.now()'))
  assert.match(replay, /lesson = TeachingSession.objects.select_for_update\(\)/)
  assert.match(replay, /lesson.current_stage.get\("board_finish_pin_generation"\) != daily.generation/)
  assert.match(replay, /values_list\("pk", flat=True\).first\(\)/)
  assert.doesNotMatch(replay, /\.save\(|\.update\(|\.delete\(|end_shift_teacher\(/)
})


test('restart finish recovery persists only correlation metadata and rejects mismatched receipts', async () => {
  const { createBoardFinishMarker, readBoardFinishMarker, writeBoardFinishMarker, clearBoardFinishMarker, verifiedFinishAttemptReceipt } = await import('../src/lib/boardFinishRecovery.js')
  const store = new Map()
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k) }
  const shift = '12345678-1234-4123-8123-123456789abc', session = '12345678-1234-4123-8123-123456789def'
  const marker = createBoardFinishMarker(shift, session, 4, { getRandomValues: bytes => bytes.fill(171) })
  assert.equal(marker.attemptId, 'ab'.repeat(16))
  assert.equal(writeBoardFinishMarker({ ...marker, snapshot: { ink: 'private' }, teacherId: 'teacher', pin: '1234' }, storage), true)
  assert.deepEqual(readBoardFinishMarker(storage), marker)
  assert.deepEqual(Object.keys(JSON.parse([...store.values()][0])).sort(), ['attemptId', 'revision', 'sessionId', 'shiftId'])
  const different = { ...marker, attemptId: 'cd'.repeat(16) }
  assert.equal(writeBoardFinishMarker(different, storage), false)
  assert.equal(clearBoardFinishMarker(different, storage), false)
  const receipt = { saved: true, ended: true, session_id: session, finish_attempt_id: marker.attemptId, memory_id: shift }
  assert.equal(verifiedFinishAttemptReceipt(receipt, marker), true)
  assert.equal(verifiedFinishAttemptReceipt(receipt, different), false)
  assert.equal(verifiedFinishAttemptReceipt({ ...receipt, memory_id: '' }, marker), false)
  assert.equal(clearBoardFinishMarker(marker, storage), true)
  assert.equal(readBoardFinishMarker(storage), null)
  assert.equal(writeBoardFinishMarker(marker, { getItem: () => null, setItem: () => { throw Error('disabled') } }), false)
})

test('restart receipt lookup never resends handwriting or releases a board on an unverified receipt', () => {
  const desk = read('src/components/SharedBoardTeachingDesk.jsx')
  const page = read('src/pages/ClassBoardPage.jsx')
  const api = read('src/lib/classroomAccessApi.js')
  const backend = read('backend/classroom_access/board_memory.py')
  const finish = desk.slice(desk.indexOf('const finish = async'))
  assert.ok(finish.indexOf('!writeBoardFinishMarker(marker)') < finish.indexOf('await finishBoardTeachingMemory('))
  assert.match(page, /const marker = readBoardFinishMarker\(\)/)
  assert.match(page, /attempt.restored \? await confirmBoardFinish\(attempt.marker\)/)
  assert.match(page, /verifiedFinishAttemptReceipt\(result.data, attempt.marker\)/)
  assert.match(page, /!verifiedFinishAttemptReceipt\(receipt, marker\) \|\| !clearBoardFinishMarker\(marker\)/)
  const check = api.slice(api.indexOf('export const confirmBoardFinish'), api.indexOf('export const loadBoardTeacherMaterials'))
  assert.match(check, /session_id: marker.sessionId, base_revision: marker.revision, finish_attempt_id: marker.attemptId/)
  assert.doesNotMatch(check, /snapshot|ink|teacher_id/)
  const confirm = backend.slice(backend.indexOf('def confirm_board_finish('), backend.indexOf('def finish_board_memory('))
  assert.match(confirm, /return _confirmed_finished_board_receipt\(/)
  assert.doesNotMatch(confirm, /checkpoint_board_memory\(|end_teaching_session\(|\.save\(|\.update\(/)
})


test('personal recovery rechecks exact board PIN proof and legacy session under authority locks', () => {
  const source = read('backend/classroom_access/board_memory_recovery.py')
  const can = source.slice(source.indexOf('def can_recover_board_lesson('), source.indexOf('class PersonalInterruptedBoardLessonsView'))
  const finish = source.slice(source.indexOf('class PersonalInterruptedBoardLessonFinishView'))
  assert.doesNotMatch(can, /nepal_day\(now\) != shift.local_date|shift\.closes_at/)
  assert.match(can, /room_session.room.classrooms.filter\(pk=shift.classroom_id\).exists\(\)/)
  assert.match(can, /"room_id": room_session.room_id/)
  assert.match(can, /"room__isnull": True/)
  assert.ok(finish.indexOf('ClassLobbySession.objects.select_for_update()') < finish.indexOf('Institution.objects.select_for_update()'))
  assert.match(finish, /state.lobby_session.refresh_from_db\(\)/)
  assert.ok(finish.indexOf('Institution.objects.select_for_update()') < finish.indexOf('request.user.refresh_from_db(fields=["is_active"])'))
  assert.match(finish, /not institution.active or not request.user.is_active/)
})
