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
