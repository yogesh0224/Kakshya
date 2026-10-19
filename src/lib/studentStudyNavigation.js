import { memoryMomentTimeLabel, memoryPositionLabel } from './classMemoryPresentation.js'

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
      label: memoryPositionLabel(entry),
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
  return (memory?.resourceArtifacts || []).find((artifact) => artifact.momentId === entry.id)
    || (memory?.resourceArtifacts || []).find(
      (artifact) => artifact.resourceId === entry.resourceId
        && Number(artifact.page || 1) === Number(entry.page || 1),
    )
    || null
}
