import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { planCheckpointDelta } from '../src/lib/boardCheckpointDelta.js'
import { BOARD_INCREMENTAL_CHECKPOINTS_ENABLED, createBoardCheckpointController } from '../src/lib/boardCheckpointController.js'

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


// Receipt tokens here test client handling, not server authentication.
const receiptToken = 'descriptor.' + 'a'.repeat(64)
const receipt = (revision, token = receiptToken) => ({
  ok: true, data: { saved: true, session_id: scope.sessionId, revision, base_token: token },
})
function controller(send) {
  return createBoardCheckpointController({ sessionId: scope.sessionId, revision: scope.revision, send })
}

test('experimental client starts with full save and advances only acknowledged bases', async () => {
  const envelopes = []
  const c = controller(async envelope => {
    envelopes.push(envelope)
    return receipt(scope.revision + envelopes.length)
  })
  assert.equal(BOARD_INCREMENTAL_CHECKPOINTS_ENABLED, false)
  assert.equal((await c.save(base, scope.revision)).ok, true)
  assert.deepEqual(envelopes[0], { snapshot:base, expected_revision:scope.revision, request_base:true })
  assert.equal((await c.save(next, scope.revision + 1)).ok, true)
  assert.deepEqual(envelopes[1].delta, { ...delta, expected_revision:scope.revision + 1, base_token:receiptToken })
  c.stop()
})

test('client falls back to full before sending when server provides no usable proof', async () => {
  const envelopes = []
  // Missing token is legitimate for older or gated servers.
  const oldServer = controller(async envelope => {
    envelopes.push(envelope)
    const response = receipt(scope.revision + envelopes.length)
    delete response.data.base_token
    return response
  })
  assert.equal((await oldServer.save(base, scope.revision)).ok, true)
  assert.equal((await oldServer.save(next, scope.revision + 1)).ok, true)
  assert.ok(envelopes.every(e => e.snapshot && !e.delta))
  oldServer.stop()
  const badToken = controller(async envelope => {
    assert.ok(envelope.snapshot && !envelope.delta)
    return receipt(envelope.expected_revision + 1, 'invalid')
  })
  assert.equal((await badToken.save(base, scope.revision)).ok, true)
  assert.equal((await badToken.save(next, scope.revision + 1)).ok, true)
  badToken.stop()
})

test('client does not retry rejected delta or advance on stale, ambiguous or malformed receipts', async () => {
  for (const failure of [
    {ok:false,status:409,error:'base mismatch'},
    {ok:false,status:409,error:'stale revision'},
    {ok:false,error:'network unavailable'},
    {ok:true,data:{saved:true,session_id:scope.sessionId,revision:scope.revision+9}},
    {ok:true,data:{saved:true,session_id:'other',revision:scope.revision+2}},
    {ok:true,data:{saved:false,session_id:scope.sessionId,revision:scope.revision+2}},
  ]) {
    let calls = 0
    const c = controller(async () => ++calls === 1 ? receipt(scope.revision+1) : failure)
    assert.equal((await c.save(base,scope.revision)).ok,true)
    assert.equal((await c.save(next,scope.revision+1)).ok,false)
    assert.equal((await c.save(next,scope.revision+1)).ok,false)
    assert.equal(calls,2)
  }
})

test('client detaches submitted state and prevents overlapping requests', async () => {
  const input = clone(base)
  const envelopes = []
  let release
  const c = controller(envelope => {
    envelopes.push(envelope)
    return envelopes.length === 1
      ? new Promise(resolve => { release = resolve })
      : Promise.resolve(receipt(scope.revision+2))
  })
  const first = c.save(input,scope.revision)
  input.boards[0].strokes.length = 0
  assert.equal((await c.save(next,scope.revision)).ok,false)
  assert.deepEqual(envelopes[0].snapshot,base)
  release(receipt(scope.revision+1))
  assert.equal((await first).ok,true)
  assert.equal((await c.save(next,scope.revision+1)).ok,true)
  assert.deepEqual(envelopes[1].delta.changes,delta.changes)
})

test('client discards late acknowledgement after teaching turn cleanup', async () => {
  let release
  let calls = 0
  const c = controller(() => {
    calls++
    return new Promise(resolve => { release = resolve })
  })
  const first = c.save(base,scope.revision)
  c.stop()
  release(receipt(scope.revision+1))
  assert.equal((await first).ok,false)
  assert.equal((await c.save(next,scope.revision+1)).ok,false)
  assert.equal(calls,1)
})

test('client falls back to full for structural changes even with valid proof', async () => {
  const envelopes = []
  const c = controller(async e => {
    envelopes.push(e)
    return receipt(scope.revision+envelopes.length)
  })
  assert.equal((await c.save(base,scope.revision)).ok,true)
  const reordered = {...base, boards:[...base.boards].reverse()}
  assert.equal((await c.save(reordered,scope.revision+1)).ok,true)
  assert.deepEqual(envelopes[1].snapshot,reordered)
  assert.equal(envelopes[1].delta,undefined)
})
