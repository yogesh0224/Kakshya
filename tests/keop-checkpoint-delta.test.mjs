import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { planCheckpointDelta } from '../scripts/keop_checkpoint_delta.mjs'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/keop-checkpoint-delta.json', import.meta.url), 'utf8'))
const { base, next, scope, delta } = fixture
const clone = value => JSON.parse(JSON.stringify(value))

test('checkpoint prototype produces the shared exact replacement fixture', () => {
  const originalBase = clone(base)
  const originalNext = clone(next)
  assert.deepEqual(planCheckpointDelta(base, next, scope), delta)
  assert.deepEqual(delta.changes.boards.updates[0].value.strokes, [])
  assert.ok(JSON.stringify({delta}).length < JSON.stringify({snapshot:next, expected_revision:scope.revision}).length)
  assert.deepEqual(base, originalBase)
  assert.deepEqual(next, originalNext)
})

test('checkpoint prototype sends stage-only changes and complete undo/redo replacements', () => {
  const changedStage = { ...base, stage: next.stage }
  assert.deepEqual(planCheckpointDelta(base, changedStage, scope).changes, {})
  const erased = {...base, boards: [{...base.boards[0], strokes: []}, base.boards[1]]}
  assert.deepEqual(planCheckpointDelta(base, erased, scope).changes.boards.updates[0].value.strokes, [])
  assert.deepEqual(planCheckpointDelta(erased, base, scope).changes.boards.updates[0].value.strokes, base.boards[0].strokes)
})

test('checkpoint prototype falls back for unsafe identities, structural edits and absent base scope', () => {
  for (const mutate of [
    value => value.boards.reverse(),
    value => value.pages.pop(),
    value => value.visits[0].id = 'board-2',
    value => delete value.visits[0].client_key,
    value => value.visits.push({...value.visits[0]}),
    value => value.pages.unshift({...value.pages[0],page:2}),
  ]) {
    const changed = clone(base)
    mutate(changed)
    assert.equal(planCheckpointDelta(base, changed, scope), null)
  }
  assert.equal(planCheckpointDelta(base, next, {...scope,baseToken:''}), null)
  assert.equal(planCheckpointDelta(base, next, {...scope,revision:-1}), null)
  assert.equal(planCheckpointDelta(base, base, scope), null)
  const tiny = {boards:[{id:'board-1',strokes:[]}],pages:[],visits:[],stage:{mode:'whiteboard',id:'board-1'}}
  assert.equal(planCheckpointDelta(tiny,{...tiny,boards:[{id:'board-1',strokes:[{id:'one'}]}]},scope),null)
})
