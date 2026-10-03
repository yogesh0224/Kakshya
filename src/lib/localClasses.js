const STORAGE_KEY = 'kakshya:created-classes'

function readStoredClasses() {
  if (typeof window === 'undefined') return []

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

export function getCreatedClasses() {
  return readStoredClasses()
}

export function saveCreatedClass(item) {
  if (typeof window === 'undefined') return

  const current = readStoredClasses()
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify([item, ...current]))
}

export function generateJoinCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''

  for (let index = 0; index < 6; index += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)]
  }

  return code
}
