import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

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
const memberships = await import('../src/lib/localMemberships.js')
const serverResources = await import('../src/lib/classResourcesApi.js')
const libraryAssets = await import('../src/lib/libraryAssetsApi.js')
const teachingApi = await import('../src/lib/teachingApi.js')
const teachingAccessApi = await import('../src/lib/teachingAccessApi.js')
const adminApi = await import('../src/lib/adminApi.js')
const classroomsApi = await import('../src/lib/classroomsApi.js')
const resourcePreviewApi = await import('../src/lib/resourcePreviewApi.js')
const asyncWriteQueue = await import('../src/lib/asyncWriteQueue.js')
const presentationViewport = await import('../src/lib/presentationViewport.js')

beforeEach(() => {
  localStorage.clear()
})

test('active Django teaching entitlement satisfies teaching route guards', () => {
  auth.acceptServerIdentity({
    id: 'teacher-server',
    name: 'Server Teacher',
    email: 'teacher@example.com',
    username: 'teacher',
    teaching_enabled: true,
    is_staff: false,
    is_superuser: false,
    is_active: true,
  })

  assert.equal(teachingAccess.hasTeachingAccess('teacher-server'), true)
  assert.equal(teachingAccess.canCreateClass('teacher-server'), true)
})

test('server teaching request normalization preserves admin decision state', () => {
  const access = teachingAccessApi.normalizeServerTeachingAccess({
    status: 'requested',
    teaching_enabled: false,
    request_id: 'request-1',
    requested_at: '2026-10-09T00:00:00Z',
    application: {
      teaching_context: 'School / college',
      subjects: 'Mathematics',
    },
  })

  assert.equal(access.status, 'requested')
  assert.equal(access.teachingEnabled, false)
  assert.equal(access.requestId, 'request-1')
  assert.equal(access.application.subjects, 'Mathematics')
})

test('login clears the pre-login CSRF token before the next protected mutation', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  const responses = [
    { status: 200, body: { csrfToken: 'csrf-before-login' } },
    {
      status: 200,
      body: {
        id: 'operator-login',
        name: 'Operator Login',
        email: 'operator@example.com',
        username: 'operator',
        teaching_enabled: false,
        is_staff: true,
        is_superuser: false,
        is_active: true,
        must_change_password: false,
      },
    },
    { status: 200, body: { csrfToken: 'csrf-after-login' } },
    { status: 201, body: { account: { id: 'managed-1' } } },
  ]

  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, headers: { ...(options.headers || {}) } })
    const next = responses.shift()
    return {
      ok: next.status >= 200 && next.status < 300,
      status: next.status,
      async json() {
        return next.body
      },
    }
  }

  try {
    const login = await (await import('../src/lib/authenticateApi.js')).loginWithKakshya({
      identifier: 'operator@example.com',
      password: 'Correct-Horse-71!',
    })
    assert.equal(login.ok, true)

    const result = await (await import('../src/lib/authenticateApi.js')).requestKakshya(
      '/api/admin/accounts/',
      {
        method: 'POST',
        csrf: true,
        body: { name: 'Managed Learner' },
      },
    )
    assert.equal(result.response.status, 201)
    assert.equal(calls[1].headers['X-CSRFToken'], 'csrf-before-login')
    assert.equal(calls[3].headers['X-CSRFToken'], 'csrf-after-login')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('managed server identity retains forced-password state', () => {
  const session = auth.acceptServerIdentity({
    id: 'managed-student',
    name: 'Managed Student',
    email: null,
    username: 'managed.student',
    teaching_enabled: false,
    is_staff: false,
    is_superuser: false,
    is_active: true,
    must_change_password: true,
  })

  assert.equal(session.email, '')
  assert.equal(session.mustChangePassword, true)
  assert.equal(auth.getAuthSession().mustChangePassword, true)
})

test('resource preview normalization preserves real document length', () => {
  const pptx = resourcePreviewApi.normalizeResourcePreview({
    resource_id: '11111111-1111-4111-8111-111111111111',
    name: 'Lecture.pptx',
    kind: 'pptx',
    page_count: 17,
    width: 12192000,
    height: 6858000,
    slides: [{ index: 1, elements: [] }],
    file_url: '/api/resources/11111111-1111-4111-8111-111111111111/file/',
  })

  assert.equal(pptx.kind, 'pptx')
  assert.equal(pptx.pageCount, 17)
  assert.equal(pptx.width, 12192000)
  assert.equal(pptx.fileUrl, '/api/resources/11111111-1111-4111-8111-111111111111/file/')
})

test('server classroom normalization retains moderation state', () => {
  const suspended = classroomsApi.normalizeServerClass({
    id: 'class-suspended',
    name: 'Suspended class',
    operational_status: 'suspended',
    membership_role: 'teacher',
    is_creator: true,
  })
  const archived = classroomsApi.normalizeServerClass({
    id: 'class-archived',
    name: 'Archived class',
    operational_status: 'archived',
    membership_role: 'teacher',
    is_creator: true,
  })

  assert.equal(suspended.operationalStatus, 'suspended')
  assert.equal(suspended.archived, false)
  assert.equal(archived.operationalStatus, 'archived')
  assert.equal(archived.archived, true)
})

test('server identity retains staff authorization flags for admin routing', () => {
  const session = auth.acceptServerIdentity({
    id: 'operator-1',
    name: 'Platform Operator',
    email: 'operator@example.com',
    username: 'operator',
    teaching_enabled: false,
    is_staff: true,
    is_superuser: false,
    is_active: true,
  })

  assert.equal(session.isStaff, true)
  assert.equal(session.isSuperuser, false)
  assert.equal(session.isActive, true)
  assert.equal(auth.getAuthSession().isStaff, true)
})

test('async write queue serializes live teaching persistence', async () => {
  const queue = asyncWriteQueue.createAsyncWriteQueue()
  const order = []
  let concurrent = 0
  let maxConcurrent = 0

  const makeWrite = (id, delay) => queue.enqueue(async () => {
    concurrent += 1
    maxConcurrent = Math.max(maxConcurrent, concurrent)
    order.push('start-' + id)
    await new Promise((resolve) => setTimeout(resolve, delay))
    order.push('end-' + id)
    concurrent -= 1
    return id
  })

  const results = await Promise.all([
    makeWrite('annotation', 15),
    makeWrite('stage', 1),
    makeWrite('moment', 1),
  ])
  await queue.drain()

  assert.deepEqual(results, ['annotation', 'stage', 'moment'])
  assert.equal(maxConcurrent, 1)
  assert.deepEqual(order, [
    'start-annotation',
    'end-annotation',
    'start-stage',
    'end-stage',
    'start-moment',
    'end-moment',
  ])
})

test('resource preview normalization keeps real document page counts', () => {
  const preview = resourcePreviewApi.normalizeResourcePreview({
    resource_id: 'resource-preview-1',
    name: 'Lesson deck',
    kind: 'pptx',
    page_count: 12,
    width: 12192000,
    height: 6858000,
    slides: Array.from({ length: 12 }, (_, index) => ({
      index: index + 1,
      elements: [],
    })),
  })

  assert.equal(preview.kind, 'pptx')
  assert.equal(preview.pageCount, 12)
  assert.equal(preview.slides.length, 12)
})

test('admin storage metric formatting stays readable', () => {
  assert.equal(adminApi.formatAdminBytes(0), '0 B')
  assert.equal(adminApi.formatAdminBytes(1024), '1.0 KB')
  assert.equal(adminApi.formatAdminBytes(1048576), '1.0 MB')
  assert.equal(adminApi.formatAdminBytes(1073741824), '1.0 GB')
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

test('server classroom roles hydrate into synchronous route access', () => {
  setSession('server-user', 'Server User')
  memberships.replaceServerMembershipsForUser({
    userId: 'server-user',
    userName: 'Server User',
    classrooms: [
      {
        id: 'server-class-1',
        class_code: 'AB12CD',
        membership_role: 'student',
        is_creator: false,
        created_at: '2026-10-08T00:00:00.000Z',
      },
      {
        id: 'server-class-2',
        class_code: 'EF34GH',
        membership_role: 'teacher',
        is_creator: true,
        created_at: '2026-10-08T00:00:00.000Z',
      },
    ],
  })

  assert.equal(memberships.getClassRole('server-user', 'server-class-1'), 'student')
  assert.equal(memberships.canStudentAccessClass('server-user', 'server-class-1'), true)
  assert.equal(memberships.getClassRole('server-user', 'server-class-2'), 'owner')
  assert.equal(memberships.canManageClass('server-user', 'server-class-2'), true)
})

test('signing out clears server classroom compatibility caches', () => {
  setSession('server-user', 'Server User')
  localStorage.setItem('kakshya:server-classes:v1', JSON.stringify([{ id: 'class-a' }]))
  localStorage.setItem('kakshya:server-class-memberships:v1', JSON.stringify([{ id: 'membership-a' }]))
  localStorage.setItem('kakshya:server-class-join-requests:v1', JSON.stringify([{ id: 'request-a' }]))
  localStorage.setItem('kakshya:server-class-resources:v1', JSON.stringify({ 'class-a': [{ id: 'resource-a' }] }))
  localStorage.setItem('kakshya:server-class-memories:v1', JSON.stringify({ 'class-a': [{ id: 'memory-a' }] }))

  auth.clearAuthenticatedSession()

  assert.equal(localStorage.getItem('kakshya:server-classes:v1'), null)
  assert.equal(localStorage.getItem('kakshya:server-class-memberships:v1'), null)
  assert.equal(localStorage.getItem('kakshya:server-class-join-requests:v1'), null)
  assert.equal(localStorage.getItem('kakshya:server-class-resources:v1'), null)
  assert.equal(localStorage.getItem('kakshya:server-class-memories:v1'), null)
})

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


test('server file resource normalization keeps protected download metadata', () => {
  const resource = serverResources.normalizeServerResource({
    id: 'resource-server-1',
    classroom_id: 'class-server-1',
    name: 'Lesson.pdf',
    kind: 'pdf',
    visibility: 'class-visible',
    asset_id: 'asset-server-1',
    size_bytes: 2097152,
    download_url: '/api/resources/resource-server-1/file/',
    created_at: '2026-10-09T00:00:00Z',
  })

  assert.equal(resource.assetId, 'asset-server-1')
  assert.equal(resource.downloadUrl, '/api/resources/resource-server-1/file/')
  assert.equal(resource.access, 'downloadable')
  assert.equal(resource.size, '2.0 MB')
  assert.equal(resource.visibility, 'class-visible')
})

test('server library asset normalization preserves reuse information', () => {
  const asset = libraryAssets.normalizeLibraryAsset({
    id: 'asset-1',
    original_name: 'Deck.pptx',
    kind: 'pptx',
    size_bytes: 1048576,
    classes: ['DBMS'],
    class_ids: ['class-1'],
    created_at: '2026-10-09T00:00:00Z',
  })

  assert.equal(asset.serverAsset, true)
  assert.equal(asset.assetId, 'asset-1')
  assert.equal(asset.type, 'slides')
  assert.equal(asset.size, '1.0 MB')
  assert.deepEqual(asset.classes, ['DBMS'])
  assert.deepEqual(asset.classIds, ['class-1'])
})

test('server Class Memory normalization preserves teaching order and marks', () => {
  const memory = teachingApi.normalizeServerMemory({
    id: 'memory-server-1',
    session_id: 'session-server-1',
    classroom_id: 'class-server-1',
    title: 'Normalization',
    created_at: '2026-10-09T01:01:00Z',
    snapshot: {
      teaching_mode: 'classroom',
      started_at: '2026-10-09T01:00:00Z',
      ended_at: '2026-10-09T01:01:00Z',
      trace: [
        {
          id: 'moment-resource',
          client_key: 'moment-1',
          kind: 'resource',
          resource: {
            id: 'resource-1',
            name: 'Normalization.pptx',
            kind: 'pptx',
            position: 7,
          },
          whiteboard: null,
        },
        {
          id: 'moment-board',
          client_key: 'moment-2',
          kind: 'whiteboard',
          resource: null,
          whiteboard: {
            id: 'board-1',
            name: 'Whiteboard 1',
            position: 1,
          },
        },
      ],
      annotations: [
        {
          target_key: 'resource:resource-1:7',
          strokes: [{ id: 'resource-mark', space: 'workspace-v1', points: [] }],
        },
        {
          target_key: 'whiteboard:board-1',
          strokes: [{ id: 'board-mark', points: [] }],
        },
      ],
      whiteboards: [
        {
          id: 'board-1',
          client_key: 'board-client-1',
          name: 'Whiteboard 1',
          position: 1,
        },
      ],
    },
  })

  assert.equal(memory.memoryVersion, 4)
  assert.equal(memory.durationSeconds, 60)
  assert.deepEqual(memory.teachingTrace.map((entry) => entry.kind), ['resource', 'whiteboard'])
  assert.equal(memory.teachingTrace[0].resourceKind, 'slides')
  assert.equal(memory.teachingTrace[0].strokes[0].id, 'resource-mark')
  assert.equal(memory.teachingTrace[0].strokes[0].space, 'workspace-v1')
  assert.equal(memory.whiteboards[0].strokes[0].id, 'board-mark')
  assert.equal(memory.resourceArtifacts.length, 1)
})

test('server Class Memory cache becomes authoritative after hydration', () => {
  sessions.replaceServerClassMemories('server-class', [
    {
      id: 'memory-1',
      classId: 'server-class',
      memoryVersion: 4,
      endedAt: '2026-10-09T01:00:00Z',
      teachingTrace: [],
    },
  ])

  const memories = sessions.getClassMemories('server-class')
  assert.equal(memories.length, 1)
  assert.equal(memories[0].id, 'memory-1')
})

test('server teaching session maps to the live-room compatibility shape', () => {
  const state = teachingApi.liveRoomStateFromServerSession({
    id: 'session-1',
    teachingMode: 'hybrid',
    status: 'active',
    revision: 5,
    currentStage: {
      mode: 'resource',
      resource: { id: 'resource-1', name: 'Lesson.pdf', kind: 'pdf', total: 12 },
      page: 4,
      annotations: [{ id: 'stroke-1', space: 'workspace-v1', points: [] }],
      viewport: { zoom: 1.75, panX: 120, panY: -80 },
    },
  })

  assert.equal(state.liveSessionId, 'session-1')
  assert.equal(state.status, 'live')
  assert.equal(state.teachingMode, 'hybrid')
  assert.equal(state.page, 4)
  assert.equal(state.annotations[0].id, 'stroke-1')
  assert.equal(state.annotations[0].space, 'workspace-v1')
  assert.deepEqual(state.viewport, { zoom: 1.75, panX: 120, panY: -80 })
})

test('server class resource cache suppresses local fixtures after hydration', () => {
  const fallback = [{ id: 'fixture-resource', name: 'Fixture.pdf', type: 'pdf' }]

  classResources.replaceServerClassResources('server-class', [])
  assert.deepEqual(classResources.getClassResources('server-class', fallback), [])

  classResources.replaceServerClassResources('server-class', [
    {
      id: 'server-resource',
      name: 'Server link',
      type: 'link',
      visibility: 'class-visible',
      sourceUrl: 'https://example.com/resource',
      serverBacked: true,
    },
  ])

  const resources = classResources.getClassResources('server-class', fallback)
  assert.equal(resources.length, 1)
  assert.equal(resources[0].id, 'server-resource')
  assert.equal(resources[0].visibility, 'class-visible')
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

test('camera-free preflight does not reference a deleted camera variable during render', () => {
  const source = readFileSync(new URL('../src/pages/LivePreflightPage.jsx', import.meta.url), 'utf8')
  const summary = source.slice(source.indexOf('function StartSummary('), source.indexOf('function LivePreflightPage('))
  assert.ok(summary.includes("Screen sharing available in class"))
  assert.equal(summary.toLowerCase().includes('camera'), false)
})

test('live classroom routes have an error boundary instead of a blank page', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const entry = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8')
  const boundary = readFileSync(new URL('../src/components/LiveClassErrorBoundary.jsx', import.meta.url), 'utf8')
  assert.ok(app.includes('<LiveClassErrorBoundary><LiveTeachingPage /></LiveClassErrorBoundary>'))
  assert.ok(app.includes('<LiveClassErrorBoundary><StudentLiveStagePage /></LiveClassErrorBoundary>'))
  assert.ok(app.includes('<LiveClassErrorBoundary><LivePreflightPage /></LiveClassErrorBoundary>'))
  assert.ok(entry.includes('<LiveClassErrorBoundary><App /></LiveClassErrorBoundary>'))
  assert.ok(boundary.includes('The live classroom could not load'))
})

test('new live classes normalize null, missing and incomplete presentation viewports', () => {
  const normalize = presentationViewport.normalizePresentationViewport
  const initial = { zoom: 1, panX: 0, panY: 0 }

  assert.deepEqual(normalize(null), initial)
  assert.deepEqual(normalize(undefined), initial)
  assert.deepEqual(normalize({}), initial)
  assert.deepEqual(normalize({ zoom: null, panX: null, panY: null }), initial)
  assert.deepEqual(normalize({ zoom: 1.5 }), { zoom: 1.5, panX: 0, panY: 0 })
  assert.deepEqual(normalize({ zoom: 999, panX: -999, panY: 999 }),
    { zoom: 2.5, panX: -320, panY: 320 })
  assert.deepEqual(normalize({ zoom: 'invalid', panX: Number.NaN, panY: Infinity }), initial)
  assert.deepEqual(normalize({ zoom: 0, panX: 0, panY: 0 }), initial)
})


test('student live polling avoids transmitting and publishing unchanged revisions', async () => {
  const originalFetch = globalThis.fetch
  const requests = []
  const classId = 'perf-class-stage'
  const sessionId = 'perf-session-1'
  const serverPayload = (id, revision, page) => ({
    id, classroom_id: classId, mode: 'online', status: 'active',
    revision, current_stage: {
      mode: 'resource', page,
      annotations: [{ id: 'teacher-annotation', points: [{ x: 10, y: 20 }] }],
    },
  })
  const replies = [
    { status: 200, body: serverPayload(sessionId, 4, 2) },
    { status: 204, body: null },
    { status: 200, body: serverPayload('perf-session-2', 0, 1) },
  ]
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    const next = replies.shift()
    assert.ok(next, 'unexpected extra HTTP stage poll')
    return {
      status: next.status,
      ok: next.status >= 200 && next.status < 300,
      json: async () => next.body,
    }
  }
  try {
    const first = await teachingApi.hydrateActiveLiveRoom(classId)
    assert.equal(first.state.page, 2)
    const cached = localStorage.getItem('kakshya:live-room:v1:' + classId)
    const unchanged = await teachingApi.hydrateActiveLiveRoom(classId)
    assert.equal(unchanged.unchanged, true)
    assert.equal(localStorage.getItem('kakshya:live-room:v1:' + classId), cached)
    assert.match(requests[1], /since_session=perf-session-1/)
    assert.match(requests[1], /since_revision=4/)

    const [next, concurrent] = await Promise.all([
      teachingApi.hydrateActiveLiveRoom(classId),
      teachingApi.hydrateActiveLiveRoom(classId),
    ])
    assert.equal(requests.length, 3, 'overlapping timers must share one poll')
    assert.equal(next.state.liveSessionId, 'perf-session-2')
    assert.equal(concurrent.state.page, 1)
    assert.equal(next.state.revision, 0)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('compact server memory listings preserve full cached annotation replay', () => {
  const classId = 'perf-memory-class'
  const full = teachingApi.normalizeServerMemory({
    id: 'perf-memory-1',
    classroom_id: classId,
    title: 'Normalization',
    snapshot: {
      teaching_mode: 'online',
      trace: [{ id: 'trace-1', kind: 'whiteboard',
        whiteboard: { id: 'board-1', name: 'Sheet 1', position: 1 } }],
      whiteboards: [{ id: 'board-1', name: 'Sheet 1', position: 1 }],
      annotations: [{ target_key: 'whiteboard:board-1',
        strokes: [{ id: 'precious-ink', points: [{ x: 2, y: 3 }] }] }],
    },
  })
  const compact = teachingApi.normalizeServerMemory({
    id: 'perf-memory-1',
    classroom_id: classId,
    title: 'Normalization',
    summary_only: true,
    snapshot: {
      teaching_mode: 'online',
      trace: [{ id: 'trace-1', kind: 'whiteboard',
        whiteboard: { id: 'board-1', name: 'Sheet 1', position: 1 } }],
      whiteboards: [{ id: 'board-1', name: 'Sheet 1', position: 1 }],
    },
  })
  assert.equal(compact.summaryOnly, true)
  assert.equal(compact.teachingTrace.length, 1)
  sessions.replaceServerClassMemories(classId, [full])
  sessions.replaceServerClassMemories(classId, [compact])
  const preserved = sessions.getClassMemory(classId, 'perf-memory-1')
  assert.equal(preserved.summaryOnly, false)
  assert.equal(preserved.whiteboards[0].strokes[0].id, 'precious-ink')
  sessions.replaceServerClassMemories(classId, [compact])
  assert.equal(sessions.getClassMemories(classId).length, 1)
})


test('student notebook hydration requests compact memories while full detail remains available', async () => {
  const originalFetch = globalThis.fetch
  const urls = []
  globalThis.fetch = async (url) => {
    urls.push(String(url))
    return {
      ok: true,
      status: 200,
      json: async () => [{
        id: 'compact-memory-only',
        classroom_id: 'notebook-compact',
        title: 'Database Systems',
        summary_only: true,
        snapshot: {
          teaching_mode: 'online',
          trace: [{
            id: 'moment-1', kind: 'resource',
            resource: { id: 'resource-1', name: 'Notes.pdf', kind: 'pdf', position: 3 },
          }],
          whiteboards: [],
        },
      }],
    }
  }
  try {
    const result = await teachingApi.hydrateClassMemories(
      'notebook-compact', { summaryOnly: true },
    )
    assert.equal(result.ok, true)
    assert.equal(result.memories[0].summaryOnly, true)
    assert.equal(sessions.getClassMemories('notebook-compact')[0].teachingTrace.length, 1)
    assert.equal(urls.length, 1)
    assert.match(urls[0], /memories\/\?compact=1$/)
  } finally {
    globalThis.fetch = originalFetch
  }
})
