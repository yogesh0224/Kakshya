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

  const recovery = entries.filter(shift => ['closing', 'recovery'].includes(shift.status))
  if (recovery.length) return { mode: 'blocked', options: recovery }

  const opened = entries.filter((shift) => shift.status === 'active' && shift.teaching_ready)
  const inaccessible = entries.filter((shift) => shift.status === 'active' && !shift.teaching_ready)
  // If nothing on this board has been opened, do not bypass an active
  // shift bound to another board by opening another overlapping class.
  if (!opened.length && inaccessible.length) {
    // A shift may have been QR-approved by a previous board cookie, then
    // the physical room was paired again. An assigned teacher can explicitly
    // approve moving an IDLE shift; never offer PIN entry or silent takeover.
    const transferable = inaccessible.filter((shift) => shift.transfer_available === true)
    if (transferable.length) return choose(transferable, 'transfer')
    return { mode: 'blocked', options: inaccessible }
  }

  const ready = entries.filter((shift) =>
    shift.status === 'planned' &&
    shiftQrAvailability(shift, nowMs) === 'ready' &&
    (shift.board_launch_required
      ? shift.coordinator_launch_ready === true
      : true))
  // A full-day shift can remain open when another class arrives in the room.
  // Let a teacher choose which class is actually present, not assume that
  // the earlier opened shift should always win.
  const available = [...opened, ...ready]
  if (available.length === 1) {
    const selected = available[0]
    return {
      mode: selected.status === 'active' || selected.pin_open_ready === true ? 'handoff' : 'opening',
      shift: selected, selectedFromMany: false,
    }
  }
  if (available.length > 1) {
    const selected = available.find((shift) => shift.id === selectedShiftId)
    return selected ? {
      mode: selected.status === 'active' || selected.pin_open_ready === true ? 'handoff' : 'opening',
      shift: selected, selectedFromMany: true, options: available,
    } : { mode: 'choose', options: available }
  }

  const waitingLaunch = entries.filter((shift) =>
    shift.status === 'planned' &&
    shift.board_launch_required === true &&
    !shift.coordinator_launch_ready &&
    shiftQrAvailability(shift, nowMs) === 'ready'
  ).sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at))
  if (waitingLaunch.length) return choose(waitingLaunch, 'await-coordinator')

  const upcoming = entries.filter((shift) =>
    shiftQrAvailability(shift, nowMs) === 'early'
  ).sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at))
  if (upcoming.length) return { mode: 'waiting', shift: upcoming[0] }

  // An expired shift still existed today. Do not misreport it as "no
  // shifts today" or offer the opening QR outside the approval window.
  const finished = entries.filter((shift) => shift.status === 'expired' ||
    (shift.status === 'planned' && Number.isFinite(Date.parse(shift.closes_at)) &&
      Date.parse(shift.closes_at) <= nowMs))
  if (finished.length) return { mode: 'finished', shift: finished[finished.length - 1] }
  if (entries.some(shift => shift.status === 'closed')) return { mode: 'finished', shift: entries.filter(shift => shift.status === 'closed').at(-1) }
  if (entries.some(shift => shift.status === 'cancelled')) return { mode: 'cancelled' }

  return { mode: 'empty' }
}

// A PIN entry is scoped to one currently eligible teacher on the visible shift.
export function boardTeacherEntryAllowed(view, entry) {
  if (view?.mode !== 'handoff' || !view.shift || view.shift.pin_locked || entry?.shiftId !== view.shift.id) return false
  return Array.isArray(view.shift.teachers) && view.shift.teachers.some(teacher =>
    teacher.id === entry.teacherId && teacher.pin_issued === true &&
    (teacher.can_start_now === true || (teacher.can_start_now === undefined && !teacher.used_today && teacher.available_now !== false)))
}

export function verifiedBoardStartReceipt(payload, teacherId) {
  return Boolean(payload?.started === true && payload.teacher_id === teacherId &&
    payload.personal_identity_verified === false && payload.class_materials_unlocked === true &&
    payload.private_resources_unlocked === false)
}

export function verifiedBoardLobby(payload, mode) {
  const id = mode === 'room' ? payload?.room_id : payload?.class_id
  return typeof id === 'string' && Boolean(id) && Array.isArray(payload.shifts)
    && new Set(payload.shifts.map(shift => shift?.id)).size === payload.shifts.length
    && payload.shifts.every(shift => shift && typeof shift.id === 'string' && Boolean(shift.id)
      && ['planned','active','closing','recovery','closed','cancelled','expired'].includes(shift.status)
      && (!shift.current_teacher_id || !shift.teaching_ready || (shift.status === 'active'
        && typeof shift.current_teacher_id === 'string' && Number.isFinite(Date.parse(shift.teaching_started_at))))
      && (!shift.teachers || (Array.isArray(shift.teachers) && shift.teachers.every(teacher => teacher && typeof teacher.id === 'string'))))
}

export function verifiedOpeningChallenge(payload, now = Date.now()) {
  return Boolean(typeof payload?.challenge === 'string' && payload.challenge.length >= 32
    && payload.challenge.length <= 256 && typeof payload.board_transfer === 'boolean'
    && Date.parse(payload.expires_at) > now)
}
