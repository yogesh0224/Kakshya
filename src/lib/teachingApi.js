import { requestKakshya } from './authenticateApi'
import { buildTeachingContextSnapshot } from './classMemoryContext'
import { getLiveRoomState, publishLiveRoomState } from './localLiveRoom'
import {
  replaceServerClassMemories,
  upsertServerClassMemory,
} from './localSessions'

function apiError(payload, fallback) {
  if (typeof payload?.detail === 'string' && payload.detail.trim()) return payload.detail
  if (Array.isArray(payload?.detail)) return payload.detail.join(' ')
  if (payload && typeof payload === 'object') {
    const first = Object.values(payload).flat().find((value) => typeof value === 'string')
    if (first) return first
  }
  return fallback
}

function frontendKind(kind) {
  return kind === 'pptx' ? 'slides' : kind || 'pdf'
}

function durationSeconds(startedAt, endedAt) {
  const start = new Date(startedAt || 0).getTime()
  const end = new Date(endedAt || 0).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0
  return Math.max(Math.round((end - start) / 1000), 0)
}

export function normalizeServerTeachingSession(payload) {
  if (!payload?.id) return null
  return {
    id: String(payload.id),
    classId: payload.classroom_id ? String(payload.classroom_id) : '',
    teachingMode: payload.mode || 'classroom',
    status: payload.status || 'active',
    currentStage: payload.current_stage || {},
    revision: Number(payload.revision || 0),
    startedAt: payload.started_at || '',
    endedAt: payload.ended_at || '',
    serverBacked: true,
  }
}

export function normalizeServerMemory(payload) {
  if (!payload?.id) return null

  const snapshot = payload.snapshot || {}
  const annotations = Array.isArray(snapshot.annotations) ? snapshot.annotations : []
  const annotationByKey = new Map(
    annotations.map((item) => [String(item.target_key || ''), item.strokes || []]),
  )
  const traceSource = Array.isArray(snapshot.trace) ? snapshot.trace : []
  const trace = traceSource
    .map((item) => {
      if (item?.kind === 'resource' && item.resource?.id) {
        const resourceId = String(item.resource.id)
        const page = Number(item.resource.position || 1)
        return {
          id: String(item.client_key || item.id || resourceId + ':' + page),
          kind: 'resource',
          resourceId,
          resourceName: item.resource.name || 'Class resource',
          resourceKind: frontendKind(item.resource.kind),
          page,
          atSeconds: 0,
          strokes: annotationByKey.get('resource:' + resourceId + ':' + page) || [],
        }
      }

      if (item?.kind === 'whiteboard' && item.whiteboard?.id) {
        const boardId = String(item.whiteboard.id)
        return {
          id: String(item.client_key || item.id || boardId),
          kind: 'whiteboard',
          boardId,
          boardName: item.whiteboard.name || 'Whiteboard',
          atSeconds: 0,
          strokes: annotationByKey.get('whiteboard:' + boardId) || [],
        }
      }

      return null
    })
    .filter(Boolean)

  const resourceArtifacts = trace
    .filter((entry) => entry.kind === 'resource')
    .map((entry) => {
      const resource = {
        id: entry.resourceId,
        name: entry.resourceName,
        kind: entry.resourceKind,
      }
      return {
        id: 'artifact-' + entry.id,
        momentId: entry.id,
        resourceId: entry.resourceId,
        resourceName: entry.resourceName,
        resourceKind: entry.resourceKind,
        page: entry.page || 1,
        contextSnapshot: buildTeachingContextSnapshot(resource, entry.page || 1),
        strokes: entry.strokes || [],
      }
    })

  const whiteboards = (Array.isArray(snapshot.whiteboards) ? snapshot.whiteboards : []).map(
    (board) => ({
      id: String(board.id),
      clientKey: board.client_key || '',
      name: board.name || 'Whiteboard',
      position: Number(board.position || 1),
      strokes: annotationByKey.get('whiteboard:' + board.id) || [],
    }),
  )

  const usedResourceIds = [...new Set(
    trace.filter((entry) => entry.kind === 'resource').map((entry) => entry.resourceId),
  )]
  const resourcePositions = trace.reduce((positions, entry) => {
    if (entry.kind === 'resource') positions[entry.resourceId] = entry.page || 1
    return positions
  }, {})
  const last = trace[trace.length - 1] || null
  const annotationCount = annotations.reduce(
    (count, item) => count + (Array.isArray(item.strokes) ? item.strokes.length : 0),
    0,
  )

  return {
    id: String(payload.id),
    sessionId: payload.session_id ? String(payload.session_id) : '',
    classId: payload.classroom_id ? String(payload.classroom_id) : String(snapshot.classroom_id || ''),
    serverBacked: true,
    memoryVersion: 4,
    preservation: 'server-class-memory',
    topic: payload.title || 'Class memory',
    teachingMode: snapshot.teaching_mode || 'classroom',
    startedAt: snapshot.started_at || '',
    endedAt: snapshot.ended_at || payload.created_at || '',
    durationSeconds: durationSeconds(snapshot.started_at, snapshot.ended_at),
    participantCount: 0,
    liveFollowerCount: 0,
    resourcesUsed: usedResourceIds.length,
    usedResourceIds,
    lastResourceId:
      last?.kind === 'resource'
        ? last.resourceId
        : last?.kind === 'whiteboard'
          ? last.boardId
          : null,
    lastResourceName:
      last?.kind === 'resource'
        ? last.resourceName
        : last?.kind === 'whiteboard'
          ? last.boardName
          : 'Class session',
    lastPosition: last?.kind === 'resource' ? last.page || 1 : null,
    resourcePositions,
    annotationCount,
    teachingTrace: trace,
    resourceArtifacts,
    whiteboards,
    createdAt: payload.created_at || '',
  }
}

export async function startServerTeachingSession(classId, mode) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/teaching-sessions/',
      {
        method: 'POST',
        csrf: true,
        body: { mode },
      },
    )

    if (response.ok) {
      return { ok: true, session: normalizeServerTeachingSession(payload), resumed: false }
    }

    if (response.status === 400) {
      const active = await fetchActiveTeachingSession(classId)
      if (active.ok) return { ...active, resumed: true }
    }

    return {
      ok: false,
      error: apiError(payload, 'Could not start this teaching session.'),
    }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function fetchActiveTeachingSession(classId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/teaching-sessions/active/',
    )
    if (!response.ok) {
      return {
        ok: false,
        notFound: response.status === 404,
        error: apiError(payload, 'No active teaching session is available.'),
      }
    }
    return { ok: true, session: normalizeServerTeachingSession(payload) }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}
export async function hydrateActiveLiveRoom(classId) {
  const result = await fetchActiveTeachingSession(classId)
  if (result.ok && result.session) {
    const state = liveRoomStateFromServerSession(result.session)
    publishLiveRoomState(classId, state)
    return { ...result, state }
  }

  if (result.notFound) {
    const current = getLiveRoomState(classId)
    if (current?.serverBacked && current.status === 'live') {
      const ended = publishLiveRoomState(classId, {
        liveSessionId: current.liveSessionId || '',
        status: 'ended',
        serverBacked: true,
      })
      return { ...result, state: ended }
    }
  }

  return result
}


export async function patchTeachingStage(sessionId, currentStage) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/state/',
      {
        method: 'PATCH',
        csrf: true,
        body: { current_stage: currentStage },
      },
    )
    if (!response.ok) {
      return {
        ok: false,
        ended: response.status === 409,
        error: apiError(payload, 'Could not save the current teaching stage.'),
      }
    }
    return { ok: true, session: normalizeServerTeachingSession(payload) }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function fetchSessionWhiteboards(sessionId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/whiteboards/',
    )
    if (!response.ok || !Array.isArray(payload)) {
      return { ok: false, error: apiError(payload, 'Could not load whiteboards.') }
    }
    return {
      ok: true,
      whiteboards: payload.map((board) => ({
        id: String(board.id),
        clientKey: board.client_key || '',
        name: board.name || 'Whiteboard',
        position: Number(board.position || 1),
      })),
    }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function createServerWhiteboard(sessionId, { name, clientKey }) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/whiteboards/',
      {
        method: 'POST',
        csrf: true,
        body: { name, client_key: clientKey },
      },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not create whiteboard.') }
    }
    return {
      ok: true,
      created: response.status === 201,
      whiteboard: {
        id: String(payload.id),
        clientKey: payload.client_key || clientKey || '',
        name: payload.name || name || 'Whiteboard',
        position: Number(payload.position || 1),
      },
    }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function appendServerTeachingMoment(sessionId, moment) {
  const body = {
    client_key: moment.clientKey || moment.id || '',
    kind: moment.kind,
  }
  if (moment.kind === 'resource') {
    body.resource_id = moment.resourceId
    body.resource_position = Number(moment.page || 1)
  } else {
    body.whiteboard_id = moment.boardId
  }

  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/moments/',
      {
        method: 'POST',
        csrf: true,
        body,
      },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not save teaching history.') }
    }
    return { ok: true, moment: payload, created: response.status === 201 }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function saveServerAnnotations(sessionId, target) {
  const body = {
    target_kind: target.kind,
    strokes: target.strokes || [],
  }
  if (target.kind === 'resource') {
    body.resource_id = target.resourceId
    body.resource_position = Number(target.page || 1)
  } else {
    body.whiteboard_id = target.boardId
  }

  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/annotations/',
      {
        method: 'PUT',
        csrf: true,
        body,
      },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not save annotations.') }
    }
    return { ok: true, annotation: payload }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export function liveRoomStateFromServerSession(session) {
  if (!session?.id) return null
  const stage = session.currentStage || {}
  return {
    liveSessionId: session.id,
    teachingMode: session.teachingMode || 'classroom',
    status: session.status === 'ended' ? 'ended' : 'live',
    mode: stage.mode || 'resource',
    resource: stage.resource || null,
    page: Number(stage.page || stage.position || 1),
    board: stage.board || null,
    annotations: Array.isArray(stage.annotations) ? stage.annotations : [],
    viewport: stage.viewport || null,
    revision: session.revision || 0,
    serverBacked: true,
  }
}

export async function fetchServerTeachingMoments(sessionId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/moments/',
    )
    if (!response.ok || !Array.isArray(payload)) {
      return { ok: false, error: apiError(payload, 'Could not load teaching history.') }
    }
    return { ok: true, moments: payload }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function fetchServerAnnotations(sessionId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/annotations/',
    )
    if (!response.ok || !Array.isArray(payload)) {
      return { ok: false, error: apiError(payload, 'Could not load annotations.') }
    }
    return { ok: true, annotations: payload }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function endServerTeachingSession(sessionId, { title = '' } = {}) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/end/',
      {
        method: 'POST',
        csrf: true,
        body: { title },
      },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not finish this class memory.') }
    }
    const memory = normalizeServerMemory(payload)
    if (memory?.classId) upsertServerClassMemory(memory.classId, memory)
    return { ok: Boolean(memory), memory }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function hydrateClassMemories(classId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/memories/',
    )
    if (!response.ok || !Array.isArray(payload)) {
      if ([403, 404].includes(response.status)) replaceServerClassMemories(classId, [])
      return { ok: false, error: apiError(payload, 'Could not load Class Memory.') }
    }
    const memories = payload.map(normalizeServerMemory).filter(Boolean)
    replaceServerClassMemories(classId, memories)
    return { ok: true, memories }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function fetchServerMemory(memoryId) {
  try {
    const { response, payload } = await requestKakshya('/api/memories/' + memoryId + '/')
    if (!response.ok) {
      return {
        ok: false,
        notFound: response.status === 404,
        forbidden: response.status === 403,
        error: apiError(payload, 'Could not load this Class Memory.'),
      }
    }
    const memory = normalizeServerMemory(payload)
    if (memory?.classId) upsertServerClassMemory(memory.classId, memory)
    return { ok: Boolean(memory), memory }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function fetchMediaProviderStatus() {
  try {
    const { response, payload } = await requestKakshya('/api/teaching/media-status/')
    if (!response.ok) {
      return { ok: false, configured: false, error: apiError(payload, 'Could not check classroom media.') }
    }
    return {
      ok: true,
      configured: Boolean(payload?.configured),
      provider: payload?.provider || '',
    }
  } catch {
    return { ok: false, configured: false, error: 'Could not reach the classroom media service.' }
  }
}

export async function fetchMediaAccess(sessionId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/media-access/',
    )
    if (!response.ok) {
      return {
        ok: false,
        mediaNotConfigured: response.status === 503 || payload?.code === 'media_not_configured',
        error: apiError(payload, 'Could not join classroom audio.'),
      }
    }
    return {
      ok: true,
      access: {
        provider: payload.provider || '',
        url: payload.url || '',
        room: payload.room || '',
        token: payload.token || '',
        identity: payload.identity || '',
        role: payload.role || 'student',
        canPublishMicrophone: Boolean(payload.can_publish_microphone),
        canShareScreen: Boolean(payload.can_share_screen),
        cameraEnabled: false,
      },
      participant: normalizeLiveParticipant(payload.participant),
    }
  } catch {
    return { ok: false, error: 'Could not reach the classroom media service.' }
  }
}

export function normalizeLiveParticipant(payload) {
  if (!payload?.user_id) return null
  return {
    id: String(payload.user_id),
    userId: String(payload.user_id),
    name: payload.name || payload.username || 'Participant',
    username: payload.username || '',
    role: payload.role || 'student',
    speakingAllowed: Boolean(payload.speaking_allowed),
    handRaised: Boolean(payload.hand_raised),
    joinedAt: payload.joined_at || '',
    lastSeenAt: payload.last_seen_at || '',
    leftAt: payload.left_at || '',
  }
}

export function normalizeLiveComment(payload) {
  if (!payload?.id) return null
  return {
    id: String(payload.id),
    kind: payload.kind || 'comment',
    body: payload.body || '',
    authorId: payload.author_id ? String(payload.author_id) : '',
    authorName: payload.author_name || payload.author_username || 'Participant',
    authorUsername: payload.author_username || '',
    resolved: Boolean(payload.resolved_at),
    resolvedAt: payload.resolved_at || '',
    createdAt: payload.created_at || '',
  }
}

export async function fetchLiveParticipants(sessionId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/participants/',
    )
    if (!response.ok || !Array.isArray(payload)) {
      return { ok: false, error: apiError(payload, 'Could not load live participants.') }
    }
    return {
      ok: true,
      participants: payload.map(normalizeLiveParticipant).filter(Boolean),
    }
  } catch {
    return { ok: false, error: 'Could not reach the live classroom service.' }
  }
}

export async function updateLiveParticipantSelf(sessionId, patch) {
  const body = {}
  if (typeof patch.handRaised === 'boolean') body.hand_raised = patch.handRaised
  if (typeof patch.present === 'boolean') body.present = patch.present

  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/participants/me/',
      { method: 'PATCH', csrf: true, body },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not update live classroom presence.') }
    }
    return { ok: true, participant: normalizeLiveParticipant(payload) }
  } catch {
    return { ok: false, error: 'Could not reach the live classroom service.' }
  }
}

export async function setLiveParticipantSpeaking(sessionId, userId, allowed) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/participants/' + userId + '/speaking/',
      { method: 'PATCH', csrf: true, body: { allowed: Boolean(allowed) } },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not change microphone permission.') }
    }
    return {
      ok: true,
      participant: normalizeLiveParticipant(payload.participant),
      providerSynced: Boolean(payload.provider_synced),
    }
  } catch {
    return { ok: false, error: 'Could not reach the live classroom service.' }
  }
}

export async function fetchLiveComments(sessionId) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/comments/',
    )
    if (!response.ok || !Array.isArray(payload)) {
      return { ok: false, error: apiError(payload, 'Could not load class comments.') }
    }
    return {
      ok: true,
      comments: payload.map(normalizeLiveComment).filter(Boolean),
    }
  } catch {
    return { ok: false, error: 'Could not reach the live classroom service.' }
  }
}

export async function postLiveComment(sessionId, { kind = 'comment', body }) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/comments/',
      { method: 'POST', csrf: true, body: { kind, body } },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not send this message.') }
    }
    return { ok: true, comment: normalizeLiveComment(payload) }
  } catch {
    return { ok: false, error: 'Could not reach the live classroom service.' }
  }
}

export async function resolveLiveComment(sessionId, commentId, resolved = true) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/comments/' + commentId + '/',
      { method: 'PATCH', csrf: true, body: { resolved: Boolean(resolved) } },
    )
    if (!response.ok) {
      return { ok: false, error: apiError(payload, 'Could not update this question.') }
    }
    return { ok: true, comment: normalizeLiveComment(payload) }
  } catch {
    return { ok: false, error: 'Could not reach the live classroom service.' }
  }
}

