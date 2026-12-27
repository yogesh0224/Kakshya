// Client-only deterministic representation of the Django TeachingSession
// board checkpoint. Undo stacks are browser UI state, never stored in memory.
export function assembleBoardMemory({
  sheets, resourceInk, visits, mode, activeId, resourceId, resourcePages, followEnabled = false,
}) {
  const boards = (sheets || []).map(({ id, name, backgroundStyle, strokes }) => ({
    id, name, backgroundStyle, strokes,
  }))
  const pages = Object.entries(resourceInk || {}).map(([key, sheet]) => {
    const separator = key.lastIndexOf(':')
    return {
      resourceId: key.slice(0, separator),
      page: Number(key.slice(separator + 1)),
      strokes: sheet.strokes,
    }
  }).sort((a, b) => a.resourceId.localeCompare(b.resourceId) || a.page - b.page)
  return {
    boards, pages, visits: (visits || []).map(({viewportCaptureLimited, ...visit}) => visit),
    stage: { follow_enabled: followEnabled, ...(mode === 'resource'
      ? { mode: 'resource', id: resourceId, page: resourcePages?.[resourceId] || 1 }
      : { mode: 'whiteboard', id: activeId, page: 1 }) },
  }
}

export function hydrateBoardMemory(data) {
  return {
    sheets: (data.boards || []).map((item) => ({
      id: item.id, name: item.name, backgroundStyle: item.backgroundStyle,
      strokes: item.strokes || [], undo: [], redo: [],
    })),
    resourceInk: Object.fromEntries((data.pages || []).map((item) => [
      item.resourceId + ':' + item.page,
      { strokes: item.strokes || [], undo: [], redo: [] },
    ])),
    visits: data.visits || [],
    followEnabled: data.stage?.follow_enabled === true,
    mode: data.stage?.mode || 'whiteboard',
    activeId: data.stage?.mode === 'whiteboard' ? data.stage.id : (data.boards?.[0]?.id || 'board-1'),
    resourceId: data.stage?.mode === 'resource' ? data.stage.id : '',
    resourcePages: data.stage?.mode === 'resource'
      ? { [data.stage.id]: data.stage.page || 1 } : {},
    revision: data.revision,
  }
}
