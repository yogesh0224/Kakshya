// The setup credential is high-entropy and case-sensitive. Spaces are only
// display separators; never truncate, lowercase, or shorten the actual code.
export const normalizeRoomSetupCode = (raw) =>
  typeof raw === 'string' ? raw.replace(/\s+/g, '') : ''

export function formatRoomSetupCode(raw) {
  const token = normalizeRoomSetupCode(raw)
  return token.match(/.{1,4}/g)?.join(' ') || ''
}

// Never send a teacher's four-digit daily PIN as a pairing attempt.
export function roomSetupCodeError(raw) {
  const code = normalizeRoomSetupCode(raw)
  if (!code) return 'Enter the room setup code.'
  if (/^[0-9]{4}$/.test(code)) {
    return 'That is a teaching PIN. Use the longer room setup code from Institutions → Classrooms → Rooms & boards.'
  }
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(code)) {
    return 'Paste the full room setup code from Institutions → Classrooms → Rooms & boards.'
  }
  return ''
}
