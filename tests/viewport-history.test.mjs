import test from 'node:test'
import assert from 'node:assert/strict'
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
