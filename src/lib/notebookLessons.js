import { classMemoryDayKey as dateKey } from './classNotebookDates'

export function dateLabel(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return 'Earlier class'
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function shortDate(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function timeLabel(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function durationLabel(seconds) {
  const minutes = Math.max(1, Math.round(Number(seconds || 0) / 60))
  return minutes + ' min'
}

// Keep the caller's chronological order. The caller supplies the accessible
// records and the title resolver, so this module never reads a user session.
export function notebookResults(memories, titleFor, normalizedQuery, selectedDay) {
  const textMatchedMemories = normalizedQuery
    ? memories.filter((memory) =>
        [titleFor(memory), dateLabel(memory.endedAt), shortDate(memory.endedAt)].some((value) =>
          String(value || '')
            .toLocaleLowerCase()
            .includes(normalizedQuery),
        ),
      )
    : memories
  const visibleMemories = selectedDay
    ? textMatchedMemories.filter((memory) => dateKey(memory.endedAt) === selectedDay)
    : textMatchedMemories

  const grouped = visibleMemories.reduce((groups, memory) => {
    const key = dateKey(memory.endedAt)
    const current = groups.find((group) => group.key === key)
    if (current) current.memories.push(memory)
    else groups.push({ key, date: memory.endedAt, memories: [memory] })
    return groups
  }, [])

  return { grouped, visibleMemories }
}
