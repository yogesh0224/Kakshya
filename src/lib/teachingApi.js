import { requestKakshya } from './authenticateApi'
import { getAuthSession, getAuthRevision } from './localAuth'
import { normalizeTeacherMemoryPage } from './teacherMemoryPage'
import { normalizeStudentMemoryIndex } from './studentMemoryIndex'
import { buildTeachingContextSnapshot } from './classMemoryContext'
import { coalesceClassroomRead } from './classroomRequestCoalescer'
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

export function teachingMomentSeconds(startedAt, createdAt) {
  const start = new Date(startedAt || 0).getTime()
  const moment = new Date(createdAt || 0).getTime()
  if (!startedAt || !createdAt || !Number.isFinite(start) || !Number.isFinite(moment)) return null
  return Math.max(0, Math.round((moment - start) / 1000))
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
    followEnabled: payload.status === 'active' && payload.follow_enabled === true,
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
  const boardBackgrounds = new Map(
    (Array.isArray(snapshot.whiteboards) ? snapshot.whiteboards : [])
      .map((board) => [String(board.id), board.background_style || 'grid']),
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
          atSeconds: teachingMomentSeconds(snapshot.started_at, item.created_at),
          captureStatus: Array.isArray(item.strokes_snapshot) ? 'moment' : 'legacy-final',
          viewportSnapshots: Array.isArray(item.viewport_snapshots) ? item.viewport_snapshots : [],
          strokes: Array.isArray(item.strokes_snapshot)
            ? item.strokes_snapshot
            : annotationByKey.get('resource:' + resourceId + ':' + page) || [],
        }
      }

      if (item?.kind === 'whiteboard' && item.whiteboard?.id) {
        const boardId = String(item.whiteboard.id)
        return {
          id: String(item.client_key || item.id || boardId),
          kind: 'whiteboard',
          boardId,
          boardName: item.whiteboard.name || 'Whiteboard',
          atSeconds: teachingMomentSeconds(snapshot.started_at, item.created_at),
          captureStatus: Array.isArray(item.strokes_snapshot) ? 'moment' : 'legacy-final',
          backgroundStyle: item.background_style_snapshot ||
            boardBackgrounds.get(boardId) || 'grid',
          strokes: Array.isArray(item.strokes_snapshot)
            ? item.strokes_snapshot
            : annotationByKey.get('whiteboard:' + boardId) || [],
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
      backgroundStyle: board.background_style || 'grid',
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
    ...(typeof payload.expires_at === 'string' ? { expiresAt: payload.expires_at } : {}),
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
      return {
        ok: true,
        session: normalizeServerTeachingSession(payload),
        resumed: response.status === 200,
      }
    }

    return {
      ok: false,
      error: apiError(payload, response.status >= 500 ? 'The teaching server could not open this lesson. Check the backend logs and database migrations, then retry.' : 'Could not start this teaching session (HTTP ' + response.status + ').'),
    }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export function fetchActiveTeachingSession(classId) {
  return coalesceClassroomRead('active-session-request', classId, async () => {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/teaching-sessions/active/',
    )
    if (!response.ok) {
      return {
        ok: false,
        notFound: response.status === 404,
        forbidden: response.status === 401 || response.status === 403,
        error: apiError(payload, 'No active teaching session is available.'),
      }
    }
    if (!payload || !payload.id) {
      return { ok: true, session: null }
    }
    return { ok: true, session: normalizeServerTeachingSession(payload) }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
  })
}
export async function hydrateActiveLiveRoom(classId) {
  const result = await fetchActiveTeachingSession(classId)
  if (result.ok && result.session) {
    const current = getLiveRoomState(classId)
    const serverState = liveRoomStateFromServerSession(result.session)
    const hasNewerServerState =
      current?.serverBacked &&
      Number(serverState.revision || 0) > Number(current.revision || 0)
    const shouldPublishServerState =
      !current ||
      current.status !== 'live' ||
      current.liveSessionId !== serverState.liveSessionId ||
      (!current.resource && serverState.resource) ||
      hasNewerServerState
    if (shouldPublishServerState) {
      publishLiveRoomState(classId, serverState)
    }
    return { ...result, state: serverState }
  }

  if (result.notFound || (result.ok && !result.session)) {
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


// Keep a stalled connection from blocking the serial lesson queue forever.
// A timeout is an unconfirmed write. Never automatically replay it.
const LESSON_WRITE_TIMEOUT_MS = 30000

export async function patchTeachingStage(sessionId, currentStage, expectedRevision) {
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    return { ok: false, error: 'The server revision is missing. Reload this lesson before saving.' }
  }
  const { viewportUpdates, ...liveStage } = currentStage
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/state/',
      {
        method: 'PATCH',
        csrf: true,
        timeoutMs: LESSON_WRITE_TIMEOUT_MS,
        body: { current_stage: liveStage, expected_revision: expectedRevision,
          ...(viewportUpdates?.length ? { viewport_updates: viewportUpdates } : {}) },
      },
    )
    if (!response.ok) {
      return {
        ok: false,
        conflict: response.status === 409 && payload?.code === 'stale_stage_revision',
        ended: response.status === 409 && payload?.code !== 'stale_stage_revision',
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
        backgroundStyle: board.background_style || 'grid',
        backgroundRevision: Number(board.background_revision || 0),
      })),
    }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function createServerWhiteboard(sessionId, { name, clientKey, backgroundStyle }) {
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/whiteboards/',
      {
        method: 'POST',
        csrf: true,
        timeoutMs: LESSON_WRITE_TIMEOUT_MS,
        body: { name, client_key: clientKey, ...(backgroundStyle ? {background_style: backgroundStyle} : {}) },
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
        backgroundStyle: payload.background_style || 'grid',
        backgroundRevision: Number(payload.background_revision || 0),
      },
    }
  } catch {
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}

export async function updateServerWhiteboardBackground(sessionId, boardId, backgroundStyle, expectedRevision) {
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    return { ok: false, error: 'The whiteboard background revision is missing.' }
  }
  try {
    const { response, payload } = await requestKakshya(
      '/api/teaching-sessions/' + sessionId + '/whiteboards/' + boardId + '/background/',
      {
        method: 'PATCH',
        csrf: true,
        timeoutMs: LESSON_WRITE_TIMEOUT_MS,
        body: { background_style: backgroundStyle, expected_revision: expectedRevision },
      },
    )
    if (!response.ok) {
      return {
        ok: false,
        conflict: response.status === 409 && payload?.code === 'stale_whiteboard_background',
        error: apiError(payload, 'Could not save whiteboard background.'),
      }
    }
    return {
      ok: true,
      board: {
        id: String(payload.id),
        backgroundStyle: payload.background_style || 'grid',
        backgroundRevision: Number(payload.background_revision || 0),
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
        timeoutMs: LESSON_WRITE_TIMEOUT_MS,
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

export async function saveServerAnnotations(sessionId, target, expectedRevision) {
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    return { ok: false, error: 'Annotation revision is missing. Reload before saving.' }
  }
  const body = {
    target_kind: target.kind,
    strokes: target.strokes || [],
    expected_revision: expectedRevision,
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
        timeoutMs: LESSON_WRITE_TIMEOUT_MS,
        body,
      },
    )
    if (!response.ok) {
      return {
        ok: false,
        conflict: response.status === 409 && payload?.code === 'stale_annotation_revision',
        ended: response.status === 409 && payload?.code !== 'stale_annotation_revision',
        error: apiError(payload, 'Could not save annotations.'),
      }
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
        timeoutMs: 60000,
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

// Only use this in authenticated teacher workspaces. This intentionally
// returns a display-only projection, NOT a full Class Memory: annotations,
// resources and saved handwriting must be fetched via the authorized detail.
// Students cannot access the teacher-only summary API.
export async function fetchTeacherMemorySummaries(classId, limit = 3) {
  const accountId = getAuthSession()?.userId
  const expectedAuthRevision = getAuthRevision()
  if (!accountId || !classId) {
    return { ok: false, error: 'Sign in to verify your past lessons.' }
  }
  try {
    const path = '/api/classes/' + encodeURIComponent(classId) +
      '/memories/?view=summary&page=1&limit=' + encodeURIComponent(limit)
    // Keep the same slow-connection behavior as the existing history request:
    // a new short timeout would break classroom throttling/recovery tests.
    const { response, payload } = await requestKakshya(path, { expectedAuthRevision })
    if (getAuthSession()?.userId !== accountId) {
      return { ok: false, error: 'Your account changed while checking past lessons.' }
    }
    if (!response.ok || !payload || !Array.isArray(payload.results) ||
        !Number.isInteger(limit) || limit < 1 || limit > 50) {
      return { ok: false, error: apiError(payload, 'Could not verify past lessons.') }
    }
    const valid = payload.results.every((item) =>
      item?.id && String(item.classroom_id) === String(classId) &&
      typeof item.title === 'string' && typeof item.created_at === 'string')
    if (!valid) {
      return { ok: false, error: 'The lesson history did not match this class.' }
    }
    // Whitelist only display fields: malformed or enlarged server responses
    // can never inject snapshots into our lightweight overview state.
    const memories = payload.results.slice(0, limit).map((item) => ({
      id: String(item.id),
      classId: String(classId),
      topic: item.title,
      ...(typeof item.expires_at === 'string' ? { expiresAt: item.expires_at } : {}),
      endedAt: item.created_at,
      serverBacked: true,
      summaryOnly: true,
    }))
    return { ok: true, memories, hasMore: Boolean(payload.has_more) }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') {
      return { ok: false, error: getAuthSession()?.userId !== accountId
        ? 'Your account changed while checking past lessons.'
        : 'Account verification changed. Reopen saved lessons.' }
    }
    return { ok: false, error: 'Could not reach the Class Memory service.' }
  }
}

// The teacher Notebook uses a bounded history list. Do not replace its
// account-scoped server memory cache with summary-only records, and reject
// in-flight replies after sign-out or account changes.
export async function fetchTeacherMemorySummaryPage(classId, page = 1, limit = 20) {
  const accountId = getAuthSession()?.userId
  const expectedAuthRevision = getAuthRevision()
  if (!accountId || !classId || !Number.isInteger(page) || page < 1 ||
      !Number.isInteger(limit) || limit < 1 || limit > 50) {
    return { ok: false, error: 'Sign in to verify your past lessons.' }
  }
  try {
    const path = '/api/classes/' + encodeURIComponent(classId) +
      '/memories/?view=summary&page=' + page + '&limit=' + limit
    const { response, payload } = await requestKakshya(path, { expectedAuthRevision })
    if (getAuthSession()?.userId !== accountId) {
      return { ok: false, error: 'Your account changed while checking past lessons.' }
    }
    if (!response.ok) {
      return { ok: false, status: response.status, error: apiError(payload, 'Could not load past lessons.') }
    }
    const pageData = normalizeTeacherMemoryPage(payload, classId, page, limit)
    if (!pageData) {
      return { ok: false, error: 'The lesson history response did not match this class.' }
    }
    return { ok: true, ...pageData }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reopen saved lessons.' }
    return { ok: false, error: 'Could not reach the Class Memory service.' }
  }
}

export async function fetchStudentMemoryIndex(classId, { scope = 'all', resumeId = '' } = {}) {
  const accountId = getAuthSession()?.userId
  const expectedAuthRevision = getAuthRevision()
  if (!accountId || !classId || !['all', 'latest'].includes(scope)) {
    return { ok: false, error: 'Sign in to verify saved lessons.' }
  }
  const params = new URLSearchParams({ view: 'student-index', scope })
  if (scope === 'latest' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resumeId)) params.set('resume', resumeId)
  try {
    const { response, payload } = await requestKakshya('/api/classes/' + encodeURIComponent(classId) + '/memories/?' + params, { expectedAuthRevision })
    if (getAuthSession()?.userId !== accountId) return { ok: false, error: 'Your account changed while checking past lessons.' }
    if (!response.ok) return { ok: false, error: apiError(payload, 'Could not verify saved lessons.') }
    const memories = normalizeStudentMemoryIndex(payload, String(classId), scope)
    return memories ? { ok: true, memories } : { ok: false, error: 'The saved lesson index did not match this class.' }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reopen saved lessons.' }
    return { ok: false, error: 'Could not reach the Class Memory service.' }
  }
}

export function hydrateClassMemories(classId) {
  const expectedAuthRevision = getAuthRevision()
  return coalesceClassroomRead('class-memories-request', classId, async () => {
  try {
    const { response, payload } = await requestKakshya(
      '/api/classes/' + classId + '/memories/', { expectedAuthRevision },
    )
    if (!response.ok || !Array.isArray(payload)) {
      if ([401, 403, 404].includes(response.status)) replaceServerClassMemories(classId, [])
      return { ok: false, error: apiError(payload, 'Could not load Class Memory.') }
    }
    const memories = payload.map(normalizeServerMemory)
    if (memories.some((memory) => !memory?.id || memory.classId !== String(classId)) ||
        new Set(memories.map((memory) => memory.id)).size !== memories.length) {
      replaceServerClassMemories(classId, [])
      return { ok: false, error: 'The saved lesson history did not match this class.' }
    }
    replaceServerClassMemories(classId, memories)
    return { ok: true, memories }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reopen saved lessons.' }
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
  })
}

export async function fetchServerMemory(memoryId) {
  const accountId = getAuthSession()?.userId
  const expectedAuthRevision = getAuthRevision()
  if (!accountId || !memoryId) return { ok: false, error: 'Sign in to verify this lesson.' }
  try {
    const { response, payload } = await requestKakshya('/api/memories/' + encodeURIComponent(memoryId) + '/', { expectedAuthRevision })
    if (getAuthSession()?.userId !== accountId) return { ok: false, error: 'Your account changed while opening the lesson.' }
    if (!response.ok) {
      return {
        ok: false,
        notFound: response.status === 404,
        forbidden: response.status === 403,
        error: apiError(payload, 'Could not load this Class Memory.'),
      }
    }
    const memory = normalizeServerMemory(payload)
    if (!memory?.classId || memory.id !== String(memoryId)) return { ok: false, error: 'The lesson response did not match the requested memory.' }
    upsertServerClassMemory(memory.classId, memory)
    return { ok: true, memory }
  } catch (error) {
    if (error?.name === 'AuthRevisionChanged') return { ok: false, error: 'Account verification changed. Reopen saved lessons.' }
    return { ok: false, error: 'Could not reach the teaching service.' }
  }
}
