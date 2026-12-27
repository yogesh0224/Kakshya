const STORAGE_PREFIX = 'kakshya:live-room:v1:'
const EVENT_NAME = 'kakshya:live-room-state'

function storageKey(classId) {
  return STORAGE_PREFIX + classId
}

function getBroadcastChannel(classId) {
  if (typeof window === 'undefined' || typeof window.BroadcastChannel === 'undefined' || !classId) {
    return null
  }
  try {
    return new window.BroadcastChannel('kakshya:live-room:' + classId)
  } catch {
    return null
  }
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

export function isLiveRoomStateEqual(a, b) {
  if (a === b) return true
  if (!a || !b) return false

  if (
    a.classId !== b.classId ||
    a.liveSessionId !== b.liveSessionId ||
    a.status !== b.status ||
    a.followEnabled !== b.followEnabled ||
    a.mode !== b.mode ||
    a.page !== b.page ||
    a.teachingMode !== b.teachingMode ||
    a.revision !== b.revision ||
    Boolean(a.serverBacked) !== Boolean(b.serverBacked)
  ) {
    return false
  }

  const resA = a.resource?.id || ''
  const resB = b.resource?.id || ''
  if (resA !== resB) return false

  const boardA = a.board?.id || ''
  const boardB = b.board?.id || ''
  if (boardA !== boardB) return false

  if (JSON.stringify(a.viewport || null) !== JSON.stringify(b.viewport || null)) return false
  if (JSON.stringify(a.annotations || []) !== JSON.stringify(b.annotations || [])) return false
  if (JSON.stringify(a.questions || []) !== JSON.stringify(b.questions || [])) return false
  if (JSON.stringify(a.participantSignals || {}) !== JSON.stringify(b.participantSignals || {})) return false

  return true
}

export function publishLiveRoomState(classId, state) {
  if (typeof window === 'undefined' || !classId) return null

  const current = getLiveRoomState(classId) || {}
  const incomingSessionId = state?.liveSessionId || ''
  const resetSession = Boolean(
    state?.resetSession ||
    (incomingSessionId && current.liveSessionId && current.liveSessionId !== incomingSessionId),
  )
  const base = resetSession ? {} : current
  const next = {
    ...base,
    ...state,
    classId,
    liveSessionId: incomingSessionId || base.liveSessionId || '',
    status: state?.status || base.status || 'live',
  }
  delete next.resetSession

  // Retain existing participant signals and questions if not specified in incoming state
  if (state?.participantSignals === undefined && base.participantSignals) {
    next.participantSignals = base.participantSignals
  }
  if (state?.questions === undefined && base.questions) {
    next.questions = base.questions
  }

  if (!resetSession && current && isLiveRoomStateEqual(current, next)) {
    return current
  }

  next.updatedAt = new Date().toISOString()
  try {
    window.localStorage.setItem(storageKey(classId), JSON.stringify(next))
  } catch {
    // quota exceeded or disabled
  }

  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { classId, state: next } }))

  // Post to BroadcastChannel for instant cross-tab live synchronization
  try {
    const bc = getBroadcastChannel(classId)
    if (bc) {
      bc.postMessage(next)
      bc.close()
    }
  } catch {
    // ignore
  }

  return next
}

function canMutateSession(room, liveSessionId) {
  if (!room) return false
  if (room.status !== 'live') return false
  if (!room.liveSessionId || !liveSessionId) return true
  return room.liveSessionId === liveSessionId
}

export function endLiveRoom(classId, liveSessionId = '') {
  const current = getLiveRoomState(classId) || {}
  if (current.liveSessionId && current.liveSessionId !== liveSessionId) return current

  return publishLiveRoomState(classId, {
    liveSessionId: liveSessionId || current.liveSessionId || '',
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

  let channel = null
  try {
    channel = getBroadcastChannel(classId)
    if (channel) {
      channel.onmessage = (event) => {
        if (event.data && typeof event.data === 'object') {
          callback(event.data)
        }
      }
    }
  } catch {
    // ignore
  }

  window.addEventListener(EVENT_NAME, handleLocal)
  window.addEventListener('storage', handleStorage)

  return () => {
    window.removeEventListener(EVENT_NAME, handleLocal)
    window.removeEventListener('storage', handleStorage)
    if (channel) {
      try {
        channel.close()
      } catch {
        // ignore
      }
    }
  }
}

export function updateLiveParticipantSignal(classId, participantId, patch, liveSessionId = '') {
  if (!classId || !participantId) return null
  const current = getLiveRoomState(classId) || {}
  if (!canMutateSession(current, liveSessionId)) return current

  const participantSignals = current.participantSignals || {}
  return publishLiveRoomState(classId, {
    liveSessionId: liveSessionId || current.liveSessionId || '',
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

export function removeLiveParticipantSignal(classId, participantId, liveSessionId = '') {
  if (!classId || !participantId) return null
  const current = getLiveRoomState(classId) || {}
  if (!canMutateSession(current, liveSessionId)) return current

  const participantSignals = { ...(current.participantSignals || {}) }
  delete participantSignals[participantId]
  return publishLiveRoomState(classId, {
    liveSessionId: liveSessionId || current.liveSessionId || '',
    participantSignals,
  })
}

export function addLiveQuestion(classId, question, liveSessionId = '') {
  if (!classId || !question?.id || !question?.text) return null
  const current = getLiveRoomState(classId) || {}
  if (!canMutateSession(current, liveSessionId)) return current

  const questions = Array.isArray(current.questions) ? current.questions : []
  if (questions.some((item) => item.id === question.id)) return current

  return publishLiveRoomState(classId, {
    liveSessionId: liveSessionId || current.liveSessionId || '',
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

export function resolveLiveQuestion(classId, questionId, liveSessionId = '') {
  if (!classId || !questionId) return null
  const current = getLiveRoomState(classId) || {}
  if (!canMutateSession(current, liveSessionId)) return current

  const questions = Array.isArray(current.questions) ? current.questions : []
  return publishLiveRoomState(classId, {
    liveSessionId: liveSessionId || current.liveSessionId || '',
    questions: questions.map((question) =>
      question.id === questionId
        ? { ...question, answered: true, answeredAt: new Date().toISOString() }
        : question,
    ),
  })
}
