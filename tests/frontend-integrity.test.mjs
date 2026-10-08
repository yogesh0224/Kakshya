import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'

class MemoryStorage {
  constructor() {
    this.values = new Map()
  }

  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null
  }

  setItem(key, value) {
    this.values.set(key, String(value))
  }

  removeItem(key) {
    this.values.delete(key)
  }

  clear() {
    this.values.clear()
  }
}

const localStorage = new MemoryStorage()

globalThis.Event = globalThis.Event || class Event {
  constructor(type) {
    this.type = type
  }
}

globalThis.CustomEvent = globalThis.CustomEvent || class CustomEvent extends Event {
  constructor(type, options = {}) {
    super(type)
    this.detail = options.detail
  }
}

globalThis.window = {
  localStorage,
  dispatchEvent() {},
  addEventListener() {},
  removeEventListener() {},
}

globalThis.document = {
  documentElement: {
    lang: 'en',
    dataset: {},
  },
}

const settings = await import('../src/lib/localSettings.js')
const auth = await import('../src/lib/localAuth.js')
const classResources = await import('../src/lib/localClassResources.js')
const liveRoom = await import('../src/lib/localLiveRoom.js')
const sessions = await import('../src/lib/localSessions.js')
const classMemory = await import('../src/lib/classMemoryContext.js')
const memoryPresentation = await import('../src/lib/classMemoryPresentation.js')
const teachingModes = await import('../src/lib/teachingSessionMode.js')
const teachingAccess = await import('../src/lib/localTeachingAccess.js')
const annotationStyles = await import('../src/lib/annotationStyles.js')

beforeEach(() => {
  localStorage.clear()
})

function setSession(userId, name = 'Test User') {
  localStorage.setItem(
    'kakshya:auth-session:v2',
    JSON.stringify({
      id: 'session-' + userId,
      userId,
      name,
      email: userId + '@example.com',
      createdAt: new Date().toISOString(),
    }),
  )
}

test('account settings are isolated per signed-in user', () => {
  setSession('alice', 'Alice')
  settings.saveProfile('account', { phone: '111', institution: 'College A' })
  settings.savePreferences('account', {
    live: { cameraOn: true },
  })

  setSession('bob', 'Bob')
  assert.equal(settings.getUserProfile('account').phone, '')
  assert.equal(settings.getPreferences('account').live.cameraOn, false)
  settings.saveProfile('account', { phone: '222' })

  setSession('alice', 'Alice')
  assert.equal(settings.getUserProfile('account').phone, '111')
  assert.equal(settings.getUserProfile('account').institution, 'College A')
  assert.equal(settings.getPreferences('account').live.cameraOn, true)
})

test('new account email is not marked verified without verification', () => {
  const result = auth.registerAccount({
    name: 'New User',
    email: 'new-user@example.com',
    password: 'password123',
  })

  assert.equal(result.ok, true)
  assert.equal(result.account.emailVerified, false)
  assert.equal(auth.getAccount(result.account.id).emailVerified, false)
})

test('Library sharing creates a class-scoped resource association', () => {
  const resource = {
    id: 'resource-1',
    name: 'Lesson.pdf',
    type: 'pdf',
    size: '1 MB',
  }

  const result = classResources.shareResourceWithClass('class-a', resource)
  assert.equal(result.ok, true)
  assert.equal(classResources.getClassResources('class-a').length, 1)
  assert.equal(classResources.getClassResources('class-a')[0].id, 'resource-1')
  assert.equal(classResources.getClassResources('class-b').length, 0)
})

test('teaching session mode is normalized and preserved on the active session', () => {
  assert.equal(teachingModes.normalizeTeachingMode('classroom'), 'classroom')
  assert.equal(teachingModes.normalizeTeachingMode('hybrid'), 'hybrid')
  assert.equal(teachingModes.normalizeTeachingMode('unsupported'), 'online')

  const started = teachingAccess.recordTeachingSessionStarted(
    'teacher-suresh',
    'dbms-tuition',
    'classroom',
  )

  assert.equal(started.ok, true)
  assert.equal(started.access.activeSession.teachingMode, 'classroom')
  assert.equal(
    teachingAccess.canEnterTeachingSession('teacher-suresh', 'dbms-tuition'),
    true,
  )
})

test('live room publishes the teaching mode for student follow behavior', () => {
  liveRoom.publishLiveRoomState('class-a', {
    liveSessionId: 'session-classroom',
    teachingMode: 'classroom',
    status: 'live',
    mode: 'resource',
  })

  const room = liveRoom.getLiveRoomState('class-a')
  assert.equal(room.teachingMode, 'classroom')
  assert.equal(room.status, 'live')
})

test('annotation style preserves teacher color and thickness with safe legacy fallbacks', () => {
  const custom = annotationStyles.annotationStrokeStyle({
    tool: 'pen',
    color: '#D92D20',
    width: 8,
    opacity: 0.8,
  })
  assert.equal(custom.color, '#D92D20')
  assert.equal(custom.width, 8)
  assert.equal(custom.opacity, 0.8)

  const legacyPen = annotationStyles.annotationStrokeStyle({ tool: 'pen' })
  assert.equal(legacyPen.color, '#155EEF')
  assert.equal(legacyPen.width, 4)

  const legacyHighlight = annotationStyles.annotationStrokeStyle({ tool: 'highlight' })
  assert.equal(legacyHighlight.color, '#F79009')
  assert.equal(legacyHighlight.width, 18)
  assert.equal(legacyHighlight.opacity, 0.32)
})

test('new live session resets state and rejects stale session mutations', () => {
  liveRoom.publishLiveRoomState('class-a', {
    liveSessionId: 'session-a',
    status: 'live',
  })
  liveRoom.updateLiveParticipantSignal(
    'class-a',
    'student-1',
    { name: 'Student One' },
    'session-a',
  )
  liveRoom.addLiveQuestion(
    'class-a',
    { id: 'q1', text: 'Question?', userId: 'student-1' },
    'session-a',
  )

  liveRoom.publishLiveRoomState('class-a', {
    liveSessionId: 'session-b',
    status: 'live',
  })

  let room = liveRoom.getLiveRoomState('class-a')
  assert.equal(room.liveSessionId, 'session-b')
  assert.equal(Object.keys(room.participantSignals || {}).length, 0)
  assert.equal((room.questions || []).length, 0)

  liveRoom.addLiveQuestion(
    'class-a',
    { id: 'stale', text: 'Old question' },
    'session-a',
  )
  room = liveRoom.getLiveRoomState('class-a')
  assert.equal((room.questions || []).length, 0)
})

test('class-visible slide fixtures remain eligible for Class Memory', () => {
  const resources = classResources.getClassResources('dbms-tuition', [
    {
      id: 'normalization-slides',
      name: 'Normalization Slides.pptx',
      type: 'slides',
    },
  ])

  assert.equal(resources[0].visibility, 'class-visible')
  assert.equal(resources[0].access, 'class-visible')
  assert.equal(classMemory.isResourceEligibleForClassMemory(resources[0]), true)
})

test('changing class resource visibility also updates access semantics', () => {
  classResources.shareResourceWithClass(
    'class-a',
    { id: 'resource-visibility', name: 'Lesson.pdf', type: 'pdf' },
    'present-only',
  )

  let resource = classResources.getClassResources('class-a')[0]
  assert.equal(resource.visibility, 'present-only')
  assert.equal(resource.access, 'present-only')

  classResources.setClassResourceVisibility('class-a', resource.id, 'class-visible')
  resource = classResources.getClassResources('class-a')[0]

  assert.equal(resource.visibility, 'class-visible')
  assert.equal(resource.access, 'class-visible')
})

test('present-only and private resources are excluded from Class Memory', () => {
  assert.equal(
    classMemory.isResourceEligibleForClassMemory({ access: 'present-only' }),
    false,
  )
  assert.equal(
    classMemory.isResourceEligibleForClassMemory({ visibility: 'teacher-private' }),
    false,
  )
  assert.equal(
    classMemory.isResourceEligibleForClassMemory({ access: 'class-visible' }),
    true,
  )
})

test('legacy synthetic Class Memory snapshots fall back to neutral resource context', () => {
  const snapshot = classMemory.resolveTeachingContextSnapshot({
    resourceId: 'slides-1',
    resourceName: 'Lesson Slides.pptx',
    resourceKind: 'slides',
    page: 7,
    contextSnapshot: {
      format: 'teaching-slide',
      title: 'Second Normal Form (2NF)',
      body: 'Synthetic lesson copy',
      page: 7,
    },
  })

  assert.equal(snapshot.format, 'resource-placeholder')
  assert.equal(snapshot.title, 'Lesson Slides.pptx')
  assert.equal(snapshot.page, 7)
})

test('known live teaching fixtures render teaching content while arbitrary slides stay neutral', () => {
  const known = classMemory.buildTeachingContextSnapshot(
    {
      id: 'normalization-slides',
      name: 'Normalization Slides.pptx',
      type: 'slides',
    },
    13,
  )
  const unknown = classMemory.buildTeachingContextSnapshot(
    {
      id: 'uploaded-slides',
      name: 'Uploaded Lesson.pptx',
      type: 'slides',
    },
    1,
  )

  assert.equal(known.format, 'teaching-slide')
  assert.equal(known.title, 'Second Normal Form (2NF)')
  assert.equal(known.page, 13)
  assert.equal(unknown.format, 'resource-placeholder')
  assert.equal(unknown.title, 'Uploaded Lesson.pptx')
})

test('known demo classroom materials keep their captured teaching snapshot', () => {
  const snapshot = classMemory.resolveTeachingContextSnapshot({
    resourceId: 'normalization-slides',
    resourceName: 'Normalization Slides.pptx',
    resourceKind: 'slides',
    page: 22,
    contextSnapshot: {
      resourceId: 'normalization-slides',
      resourceName: 'Normalization Slides.pptx',
      resourceKind: 'slides',
      format: 'teaching-slide',
      title: 'Second Normal Form (2NF)',
      page: 22,
    },
  })

  assert.equal(snapshot.format, 'teaching-slide')
  assert.equal(snapshot.title, 'Second Normal Form (2NF)')
  assert.equal(snapshot.page, 22)
})

test('Class Memory display title prefers the saved lesson topic', () => {
  const title = sessions.getMemoryDisplayTitle({
    topic: 'Normalization',
    resourceArtifacts: [
      {
        resourceId: 'slides-1',
        resourceName: 'Lesson Slides.pptx',
        resourceKind: 'slides',
        page: 7,
        contextSnapshot: {
          format: 'teaching-slide',
          title: 'Second Normal Form (2NF)',
        },
      },
    ],
  })

  assert.equal(title, 'Normalization')
})

test('teaching moment marks resolve from the authoritative annotation map', () => {
  const resourceEntry = {
    kind: 'resource',
    resourceId: 'normalization-slides',
    page: 23,
    strokes: [{ id: 'stale-resource-mark' }],
  }
  const boardEntry = {
    kind: 'whiteboard',
    boardId: 'board-2',
    strokes: [{ id: 'stale-board-mark' }],
  }
  const annotations = {
    'normalization-slides:23': [
      { id: 'resource-mark-1' },
      { id: 'resource-mark-2' },
    ],
    'whiteboard:board-2': [
      { id: 'board-mark-1' },
    ],
  }

  assert.deepEqual(
    classMemory.resolveTeachingMomentStrokes(resourceEntry, annotations).map((stroke) => stroke.id),
    ['resource-mark-1', 'resource-mark-2'],
  )
  assert.deepEqual(
    classMemory.resolveTeachingMomentStrokes(boardEntry, annotations).map((stroke) => stroke.id),
    ['board-mark-1'],
  )
})

test('teaching moment marks fall back to the trace snapshot when no annotation map entry exists', () => {
  const entry = {
    kind: 'resource',
    resourceId: 'resource-a',
    page: 2,
    strokes: [{ id: 'trace-mark' }],
  }

  assert.deepEqual(
    classMemory.resolveTeachingMomentStrokes(entry, {}).map((stroke) => stroke.id),
    ['trace-mark'],
  )
})

test('Class Memory presentation describes lesson flow and revisits', () => {
  const trace = [
    { id: 'a', kind: 'resource', resourceId: 'slides', resourceKind: 'slides', page: 23 },
    { id: 'b', kind: 'whiteboard', boardId: 'board-1', boardName: 'Whiteboard 1' },
    { id: 'c', kind: 'whiteboard', boardId: 'board-2', boardName: 'Whiteboard 2' },
    { id: 'd', kind: 'resource', resourceId: 'slides', resourceKind: 'slides', page: 23 },
    { id: 'e', kind: 'resource', resourceId: 'slides', resourceKind: 'slides', page: 24 },
  ]

  assert.equal(memoryPresentation.memoryFlowLabel(trace[3], 3, trace), 'Slide 23 again')
  const repeatedBoard = [
    { id: 'w1', kind: 'whiteboard', boardId: 'board-1', boardName: 'Whiteboard 1' },
    { id: 'w2', kind: 'resource', resourceId: 'slides', resourceKind: 'slides', page: 23 },
    { id: 'w3', kind: 'whiteboard', boardId: 'board-1', boardName: 'Whiteboard 1' },
  ]
  assert.equal(
    memoryPresentation.memoryFlowLabel(repeatedBoard[2], 2, repeatedBoard),
    'Whiteboard 1 again',
  )
  assert.equal(
    memoryPresentation.memoryTransitionLabel(trace[1], trace[0], 1, trace),
    'Teacher moved from Slide 23 to the board',
  )
  assert.equal(
    memoryPresentation.memoryTransitionLabel(trace[3], trace[2], 3, trace),
    'Teacher returned to Slide 23',
  )

  const preview = memoryPresentation.memoryFlowPreview(trace, 3)
  assert.deepEqual(preview.items.map((item) => item.label), ['Slide 23', 'Whiteboard 1', 'Whiteboard 2'])
  assert.equal(preview.remaining, 2)
})

test('Class Memory keeps repeated teaching moments in classroom order', () => {
  const trace = sessions.getMemoryTraceItems({
    teachingTrace: [
      { id: 'a', kind: 'resource', resourceId: 'r1', page: 2 },
      { id: 'b', kind: 'whiteboard', boardId: 'board-1' },
      { id: 'c', kind: 'resource', resourceId: 'r1', page: 2 },
      { id: 'd', kind: 'screen' },
    ],
  })

  assert.deepEqual(trace.map((entry) => entry.id), ['a', 'b', 'c'])
})


test('server identity cache keeps Django user id without storing a password', () => {
  const session = auth.cacheServerAuthSession({
    id: '6b21dbba-94de-4d23-bce8-68df6bc3d8b7',
    name: 'Suresh Adhikari',
    email: 'suresh@example.com',
    username: 'suresh',
    teaching_enabled: true,
  })

  assert.equal(session.userId, 'teacher-suresh')
  assert.equal(session.serverUserId, '6b21dbba-94de-4d23-bce8-68df6bc3d8b7')
  assert.equal(session.authSource, 'django')
  assert.equal(session.teachingEnabled, true)
  assert.equal('password' in session, false)

  auth.clearAuthSessionCache()
  assert.equal(auth.getAuthSession(), null)
})
