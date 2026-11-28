import test from 'node:test'
import assert from 'node:assert/strict'
import {buildLessonReplay,resolveLessonReplay,replayCheckpoints,replayCheckpointLabel,replayWritingVisits,firstWrittenReplayStep} from '../src/lib/lessonReplay.js'
const geometry={version:1,stageAspect:16/9,pageAspect:0.75,pageWidthFraction:0.4219,frameLeft:0,frameTop:0,frameWidth:1,frameHeight:1,zoom:2.5,panX:0,panY:0}
const event=(atSeconds,strokes=[])=>({geometry,atSeconds,strokes})
const ink=[{space:'workspace-v2',points:[{x:100,y:200}]}]
const entry={id:'a',kind:'resource',resourceId:'pdf',resourceKind:'pdf',page:1,viewportSnapshots:[event(5),event(8,ink),event(12)]}
const memory={resourceArtifacts:[{momentId:'a',resourceId:'pdf',page:1,strokes:[]}]}
const moments=[{key:'moment:0',index:0,entry},{key:'moment:1',index:1,entry:{kind:'whiteboard',boardId:'board'}},{key:'moment:2',index:2,entry:{...entry,id:'b',viewportSnapshots:[]}}]
test('chronology preserves independent ink and final saved visit, without renumbering links',()=>{
 const steps=buildLessonReplay(moments,memory)
 assert.deepEqual(steps.map(s=>s.key),['moment:0@0','moment:0@1','moment:0@2','moment:0@final','moment:1@final','moment:2@final'])
 assert.equal(steps[1].event.strokes,ink)
 assert.deepEqual(steps[2].event.strokes,[])
 assert.equal(steps[3].event,null)
 assert.equal(resolveLessonReplay(steps,'moment:0',null),steps[0])
 assert.equal(resolveLessonReplay(steps,'moment:0','start'),steps[0])
 assert.equal(resolveLessonReplay(steps,'moment:0','1'),steps[1])
 assert.equal(resolveLessonReplay(steps,'moment:0','final'),steps[3])
 assert.equal(resolveLessonReplay(steps,'moment:0','999'),steps[3])
 assert.equal(resolveLessonReplay(steps,'missing','0'),null)
 assert.equal(replayCheckpointLabel(event(72),0),'View 1 · 1:12 · 250%')
 assert.deepEqual(buildLessonReplay(moments,memory,true).map(s=>s.checkpoint),['full','full','full'])
})
test('invalid or unavailable viewport history never masquerades as recorded replay',()=>{
 assert.deepEqual(replayCheckpoints(memory,{...entry,resourceId:'other'}),[])
 assert.deepEqual(replayCheckpoints(memory,{...entry,viewportSnapshots:[event(12),event(5)]}),[])
 assert.deepEqual(replayCheckpoints(memory,{...entry,viewportSnapshots:[event(5),{geometry:{}}]}),[])
 assert.deepEqual(replayCheckpoints(memory,{...entry,resourceKind:'link'}),[])
 assert.deepEqual(replayCheckpoints(memory,{...entry,viewportSnapshots:[event(999999)]}),[])
 assert.deepEqual(replayCheckpoints(memory,{...entry,id:'not-authorized-visit'}),[])
 const before=JSON.stringify(moments)
 buildLessonReplay(moments,memory)
 assert.equal(JSON.stringify(moments),before)
})

test('review writing jumps to captured ink rather than a blank or erased final view',()=>{
 const steps=buildLessonReplay(moments,memory)
 assert.deepEqual(replayWritingVisits([],steps),[0])
 assert.deepEqual(replayWritingVisits([2],steps),[0,2])
 assert.equal(firstWrittenReplayStep(steps,0),steps[1])
 assert.equal(firstWrittenReplayStep(steps,1),steps[4])
 assert.equal(firstWrittenReplayStep(steps,99),null)
 assert.deepEqual(replayWritingVisits([],buildLessonReplay(moments,memory,true)),[])
})
