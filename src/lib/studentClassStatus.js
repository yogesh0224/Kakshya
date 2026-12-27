// UI labels describe verified versus cached classroom data without using a
// timetable or browser cache as proof that a real lesson is live.
export function studentClassStatus(item, directoryStatus = 'ready') {
  if (item.operationalStatus === 'archived' || item.archived) {
    return { label: 'Archived', tone: 'muted', order: 5 }
  }
  if (item.operationalStatus === 'suspended' || item.operationalStatus === 'paused') {
    return { label: 'Paused', tone: 'muted', order: 4 }
  }
  if (item.serverBacked && directoryStatus !== 'ready') {
    return { label: 'Previously loaded · verifying', tone: 'muted', order: 2 }
  }
  if (item.serverBacked) {
    return { label: 'Joined', tone: 'brand', order: 1 }
  }
  if (item.state === 'recent') return { label: 'Recent', tone: 'brand', order: 1 }
  return { label: 'Joined', tone: 'brand', order: 2 }
}

// A timetable, a cached room and an active session alone are never permission.
export function followableLessonId(item, session, room) {
  if (!item?.id || item.archived || (item.operationalStatus && item.operationalStatus !== 'active')) return ''
  if (item.serverBacked) {
    return session?.classId === item.id && session.status === 'active' && session.followEnabled === true
      ? session.id || '' : ''
  }
  return room?.classId === item.id && !room.serverBacked && room.status === 'live' && room.followEnabled === true
    ? room.liveSessionId || '' : ''
}
