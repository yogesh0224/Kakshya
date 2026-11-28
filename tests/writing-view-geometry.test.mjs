import test from 'node:test'
import assert from 'node:assert/strict'
import {captureWritingView,validWritingView,writingViewBounds,recordedWritingViews} from '../src/lib/writingViewGeometry.js'
import {presentationWritingFrame} from '../src/lib/presentationViewport.js'
const frame=presentationWritingFrame(1600,900)
const matrix=(zoom=1,panX=0,panY=0)=>({a:zoom,b:0,c:0,d:zoom,e:panX*1600,f:panY*900,is2D:true})
const view=(zoom=1,x=0,y=0)=>captureWritingView(frame,0.75,'42.19%',matrix(zoom,x,y),1600,900)
test('capture actual center-origin zoom and pan without changing normalized ink',()=>{
 const g=view(2.5,-0.12,0.085)
 assert.equal(validWritingView(g),true)
 assert.equal(g.zoom,2.5)
 assert.equal(g.panX,-0.12)
 const bounds=writingViewBounds(g)
 assert.ok(Math.abs(bounds.xMin-348)<1e-8)
 assert.ok(Math.abs(bounds.xMax-748)<1e-8)
 assert.ok(Math.abs(bounds.yMin-266)<1e-8)
 assert.ok(Math.abs(bounds.yMax-666)<1e-8)
 assert.equal(bounds.pageWidth,'42.19%')
 assert.equal(bounds.aspectRatio,16/9)
 const plain=writingViewBounds(view())
 assert.equal(plain.xMin,0)
 assert.equal(plain.xMax,1000)
})
test('wide stage retains the canonical center and side writing',()=>{
 const wide=presentationWritingFrame(2400,900)
 const g=captureWritingView(wide,16/9,'100.00%',matrix(),2400,900)
 const crop=writingViewBounds(g)
 assert.ok(Math.abs(crop.xMin+250)<1e-8)
 assert.ok(Math.abs(crop.xMax-1250)<1e-8)
 assert.equal(crop.aspectRatio,2400/900)
})
test('legacy or invalid metadata never invents a recorded writing view',()=>{
 assert.equal(captureWritingView(frame,null,'42.19%',matrix(),1600,900),null)
 assert.equal(captureWritingView(frame,0.75,'42.19%',{...matrix(),b:0.5},1600,900),null)
 assert.equal(writingViewBounds({...view(),zoom:NaN}),null)
 assert.equal(writingViewBounds({...view(),extra:'unexpected'}),null)
 assert.equal(writingViewBounds({...view(),frameWidth:0.1}),null)
 const first=view(), second=view(2,-0.1,0.1)
 const stroke=g=>({space:'workspace-v2',captureGeometry:g})
 const source=[{space:'workspace-v2'},stroke(first),stroke(first),stroke(second),stroke(first),{space:'whiteboard',captureGeometry:second}]
 const before=JSON.stringify(source)
 assert.deepEqual(recordedWritingViews(source),[first,second,first])
 assert.equal(JSON.stringify(source),before)
})
