import { shiftQrAvailability } from './classroomShiftWindow'

// A paired room can host many classes, but its board must have one focus.
// Never silently pick an overlapping class or bypass QR approval.
export function selectBoardView(shifts, nowMs = Date.now(), selectedShiftId = '') {
  const entries = Array.isArray(shifts) ? shifts : []
  const choose = (candidates, mode) => {
    if (!candidates.length) return null
    if (candidates.length === 1) return {
      mode, shift: candidates[0], selectedFromMany: false,
    }
    const selected = candidates.find((shift) => shift.id === selectedShiftId)
    return selected
      ? { mode, shift: selected, selectedFromMany: true, options: candidates }
      : { mode: 'choose', options: candidates, choiceMode: mode }
  }

  // A teacher actively using this paired board always has priority.
  const teaching = entries.filter((shift) => shift.status === 'active' &&
    shift.teaching_ready && shift.current_teacher_id)
  if (teaching.length) return choose(teaching, 'teaching')

  const opened = entries.filter((shift) => shift.status === 'active' && shift.teaching_ready)
  if (opened.length) return choose(opened, 'handoff')

  // A shift opened on a different board must never show a teacher PIN form here.
  const inaccessible = entries.filter((shift) => shift.status === 'active')
  if (inaccessible.length) return { mode: 'blocked', options: inaccessible }

  const ready = entries.filter((shift) =>
    shiftQrAvailability(shift, nowMs) === 'ready')
  if (ready.length) return choose(ready, 'opening')

  const upcoming = entries.filter((shift) =>
    shiftQrAvailability(shift, nowMs) === 'early'
  ).sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at))
  if (upcoming.length) return { mode: 'waiting', shift: upcoming[0] }

  return { mode: 'empty' }
}
