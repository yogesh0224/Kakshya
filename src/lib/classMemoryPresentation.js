export function memoryPositionLabel(entry) {
  if (!entry) return 'Teaching moment'
  if (entry.kind === 'whiteboard') return entry.boardName || 'Whiteboard'
  if (entry.resourceKind === 'slides') return 'Slide ' + Number(entry.page || 1)
  if (entry.resourceKind === 'image') return 'Image'
  if (entry.resourceKind === 'link') return 'Reference'
  return 'Page ' + Number(entry.page || 1)
}

export function isMemoryRevisit(trace = [], index = 0) {
  const entry = trace[index]
  if (!entry) return false

  if (entry.kind === 'whiteboard') {
    return trace.slice(0, index).some(
      (item) => item.kind === 'whiteboard' && item.boardId === entry.boardId,
    )
  }

  if (entry.kind !== 'resource') return false

  return trace.slice(0, index).some(
    (item) =>
      item.kind === 'resource' &&
      item.resourceId === entry.resourceId &&
      Number(item.page || 1) === Number(entry.page || 1),
  )
}

export function memoryFlowLabel(entry, index = 0, trace = []) {
  const label = memoryPositionLabel(entry)
  return isMemoryRevisit(trace, index) ? label + ' again' : label
}

export function memoryTransitionLabel(entry, previous, index = 0, trace = []) {
  if (!entry || !previous) return ''

  if (entry.kind === 'whiteboard') {
    if (previous.kind === 'resource') {
      return 'Teacher moved from ' + memoryPositionLabel(previous) + ' to the board'
    }
    return 'Teacher continued on ' + memoryPositionLabel(entry)
  }

  if (entry.kind === 'resource') {
    if (isMemoryRevisit(trace, index)) {
      return 'Teacher returned to ' + memoryPositionLabel(entry)
    }

    if (previous.kind === 'whiteboard') {
      return 'Teacher returned to the material'
    }

    if (previous.kind === 'resource' && previous.resourceId === entry.resourceId) {
      return 'Teacher continued to ' + memoryPositionLabel(entry)
    }

    return 'Teacher switched material'
  }

  return ''
}

export function memoryFlowPreview(trace = [], limit = 4) {
  const visible = trace.slice(0, limit).map((entry, index) => ({
    id: entry.id || String(index),
    kind: entry.kind,
    label: memoryFlowLabel(entry, index, trace),
  }))

  return {
    items: visible,
    remaining: Math.max(trace.length - visible.length, 0),
  }
}

export function memoryMomentTimeLabel(entry) {
  if (!Number.isFinite(entry?.atSeconds) || entry.atSeconds < 0) return ''
  const minute = Math.floor(entry.atSeconds / 60)
  const second = Math.floor(entry.atSeconds % 60)
  return String(minute).padStart(2, '0') + ':' + String(second).padStart(2, '0')
}

export function memoryMomentCaptureLabel(entry) {
  if (entry?.captureStatus === 'moment') return 'Captured during this visit'
  if (entry?.captureStatus === 'legacy-final') return 'Older lesson · final saved annotations shown'
  return ''
}


export function searchMemoryMoments(trace = [], query = '', { bookmarkedIndexes = [], onlyBookmarked = false } = {}) {
  const term = String(query || '').trim().toLocaleLowerCase()
  const favorites = new Set(bookmarkedIndexes.filter((index) => Number.isInteger(index) && index >= 0))
  return trace.flatMap((entry, index) => {
    if (!entry || (onlyBookmarked && !favorites.has(index))) return []
    const title = entry.kind === 'whiteboard'
      ? entry.boardName || 'Whiteboard'
      : entry.resourceName || 'Class resource'
    const position = memoryPositionLabel(entry)
    const keywords = [
      title,
      position,
      memoryFlowLabel(entry, index, trace),
      memoryMomentTimeLabel(entry),
      entry.kind === 'whiteboard' ? 'whiteboard board writing' : (entry.resourceKind || 'resource') + ' resource',
      'moment ' + (index + 1),
    ].join(' ').toLocaleLowerCase()
    if (term && !keywords.includes(term)) return []
    return [{
      index,
      id: entry.id || String(index),
      title,
      position,
      atSeconds: entry.atSeconds,
      bookmarked: favorites.has(index),
    }]
  })
}
