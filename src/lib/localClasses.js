const STORAGE_KEY = 'kakshya:created-classes'
const SERVER_STORAGE_KEY = 'kakshya:server-classes:v1'
const SERVER_EVENT_NAME = 'kakshya:server-classes-changed'

function readArray(key) {
  if (typeof window === 'undefined') return []

  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return []
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function readStoredClasses() {
  return readArray(STORAGE_KEY)
}

function readServerClasses() {
  return readArray(SERVER_STORAGE_KEY)
}

function writeServerClasses(items) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(SERVER_STORAGE_KEY, JSON.stringify(items))
  window.dispatchEvent(new Event(SERVER_EVENT_NAME))
}

export function getCreatedClasses() {
  const keyed = new Map()
  readStoredClasses().forEach((item) => keyed.set(item.id, item))
  readServerClasses().forEach((item) => keyed.set(item.id, item))
  return [...keyed.values()]
}

export function getServerClasses() {
  return readServerClasses()
}

export function replaceServerClasses(items) {
  writeServerClasses(Array.isArray(items) ? items : [])
}

export function upsertServerClass(item) {
  if (!item?.id) return
  const current = readServerClasses()
  writeServerClasses([item, ...current.filter((entry) => entry.id !== item.id)])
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
