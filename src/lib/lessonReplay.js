import { memoryPositionLabel, memoryWrittenMomentIndices } from './classMemoryPresentation.js'
import { validViewportSnapshots } from './viewportHistory.js'
import { findStudyMomentArtifact } from './studentStudyNavigation.js'

// The original visit remains the bookmark/deep-link identity. Checkpoints
// are optional substeps, never renumbering the historical teaching moments.
export function replayCheckpoints(memory, entry) {
  if (entry?.kind !== 'resource' || entry.resourceKind === 'link' ||
      !findStudyMomentArtifact(memory, entry)) return []
  const raw = entry.viewportSnapshots
  if (!Array.isArray(raw) || !raw.length || raw.length > 80) return []
  const valid = validViewportSnapshots(raw)
  if (valid.length !== raw.length || valid.some((event,index) =>
      event.atSeconds > 604800 || (index > 0 && event.atSeconds < valid[index-1].atSeconds))) return []
  return valid
}
export function buildLessonReplay(moments, memory, fullMaterial = false) {
  return (moments || []).flatMap(moment => {
    const captured = fullMaterial ? [] : replayCheckpoints(memory, moment.entry)
    const steps = captured.map((event,index) => ({
      key:moment.key+'@'+index, momentKey:moment.key, checkpoint:String(index),
      event, visitIndex:moment.index,
    }))
    // Always retain the final saved visit, even after a capture limit, erase
    // or rapid switch. No fabricated timestamp is assigned to its final ink.
    return [...steps,{key:moment.key+'@final',momentKey:moment.key,
      checkpoint:fullMaterial?'full':'final',event:null,visitIndex:moment.index}]
  })
}
export function resolveLessonReplay(sequence, momentKey, request) {
  const steps=sequence.filter(step=>step.momentKey===momentKey)
  if (!steps.length) return null
  if (request === null || request === 'start') return steps[0]
  return steps.find(step=>step.checkpoint===request) || steps[steps.length-1]
}
export function replayCheckpointLabel(event,index) {
  const seconds=event.atSeconds
  return 'View '+(index+1)+' · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · '+Math.round(event.geometry.zoom*100)+'%'
}

// Keep the original visit indices for the sidebar and bookmark model.
// A historical mark that was later erased is still reviewable in As taught.
export function replayWritingVisits(finalWrittenIndices, steps) {
  const result = new Set(finalWrittenIndices)
  for (const step of steps) if (step.event?.strokes.length) result.add(step.visitIndex)
  return [...result].sort((a,b)=>a-b)
}
export function firstWrittenReplayStep(steps, visitIndex) {
  const visit = steps.filter(step=>step.visitIndex===visitIndex)
  return visit.find(step=>step.event?.strokes.length) || visit[visit.length-1] || null
}

// Reading navigation is a projection, never a rewrite of the immutable trace.
// A page/sheet appears once, with every visit and checkpoint still reachable
// through history. Do not union ink: that would resurrect erased marks and
// create a board the teacher never actually drew.
export function buildLessonSections(moments = [], memory) {
  const finalWritten = new Set(memoryWrittenMomentIndices(
    moments.map(moment => moment.entry), memory?.resourceArtifacts || [], memory?.whiteboards || [],
  ))
  const sections = new Map()
  for (const step of buildLessonReplay(moments, memory)) {
    const moment = moments[step.visitIndex]
    const entry = moment?.entry
    if (!entry) continue
    const id = entry.kind === 'whiteboard' ? entry.boardId : entry.resourceId
    const key = JSON.stringify(id ? [entry.kind, String(id), entry.kind === 'resource' ? Number(entry.page || 1) : 0] : [entry.kind, moment.key])
    if (!sections.has(key)) sections.set(key, {
      key, label: memoryPositionLabel(entry), context: entry.kind === 'resource' ? entry.resourceName || 'Class material' : '',
      kind: entry.kind, visits: [], steps: [], written: false, preferred: null,
    })
    const section = sections.get(key)
    if (!section.visits.includes(moment.index)) section.visits.push(moment.index)
    const written = step.event ? Boolean(step.event.strokes.length) : finalWritten.has(moment.index)
    const version = { ...step, written }
    section.steps.push(version)
    if (written) section.written = true
    // Latest recorded writing (including previously erased writing if the
    // final visit is blank); otherwise the latest saved view.
    if (written || !section.preferred?.written) section.preferred = version
  }
  return [...sections.values()]
}
