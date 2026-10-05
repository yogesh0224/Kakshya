const STORAGE_PREFIX = 'kakshya:live-room:v1:'
const EVENT_NAME = 'kakshya:live-room-state'

function storageKey(classId) {
  return STORAGE_PREFIX + classId
}

export function getLiveRoomState(classId) {
  if (typeof window === 'undefined' || !classId) return null

  try {
    const raw = window.localStorage.getItem(storageKey(classId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function publishLiveRoomState(classId, state) {
  if (typeof window === 'undefined' || !classId) return null

  const current = getLiveRoomState(classId) || {}
  const next = {
    ...current,
    ...state,
    classId,
    status: state?.status || current.status || 'live',
    updatedAt: new Date().toISOString(),
  }

  window.localStorage.setItem(storageKey(classId), JSON.stringify(next))
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { classId, state: next } }))
  return next
}

export function endLiveRoom(classId) {
  const current = getLiveRoomState(classId) || {}
  return publishLiveRoomState(classId, {
    ...current,
    status: 'ended',
    endedAt: new Date().toISOString(),
  })
}

export function subscribeToLiveRoomState(classId, callback) {
  if (typeof window === 'undefined' || !classId || typeof callback !== 'function') {
    return () => undefined
  }

  function handleLocal(event) {
    if (event.detail?.classId !== classId) return
    callback(event.detail.state)
  }

  function handleStorage(event) {
    if (event.key !== storageKey(classId)) return
    try {
      callback(event.newValue ? JSON.parse(event.newValue) : null)
    } catch {
      callback(null)
    }
  }

  window.addEventListener(EVENT_NAME, handleLocal)
  window.addEventListener('storage', handleStorage)

  return () => {
    window.removeEventListener(EVENT_NAME, handleLocal)
    window.removeEventListener('storage', handleStorage)
  }
}


export function updateLiveParticipantSignal(classId, participantId, patch) {
  if (!classId || !participantId) return null
  const current = getLiveRoomState(classId) || {}
  const participantSignals = current.participantSignals || {}

  return publishLiveRoomState(classId, {
    participantSignals: {
      ...participantSignals,
      [participantId]: {
        ...(participantSignals[participantId] || {}),
        ...patch,
        id: participantId,
        updatedAt: new Date().toISOString(),
      },
    },
  })
}

export function addLiveQuestion(classId, question) {
  if (!classId || !question?.id || !question?.text) return null
  const current = getLiveRoomState(classId) || {}
  const questions = Array.isArray(current.questions) ? current.questions : []

  if (questions.some((item) => item.id === question.id)) return current

  return publishLiveRoomState(classId, {
    questions: [
      ...questions,
      {
        ...question,
        answered: false,
        createdAt: question.createdAt || new Date().toISOString(),
      },
    ],
  })
}

export function resolveLiveQuestion(classId, questionId) {
  if (!classId || !questionId) return null
  const current = getLiveRoomState(classId) || {}
  const questions = Array.isArray(current.questions) ? current.questions : []

  return publishLiveRoomState(classId, {
    questions: questions.map((question) =>
      question.id === questionId
        ? { ...question, answered: true, answeredAt: new Date().toISOString() }
        : question,
    ),
  })
}
