// Store exact instants, but display and edit calendar days in the console's time zone.
const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kathmandu' })
const readable = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', dateStyle: 'medium' })

export function adminDay(value) {
  return value && Number.isFinite(Date.parse(value)) ? calendar.format(new Date(value)) : ''
}

export function adminDate(value) {
  if (!value) return 'No end date'
  return Number.isFinite(Date.parse(value)) ? readable.format(new Date(value)) : 'Invalid date'
}

export function endOfAdminDay(day) {
  return day ? new Date(day + 'T23:59:59+05:45').toISOString() : null
}
