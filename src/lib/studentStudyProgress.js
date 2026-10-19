import { getAuthSession } from './localAuth'
import { getMemoryTraceItems } from './localSessions'

// Only non-sensitive navigation coordinates are cached. Never cache lesson
// content, handwritten strokes, or class membership here. Each account and
// class has a separate key so shared devices do not mix students' positions.
const PREFIX = 'kakshya:student-study-position:v1:'
const MAX_MOMENTS = 100000

function keyFor(studentId, classId) {
  const student = String(studentId || '').trim()
  const classroom = String(classId || '').trim()
  if (!student || !classroom) return ''
  return PREFIX + encodeURIComponent(student) + ':' + encodeURIComponent(classroom)
}

function safeStorage() {
  try { return typeof window !== 'undefined' ? window.localStorage : null }
  catch { return null }
}

export function readStudyProgress(classId, studentId = getAuthSession()?.userId) {
  const key = keyFor(studentId, classId)
  if (!key) return null
  try {
    const raw = safeStorage()?.getItem(key)
    if (!raw) return null
    const record = JSON.parse(raw)
    const index = Number(record?.momentIndex)
    const total = Number(record?.totalMoments)
    if (typeof record?.sessionId !== 'string' || !record.sessionId
      || !Number.isInteger(index) || index < 0
      || !Number.isInteger(total) || total < 1 || total > MAX_MOMENTS
      || index >= total) return null
    return {
      sessionId: record.sessionId,
      momentIndex: index,
      totalMoments: total,
      viewedAt: typeof record.viewedAt === 'number' && Number.isFinite(record.viewedAt)
        ? record.viewedAt : 0,
    }
  } catch { return null }
}

export function saveStudyProgress(
  classId, sessionId, momentIndex, totalMoments,
  studentId = getAuthSession()?.userId,
) {
  const key = keyFor(studentId, classId)
  const index = Number(momentIndex)
  const total = Number(totalMoments)
  if (!key || !sessionId || !Number.isInteger(index) || index < 0
    || !Number.isInteger(total) || total < 1 || total > MAX_MOMENTS
    || index >= total) return false
  try {
    safeStorage()?.setItem(key, JSON.stringify({
      sessionId: String(sessionId),
      momentIndex: index,
      totalMoments: total,
      viewedAt: Date.now(),
    }))
    return Boolean(safeStorage())
  } catch { return false }
}

export function resumeMomentIndex(progress, sessionId, momentCount) {
  const count = Number(momentCount)
  if (!Number.isInteger(count) || count <= 0
    || progress?.sessionId !== String(sessionId)) return 0
  const index = Number(progress.momentIndex)
  return Number.isInteger(index) && index >= 0 && index < count ? index : 0
}

export function resumeMemoryPath(classId, memory, progress) {
  const url = '/student/classes/' + encodeURIComponent(String(classId))
    + '/memory/' + encodeURIComponent(String(memory.id))
  const index = resumeMomentIndex(progress, memory.id,
    getMemoryTraceItems(memory).length)
  return progress?.sessionId === String(memory.id) ? url + '?moment=' + index : url
}
