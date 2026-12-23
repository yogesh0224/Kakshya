// Keep one source of truth for reloads, shared links and browser history.
export function classroomSection(params) {
  if (['weekly', 'date'].includes(params.get('ttView'))) return 'schedule'
  const section = params.get('section')
  return ['rooms', 'schedule', 'teachers'].includes(section) ? section : 'today'
}

export function classroomDestination(previous, section, classId) {
  const next = new URLSearchParams(previous)
  next.set('tab', 'classroom')
  next.delete('ttView')
  next.delete('ttDate')
  if (classId) next.set('ttClass', String(classId))
  else next.delete('ttClass')
  if (section === 'today') next.delete('section')
  else next.set('section', section)
  return next
}
