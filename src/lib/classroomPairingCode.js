// A room/device setup token is never the four-digit daily teaching PIN.
// Keep this validation local so a common mix-up cannot count as a server attempt.
export function roomSetupCodeError(raw) {
  const code = typeof raw === 'string' ? raw.trim() : ''
  if (!code) return 'Enter the room setup code.'
  if (/^(?:[0-9]{4}|[0-9]{12})$/.test(code)) {
    return 'That is a teaching PIN. Use the longer room setup code from Institutions → Classrooms → Rooms & boards.'
  }
  if (/^[0-9]{6}$/.test(code)) return 'That is a board connection code. Enter it on the coordinator device, not here.'
  if (validOpeningCode(code)) return 'That is a teacher opening code. Use it on your signed-in teacher device.'
  if (code.length < 32 || code.length > 128 || !/^[A-Za-z0-9_-]+$/.test(code)) {
    return 'Paste the full room setup code from Institutions → Classrooms → Rooms & boards.'
  }
  return ''
}

export const validBoardConnectionCode = value => typeof value === 'string' && /^[0-9]{6}$/.test(value)
export const validTeacherPin = value => typeof value === 'string' && /^(?:[0-9]{4}|[0-9]{12})$/.test(value)
export const validOpeningCode = value => typeof value === 'string' &&
  /^(?:[2-9A-HJ-NP-Z]{12}|[2-9A-HJ-NP-Z]{4}(?:-[2-9A-HJ-NP-Z]{4}){2}|[2-9A-HJ-NP-Z]{4}(?: [2-9A-HJ-NP-Z]{4}){2})$/i.test(value.trim())

export function classroomCredentialError(value, expected) {
  if (!value) return ''
  const raw = typeof value === 'string' ? value : ''
  if (expected === 'connection' && validBoardConnectionCode(raw) ||
      expected === 'pin' && validTeacherPin(raw) ||
      expected === 'opening' && validOpeningCode(raw)) return ''
  if (expected !== 'pin' && validTeacherPin(raw)) return 'This is a teaching PIN, not this code.'
  if (expected !== 'connection' && validBoardConnectionCode(raw)) return 'This is a six-digit board connection code for the coordinator.'
  if (expected !== 'opening' && validOpeningCode(raw)) return 'This is a teacher opening code for the signed-in teacher device.'
  return expected === 'connection' ? 'Enter exactly the six displayed digits.' :
    expected === 'pin' ? 'Enter your 12-digit daily PIN or 4-digit institution PIN.' :
      'Enter the complete opening code (12 letters/digits, optionally in three groups of four).'
}
