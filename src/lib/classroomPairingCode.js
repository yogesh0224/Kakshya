// A room/device setup token is never the four-digit daily teaching PIN.
// Keep this validation local so a common mix-up cannot count as a server attempt.
export function roomSetupCodeError(raw) {
  const code = typeof raw === 'string' ? raw.trim() : ''
  if (!code) return 'Enter the room setup code.'
  if (/^[0-9]{4}$/.test(code)) {
    return 'That is a teaching PIN. Use the longer room setup code from Institutions → Classrooms → Rooms & boards.'
  }
  if (code.length < 32 || code.length > 128) {
    return 'Paste the full room setup code from Institutions → Classrooms → Rooms & boards.'
  }
  return ''
}
