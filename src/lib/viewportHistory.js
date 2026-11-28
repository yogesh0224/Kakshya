import { validWritingView } from './writingViewGeometry.js'

// Deliberately bounded pilot: preserve ordinary ink even if optional replay
// history reaches its capacity. The server independently enforces limits.
export const MAX_VIEWPORT_EVENTS = 80
export const CLIENT_VIEWPORT_BYTES = 180000
const size = value => {
  let bytes=0
  for (const char of JSON.stringify(value)) {
    const code=char.codePointAt(0)
    bytes+=code<0x80?1:code<0x800?2:code<0x10000?3:4
  }
  return bytes
}

export function newBoardVisitKey() {
  const token = globalThis.crypto?.randomUUID?.() ||
    Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
  return 'board-visit:' + token
}
export function currentMaterialVisit(entries, resourceId, page) {
  const last = entries?.[entries.length - 1]
  if (last?.kind !== 'resource' ||
      String(last.resourceId || last.id) !== String(resourceId) ||
      Number(last.page || 1) !== Number(page || 1)) return ''
  return last.client_key || last.id || ''
}
export function buildViewportUpdates(trace) {
  return (trace || []).filter(e => e.kind === 'resource' && e.viewportSnapshots?.length)
    .map(e => ({client_key:e.id, resource_id:String(e.resourceId), page:Number(e.page || 1),
      snapshots:e.viewportSnapshots}))
}
export function appendViewportSnapshot(entries, key, geometry, strokes, seconds) {
  const last = entries?.[entries.length - 1]
  if (!key || last?.kind !== 'resource' || (last.client_key || last.id) !== key ||
      !validWritingView(geometry) || !Array.isArray(strokes)) return entries
  const previous = last.viewportSnapshots || []
  const latest = previous[previous.length - 1]
  if (latest && validWritingView(latest.geometry) && Object.keys(geometry).every(k => Math.abs(latest.geometry[k] - geometry[k]) < 0.001)
      && JSON.stringify(latest.strokes) === JSON.stringify(strokes)) return entries
  if (entries.some(entry => entry.viewportCaptureLimited)) return entries
  const limit = () => [...entries.slice(0,-1), {...last, viewportCaptureLimited:true}]
  if (strokes.length > 1600 || strokes.some(stroke => !Array.isArray(stroke?.points) || stroke.points.length > 5000)) return limit()
  const atSeconds = Math.max(latest?.atSeconds || 0, Math.min(604800, Math.max(0, Math.floor(Number(seconds) || 0))))
  const event = {geometry:{...geometry},strokes,atSeconds}
  const proposed = [...entries.slice(0,-1), {...last,viewportSnapshots:[...previous,event]}]
  const all = proposed.map(e => e.viewportSnapshots || [])
  if (all.reduce((n,events)=>n+events.length,0)>MAX_VIEWPORT_EVENTS || size(all)>CLIENT_VIEWPORT_BYTES) return limit()
  // Detach the point-in-time ink from subsequent mutations/erasures.
  const frozen = JSON.parse(JSON.stringify(event))
  return [...entries.slice(0,-1), {...last,viewportSnapshots:[...previous,frozen]}]
}
export function validViewportSnapshots(value) {
  if (!Array.isArray(value)) return []
  return value.filter(item=>validWritingView(item?.geometry) && Array.isArray(item.strokes)
    && Number.isInteger(item.atSeconds) && item.atSeconds>=0)
}
