// Optional, versioned metadata attached to a new material stroke.
// Ink coordinates themselves remain workspace-v2. No migration or historical
// coordinate conversion is necessary. Fractions refer to the pre-transform stage.
const KEYS = ['version','stageAspect','pageAspect','pageWidthFraction','frameLeft','frameTop','frameWidth','frameHeight','zoom','panX','panY']
const inRange = (value,min,max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
export function validWritingView(g) {
  return Boolean(g && typeof g === 'object' && !Array.isArray(g)
    && Object.keys(g).length === KEYS.length && KEYS.every(key => Object.hasOwn(g,key))
    && g.version === 1 && inRange(g.stageAspect,0.1,10) && inRange(g.pageAspect,0.05,20)
    && inRange(g.pageWidthFraction,0.01,1)
    && inRange(g.frameLeft,0,0.5) && inRange(g.frameTop,0,0.5)
    && inRange(g.frameWidth,0.05,1) && inRange(g.frameHeight,0.05,1)
    && Math.abs(g.frameLeft*2+g.frameWidth-1)<0.005
    && Math.abs(g.frameTop*2+g.frameHeight-1)<0.005
    && Math.abs(g.stageAspect*g.frameWidth/g.frameHeight-16/9)<0.03
    && inRange(g.zoom,0.74,3.51) && inRange(g.panX,-1.26,1.26) && inRange(g.panY,-1.26,1.26))
}
export function captureWritingView(frame, pageAspect, pageWidth, matrix, width, height) {
  if (!frame || !matrix || !inRange(width,1,20000) || !inRange(height,1,20000)
    || !inRange(pageAspect,0.05,20) || typeof pageWidth !== 'string' || !pageWidth.endsWith('%')
    || !inRange(matrix.a,0.74,3.51) || !inRange(matrix.d,0.74,3.51)
    || !inRange(matrix.b,-0.0001,0.0001) || !inRange(matrix.c,-0.0001,0.0001)
    || !Number.isFinite(matrix.e) || !Number.isFinite(matrix.f) || Math.abs(matrix.a-matrix.d)>0.0001
    || matrix.is2D === false) return null
  const g = {version:1,stageAspect:frame.width/frame.height,pageAspect,
    pageWidthFraction:Number.parseFloat(pageWidth)/100,
    frameLeft:frame.left/frame.width,frameTop:frame.top/frame.height,
    frameWidth:frame.slideWidth/frame.width,frameHeight:frame.slideHeight/frame.height,
    zoom:matrix.a,panX:matrix.e/width,panY:matrix.f/height}
  return validWritingView(g) ? g : null
}
// Invert the CSS center-origin scale and translation into canonical ink bounds.
// Replay uses this crop alone, never a second viewport transform.
export function writingViewBounds(g) {
  if (!validWritingView(g)) return null
  const x = edge => ((0.5+(edge-0.5-g.panX)/g.zoom)-g.frameLeft)/g.frameWidth*1000
  const y = edge => ((0.5+(edge-0.5-g.panY)/g.zoom)-g.frameTop)/g.frameHeight*1000
  return {xMin:x(0),xMax:x(1),yMin:y(0),yMax:y(1),aspectRatio:g.stageAspect,pageWidth:(g.pageWidthFraction*100)+'%'}
}
export function recordedWritingViews(strokes) {
  const views=[]
  for (const stroke of Array.isArray(strokes)?strokes:[]) {
    const g=stroke?.captureGeometry
    if (stroke?.space!=='workspace-v2'||!validWritingView(g)) continue
    // Only coalesce consecutive equivalent captured views. Keep return visits.
    const previous=views[views.length-1]
    if (previous && KEYS.every(key=>Math.abs(previous[key]-g[key])<0.00001)) continue
    views.push(g)
  }
  return views
}
