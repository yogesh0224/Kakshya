import { memoryMomentTimeLabel, memoryFlowLabel } from './classMemoryPresentation.js'

// Build navigation only from a Class Memory already authorized for this student.
export function buildClassStudyNavigation(memory, resourceId, artifacts = []) {
  const pages = artifacts.map((artifact) => ({
    key: 'page:' + Number(artifact.page || 1),
    page: Number(artifact.page || 1),
    annotated: Boolean(artifact.strokes?.length),
  }))

  const trace = (memory?.teachingTrace || []).filter(
    (entry) => entry?.kind === 'resource' || entry?.kind === 'whiteboard',
  )
  const boards = []
  const seenBoards = new Set()
  const moments = trace.map((entry, index) => {
    if (entry.kind === 'whiteboard' && entry.boardId && !seenBoards.has(String(entry.boardId))) {
      seenBoards.add(String(entry.boardId))
      boards.push({
        key: 'board:' + entry.boardId,
        boardId: String(entry.boardId),
        label: entry.boardName || 'Whiteboard',
      })
    }
    return {
      key: 'moment:' + index,
      index,
      entry,
      label: memoryFlowLabel(entry, index, trace),
      context: entry.kind === 'resource'
        ? entry.resourceName || 'Class material'
        : entry.boardName || 'Whiteboard',
      time: memoryMomentTimeLabel(entry),
      currentResource: entry.kind === 'resource' && String(entry.resourceId) === String(resourceId),
    }
  })
  return { pages, boards, moments }
}

export function studyNavigationSequence(key, { pages = [], boards = [], moments = [] }) {
  if (String(key).startsWith('moment:')) return moments
  if (String(key).startsWith('board:')) return boards
  return pages
}

export function findStudyMomentArtifact(memory, entry) {
  if (!entry || entry.kind !== 'resource') return null
  return (entry.id ? (memory?.resourceArtifacts || []).find((artifact) => artifact.momentId === entry.id
      && artifact.resourceId === entry.resourceId && Number(artifact.page || 1) === Number(entry.page || 1)) : null)
    || (memory?.resourceArtifacts || []).find(
      (artifact) => !artifact.momentId && artifact.resourceId === entry.resourceId
        && Number(artifact.page || 1) === Number(entry.page || 1),
    )
    || null
}


// Follow the class in its saved order by default, preserving any deep link.
// A slide visited twice must resolve to a real moment, not a fabricated page.
export function resolveClassReplayTarget(navigation, { resourceId = '', page = 0, boardId = '', momentIndex = null } = {}) {
  const moments = navigation?.moments || []
  const requestedIndex = momentIndex === null || momentIndex === '' ? null : Number(momentIndex)
  if (requestedIndex !== null && Number.isInteger(requestedIndex)
      && requestedIndex >= 0 && requestedIndex < moments.length) {
    return moments[requestedIndex].key
  }
  if (boardId) {
    const match = [...moments].reverse().find(
      (item) => item.entry.kind === 'whiteboard' && String(item.entry.boardId) === String(boardId),
    )
    if (match) return match.key
  }
  if (Number(page) > 0 && resourceId) {
    const match = [...moments].reverse().find(
      (item) => item.entry.kind === 'resource'
        && String(item.entry.resourceId) === String(resourceId)
        && Number(item.entry.page || 1) === Number(page),
    )
    if (match) return match.key
  }
  return moments[0]?.key || navigation?.pages?.[0]?.key || 'page:1'
}
