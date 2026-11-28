import test from 'node:test'
import assert from 'node:assert/strict'
import { createTeachingStageRevisionGuard } from '../src/lib/teachingStageRevision.js'
import {appendViewportSnapshot,buildViewportUpdates,currentMaterialVisit,validViewportSnapshots,MAX_VIEWPORT_EVENTS} from '../src/lib/viewportHistory.js'
const geometry={version:1,stageAspect:16/9,pageAspect:0.75,pageWidthFraction:0.4219,frameLeft:0,frameTop:0,frameWidth:1,frameHeight:1,zoom:1,panX:0,panY:0}
const ink=[{id:'a',space:'workspace-v2',points:[{x:400,y:500}]}]
const visit={kind:'resource',id:'moment-1',resourceId:'pdf',page:1}
test('settled views preserve blank, zoomed and erased ink in order',()=>{
 let entries=appendViewportSnapshot([visit],'moment-1',geometry,[],1)
 entries=appendViewportSnapshot(entries,'moment-1',{...geometry,zoom:2.5},ink,4)
 entries=appendViewportSnapshot(entries,'moment-1',{...geometry,zoom:2.5,panY:-0.2},[],8)
 assert.equal(entries[0].viewportSnapshots.length,3)
 assert.deepEqual(entries[0].viewportSnapshots.map(e=>e.strokes.length),[0,1,0])
 assert.deepEqual(entries[0].viewportSnapshots.map(e=>e.atSeconds),[1,4,8])
 assert.equal(appendViewportSnapshot(entries,'moment-1',{...geometry,zoom:2.5,panY:-0.2},[],9),entries)
 assert.equal(appendViewportSnapshot(entries,'wrong',geometry,ink,10),entries)
 const departed=[...entries,{kind:'whiteboard',id:'board'}]
 assert.equal(appendViewportSnapshot(departed,'moment-1',geometry,ink,10),departed)
 assert.deepEqual(buildViewportUpdates(entries)[0].snapshots,entries[0].viewportSnapshots)
 assert.equal(validViewportSnapshots(entries[0].viewportSnapshots).length,3)
 assert.equal(currentMaterialVisit(entries,'pdf',1),'moment-1')
 assert.equal(currentMaterialVisit(entries,'pdf',2),'')
 assert.equal(currentMaterialVisit([{kind:'resource',id:'pdf',page:1,client_key:'board-visit:x'}],'pdf',1),'board-visit:x')
 ink[0].points[0].x=999
 assert.equal(entries[0].viewportSnapshots[1].strokes[0].points[0].x,400)
})
test('capture cap does not delete earlier views or ordinary ink',()=>{
 let entries=[visit]
 for(let i=0;i<MAX_VIEWPORT_EVENTS+1;i++) entries=appendViewportSnapshot(entries,'moment-1',{...geometry,zoom:i%2?2:1},[],i)
 assert.equal(entries[0].viewportSnapshots.length,MAX_VIEWPORT_EVENTS)
 assert.equal(entries[0].viewportCaptureLimited,true)
 assert.equal(appendViewportSnapshot(entries,'moment-1',geometry,ink,100),entries)
})
test('oversized optional ink history stops without appending',()=>{
 const huge=Array.from({length:2},(_,i)=>({id:'huge-'+i,points:Array.from({length:5000},()=>({x:123.456789,y:987.654321}))}))
 const result=appendViewportSnapshot([visit],'moment-1',geometry,huge,1)
 assert.equal(result[0].viewportCaptureLimited,true)
 assert.equal(result[0].viewportSnapshots,undefined)
 assert.equal(visit.viewportSnapshots,undefined)
})


test('stage saves omit only identical acknowledged viewport histories', async () => {
  const guard = createTeachingStageRevisionGuard()
  assert.equal(guard.hydrate({ id: 'lesson', revision: 3 }), true)
  const calls = []
  const persist = async (id, stage, revision) => {
    calls.push({ id, stage, revision })
    return { ok: true, session: { revision: revision + 1 } }
  }
  const history = buildViewportUpdates(appendViewportSnapshot([visit], 'moment-1', geometry, [], 1))
  const stage = { mode: 'resource', annotations: [], viewportUpdates: history }
  await guard.save('lesson', stage, persist)
  const same = JSON.parse(JSON.stringify(history))
  await guard.save('lesson', { ...stage, annotations: [{ id: 'new-mark' }], viewportUpdates: same }, persist)
  assert.deepEqual(calls[0].stage.viewportUpdates, history)
  assert.equal(Object.hasOwn(calls[1].stage, 'viewportUpdates'), false)
  assert.deepEqual(calls[1].stage.annotations, [{ id: 'new-mark' }])
  assert.deepEqual(calls.map(call => call.revision), [3, 4])
  assert.equal(guard.currentRevision(), 5)
  assert.equal(stage.viewportUpdates, history)
  const changed = [{ ...history[0], snapshots: [...history[0].snapshots,
    { geometry: { ...geometry, zoom: 2 }, strokes: [], atSeconds: 2 }] }]
  await guard.save('lesson', { ...stage, viewportUpdates: changed }, persist)
  assert.deepEqual(calls[2].stage.viewportUpdates, changed)
  await guard.save('lesson', { ...stage, viewportUpdates: changed }, persist)
  assert.equal(Object.hasOwn(calls[3].stage, 'viewportUpdates'), false)
})

test('viewport acknowledgement is scoped to successful stage revisions and hydration', async () => {
  const guard = createTeachingStageRevisionGuard()
  guard.hydrate({ id: 'lesson', revision: 0 })
  const history = buildViewportUpdates(appendViewportSnapshot([visit], 'moment-1', geometry, [], 1))
  const stage = { mode: 'resource', viewportUpdates: history }
  const calls = []
  let fail = true
  const persist = async (id, body, revision) => {
    calls.push({ id, body, revision })
    return fail ? { ok: false, error: 'offline' } : { ok: true, session: { revision: revision + 1 } }
  }
  assert.equal((await guard.save('lesson', stage, persist)).ok, false)
  fail = false
  await guard.save('lesson', stage, persist)
  assert.deepEqual(calls[0].body.viewportUpdates, history)
  assert.deepEqual(calls[1].body.viewportUpdates, history)
  assert.deepEqual(calls.slice(0, 2).map(call => call.revision), [0, 0])
  await guard.save('lesson', stage, persist)
  assert.equal(Object.hasOwn(calls[2].body, 'viewportUpdates'), false)
  await guard.save('lesson', { mode: 'whiteboard' }, persist)
  await guard.save('lesson', stage, persist)
  assert.deepEqual(calls[4].body.viewportUpdates, history)
  guard.hydrate({ id: 'other-lesson', revision: 0 })
  assert.equal((await guard.save('lesson', stage, persist)).ok, false)
  await guard.save('other-lesson', stage, persist)
  assert.deepEqual(calls[5].body.viewportUpdates, history)
  const conflict = await guard.save('other-lesson', stage, async () => ({ ok: false, conflict: true }))
  assert.equal(conflict.conflict, true)
  assert.equal((await guard.save('other-lesson', stage, persist)).conflict, true)
  assert.equal(calls.length, 6)
})
