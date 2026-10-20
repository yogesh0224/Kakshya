// Choose a real, writable teaching class before a learner-class shortcut.
// Never use a paused/archived class as the headline teaching action.
export function chooseFocus(teaching = [], learning = []) {
  const eligible = (item) => !item.archived &&
    (!item.operationalStatus || item.operationalStatus === 'active')
  const priority = { live: 0, noSchedule: 1, upcoming: 2, setup: 3 }
  const candidates = teaching.filter(eligible).map((item) => ({ item, mode: 'teaching' }))
  if (!candidates.length) {
    candidates.push(...learning.filter(eligible).map((item) => ({ item, mode: 'learning' })))
  }
  return candidates.sort((a, b) => (priority[a.item.state] ?? 4) - (priority[b.item.state] ?? 4))[0] || null
}
