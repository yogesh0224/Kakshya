import test, { beforeEach } from 'node:test'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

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

  get length() {
    return this.values.size
  }

  key(index) {
    return [...this.values.keys()][index] ?? null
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
const ink = await import('../src/lib/inkStroke.js')
const teachingModes = await import('../src/lib/teachingSessionMode.js')
const teachingAccess = await import('../src/lib/localTeachingAccess.js')
const annotationStyles = await import('../src/lib/annotationStyles.js')
const whiteboardBackgrounds = await import('../src/lib/whiteboardBackground.js')
const memberships = await import('../src/lib/localMemberships.js')
const serverResources = await import('../src/lib/classResourcesApi.js')
const libraryAssets = await import('../src/lib/libraryAssetsApi.js')
const teachingApi = await import('../src/lib/teachingApi.js')
const teachingAccessApi = await import('../src/lib/teachingAccessApi.js')
const adminApi = await import('../src/lib/adminApi.js')
const classroomsApi = await import('../src/lib/classroomsApi.js')
const classroomStartup = await import('../src/lib/classroomStartup.js')
const resourcePreviewApi = await import('../src/lib/resourcePreviewApi.js')
const protectedPdfUrls = await import('../src/lib/protectedPdfUrls.js')
const asyncWriteQueue = await import('../src/lib/asyncWriteQueue.js')
const teachingSaveRetry = await import('../src/lib/teachingSaveRetry.js')
const teachingStageRevision = await import('../src/lib/teachingStageRevision.js')
const annotationRevision = await import('../src/lib/annotationRevision.js')
const teachingConflictRecovery = await import('../src/lib/teachingConflictRecovery.js')
const presentationWorkspace = await import('../src/lib/presentationViewport.js')
const classroomKeyboard = await import('../src/lib/teachingKeyboardShortcuts.js')
const teachingRecovery = await import('../src/lib/teachingRecovery.js')
const lessonReuse = await import('../src/lib/lessonReuse.js')
const lessonReuseApi = await import('../src/lib/lessonReuseApi.js')
const studentStudyNavigation = await import('../src/lib/studentStudyNavigation.js')
const studyViewerSizing = await import('../src/lib/studyViewerSizing.js')
const materialStage = await import('../src/lib/materialStageBounds.js')
const studyProgress = await import('../src/lib/studentStudyProgress.js')
const notebookDates = await import('../src/lib/classNotebookDates.js')
const studentClassOverview = await import('../src/lib/studentClassOverview.js')
const offlineResourceCache = await import('../src/lib/offlineResourceCache.js')

beforeEach(() => {
  auth.clearAuthenticatedSession()
  localStorage.clear()
})

test('localStorage identity is only a hint, never a verified teacher or admin session', () => {
  localStorage.setItem('kakshya:auth-session:v2', JSON.stringify({
    userId: 'spoofed-admin', authSource: 'django',
    isStaff: true, teachingEnabled: true, isSuperuser: true,
  }))
  assert.equal(auth.getAuthSession(), null)
  assert.equal(auth.getSessionHint()?.userId, 'spoofed-admin')
  assert.equal(auth.isAuthenticated(), false)
  assert.equal(teachingAccess.hasTeachingAccess('spoofed-admin'), false)

  const server = auth.acceptServerIdentity({
    id: 'real-student', name: 'Real Student', is_staff: false,
    is_superuser: false, teaching_enabled: false, is_active: true,
  })
  assert.equal(server.isStaff, false)
  assert.deepEqual(JSON.parse(localStorage.getItem('kakshya:auth-session:v2')), {
    userId: 'real-student', authSource: 'django',
  })

  // Mutating the browser hint after validation cannot change route authority.
  localStorage.setItem('kakshya:auth-session:v2', JSON.stringify({
    userId: 'spoofed-admin', authSource: 'django', isStaff: true,
  }))
  assert.equal(auth.getAuthSession()?.userId, 'real-student')
  assert.equal(auth.getAuthSession()?.isStaff, false)

  auth.clearAuthenticatedSession()
  assert.equal(auth.getAuthSession(), null)
  assert.equal(localStorage.getItem('kakshya:auth-session:v2'), null)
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
      password: randomUUID(),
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

test('Class Memory displays full saved PPTX handwriting without duplicate clean-view modes', () => {
  const workspace = 2.75
  const resourceId = 'deck-1'
  const stroke = { space: 'workspace-v2', workspaceAspectRatio: workspace,
    points: [{ x: -150, y: 200 }, { x: 450, y: 500 }] }
  const memory = {
    resourceArtifacts: [{ resourceId, strokes: [stroke] }],
    teachingTrace: [{ resourceId, kind: 'resource', strokes: [] }],
  }

  assert.equal(studyViewerSizing.savedWritingWorkspaceAspect(memory, resourceId), workspace)
  assert.equal(studyViewerSizing.savedWritingWorkspaceAspect(memory, 'other-deck'), 16 / 9)
  assert.equal(studyViewerSizing.savedWritingWorkspaceAspect(null, resourceId), 16 / 9)
  assert.equal(studyViewerSizing.savedWritingWorkspaceAspect({
    resourceArtifacts: [{ resourceId, strokes: [
      { space: 'workspace-v2', workspaceAspectRatio: Infinity },
      { space: 'workspace-v2', workspaceAspectRatio: -1 },
      { space: 'workspace-v1', workspaceAspectRatio: 3.5 },
    ] }],
  }, resourceId), 16 / 9)

  assert.equal(studyViewerSizing.studyLessonStageAspect(16 / 9, workspace), workspace)
  assert.equal(studyViewerSizing.studyLessonStageAspect(16 / 9, NaN), 16 / 9)
  assert.equal(studyViewerSizing.studyLessonStageAspect(16 / 9, 100), 16 / 9)
  assert.equal(studyViewerSizing.studyLessonStageAspect(16 / 9, 1.5), 16 / 9)
  assert.deepEqual(stroke.points, [{ x: -150, y: 200 }, { x: 450, y: 500 }])

  const reader = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const surface = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  const frame = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  const teacher = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(reader, /Slide focus|Full writing|Hide ink|Show ink/)
  assert.doesNotMatch(reader, /showMarks|showSlideMarks|fullWritingCanvas/)
  assert.match(reader, /Expand lesson/)
  assert.match(reader, /stableReaderBounds=\{materialBounds\}/)
  assert.match(reader, /replayMaterialBounds\(selectedVersion\?\.session, activeResourceId, displayPage, contentAspect, displayKind\)/)
  assert.doesNotMatch(surface, /readerSlideFocus/)
  assert.doesNotMatch(frame, /slideFocusWorkspaceCrop/)
  assert.match(teacher, /Full screen/)
})

test('PPTX manifests preserve rich text paragraphs without losing legacy preview compatibility', () => {
  const ui = readFileSync(new URL('../src/components/ResourceDocumentSurface.jsx', import.meta.url), 'utf8')
  assert.match(ui, /Array\.isArray\(element\.paragraphs\)/)
  assert.match(ui, /paragraph\.runs \|\| \[\]/)
  assert.match(ui, /run\.fontSize \?\? element\.fontSize/)
  assert.match(ui, /run\.bold == null/)
  assert.match(ui, /run\.italic == null/)
  assert.match(ui, /run\.color \|\| element\.color/)
  assert.match(ui, /: element\.text/)
})

test('PDF.js accepts only authenticated class and institution replay file paths', () => {
  const resourceId = '11111111-1111-4111-8111-111111111111'
  const institutionId = '22222222-2222-4222-8222-222222222222'
  const memoryId = '33333333-3333-4333-8333-333333333333'
  const ordinary = '/api/resources/' + resourceId + '/file/'
  const replay = '/api/institutions/' + institutionId + '/memories/' +
    memoryId + '/resources/' + resourceId + '/file/'

  assert.equal(protectedPdfUrls.isAllowedProtectedPdfUrl(ordinary), true)
  assert.equal(protectedPdfUrls.isAllowedProtectedPdfUrl(replay), true)
  for (const invalid of [
    'https://example.com' + replay,
    '//example.com' + replay,
    replay + '?download=1',
    replay + '#page=2',
    replay.replace('/file/', '/preview/'),
    replay.replace(memoryId, 'not-a-uuid'),
    '/api/institutions/' + institutionId + '/resources/' + resourceId + '/file/',
    '/api/resources/' + resourceId + '/../../admin/',
    'javascript:alert(1)',
    '',
    null,
  ]) {
    assert.equal(protectedPdfUrls.isAllowedProtectedPdfUrl(invalid), false, String(invalid))
  }

  const source = readFileSync(new URL('../src/lib/pdfCanvasRenderer.js', import.meta.url), 'utf8')
  assert.match(source, /isAllowedProtectedPdfUrl\(fileUrl\)/)
  assert.match(source, /withCredentials: true/)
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

function setSession(userId, name = 'Test User', serverProfile = {}) {
  // A browser-stored string is no longer an authenticated identity.
  // Tests use the same server-identity acceptance path as the real SPA.
  auth.acceptServerIdentity({
    id: userId, name, email: userId + '@example.com',
    username: userId, teaching_enabled: true, is_active: true,
    ...serverProfile,
  })
}

test('server classroom roles hydrate into synchronous route access', () => {
  auth.acceptServerIdentity({
    id: 'server-user', name: 'Server User', email: 'server-user@example.com',
    teaching_enabled: true, is_active: true,
  })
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

test('Django ignores browser-written class roles and does not persist live rosters', () => {
  auth.acceptServerIdentity({
    id: 'privacy-teacher', name: 'Privacy Teacher', email: 'teacher@example.com',
    teaching_enabled: true, is_active: true,
  })

  // These values are under the browser user's control and cannot authorize
  // teacher access or substitute for the current Django membership list.
  localStorage.setItem('kakshya:class-memberships:v2', JSON.stringify([{
    id: 'fake-owner', classId: 'private-class', userId: 'privacy-teacher',
    userName: 'Forged Teacher', role: 'owner', method: 'Browser edit',
  }]))
  localStorage.setItem('kakshya:class-join-requests:v2', JSON.stringify([{
    id: 'fake-request', classId: 'private-class', userId: 'fake-student',
    userName: 'Forged Student', method: 'Browser edit',
  }]))
  localStorage.setItem('kakshya:server-class-memberships:v1', JSON.stringify([{
    id: 'old-roster', classId: 'private-class', userId: 'student-old', email: 'private@example.com',
  }]))
  localStorage.setItem('kakshya:server-class-join-requests:v1', JSON.stringify([{
    id: 'old-request', classId: 'private-class', userId: 'student-old',
  }]))

  assert.equal(memberships.canManageClass('privacy-teacher', 'private-class'), false)
  assert.deepEqual(memberships.getJoinRequestsForClass('private-class'), [])

  memberships.replaceServerMembershipsForUser({
    userId: 'privacy-teacher', userName: 'Privacy Teacher',
    classrooms: [{ id: 'allowed-class', membership_role: 'teacher', is_creator: false }],
  })
  memberships.replaceServerClassMemberships('allowed-class', [{
    id: 'current-student', user_id: 'student-one', name: 'Student One',
    email: 'student@example.com', role: 'student', status: 'active',
  }])
  memberships.replaceServerJoinRequestsForClass('allowed-class', [{
    id: 'new-request', user_id: 'student-two', name: 'Student Two',
    email: 'student-two@example.com',
  }])

  assert.equal(memberships.canManageClass('privacy-teacher', 'allowed-class'), true)
  assert.equal(memberships.getMembershipForUser('allowed-class', 'student-one')?.email, 'student@example.com')
  // A student-only roster refresh must not drop the already verified teacher.
  assert.equal(memberships.canManageClass('privacy-teacher', 'allowed-class'), true)
  assert.equal(memberships.getJoinRequestsForClass('allowed-class')[0]?.userName, 'Student Two')
  assert.equal(localStorage.getItem('kakshya:server-class-memberships:v1'), null)
  assert.equal(localStorage.getItem('kakshya:server-class-join-requests:v1'), null)

  // A second account on the same device must not inherit the first roster.
  auth.acceptServerIdentity({
    id: 'privacy-other', name: 'Other Teacher', email: 'other@example.com',
    teaching_enabled: true, is_active: true,
  })
  assert.equal(memberships.getMembershipForUser('allowed-class', 'student-one'), null)
  assert.deepEqual(memberships.getJoinRequestsForClass('allowed-class'), [])
})

test('old sample memberships are pruned without wiping custom local records', () => {
  const personalRecord = {
    id: 'my-local-member', classId: 'my-class', userId: 'my-user',
    userName: 'My Local Learner', role: 'student', method: 'Added to class',
  }
  localStorage.setItem('kakshya:class-memberships:v2', JSON.stringify([
    { id: 'membership-dbms-tuition-teacher-suresh', classId: 'dbms-tuition',
      userId: 'teacher-suresh', userName: 'Suresh Adhikari', role: 'owner', method: 'Seed owner' },
    personalRecord,
  ]))
  localStorage.setItem('kakshya:class-join-requests:v2', JSON.stringify([
    { id: 'request-sagar-dbms', classId: 'dbms-tuition', requestedAt: '2026-10-03T17:48:00.000Z' },
    { id: 'my-request', classId: 'my-class', requestedAt: '2026-11-07T08:00:00.000Z' },
  ]))

  assert.equal(memberships.getMembershipForUser('my-class', 'my-user')?.userName, 'My Local Learner')
  assert.deepEqual(memberships.getMembershipsForClass('dbms-tuition'), [])
  assert.deepEqual(JSON.parse(localStorage.getItem('kakshya:class-memberships:v2')), [personalRecord])
  assert.deepEqual(memberships.getJoinRequestsForClass('dbms-tuition'), [])
  assert.equal(JSON.parse(localStorage.getItem('kakshya:class-join-requests:v2')).length, 1)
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

test('account preferences remain isolated and Django profile values stay authoritative', () => {
  setSession('alice', 'Alice', { phone: '111', institution: 'College A' })
  settings.savePreferences('account', {
    live: { cameraOn: true },
  })

  setSession('bob', 'Bob')
  assert.equal(settings.getUserProfile('account').phone, '')
  assert.equal(settings.getPreferences('account').live.cameraOn, false)
  settings.saveProfile('account', { phone: '222' })

  // On the next login the API supplies Alice's authoritative profile, while
  // her previously saved device preference remains isolated from Bob.
  setSession('alice', 'Alice', { phone: '111', institution: 'College A' })
  assert.equal(settings.getUserProfile('account').phone, '111')
  assert.equal(settings.getUserProfile('account').institution, 'College A')
  assert.equal(settings.getPreferences('account').live.cameraOn, true)
  setSession('bob', 'Bob', { phone: '222' })
  assert.equal(settings.getUserProfile('account').phone, '222')
  assert.equal(settings.getPreferences('account').live.cameraOn, false)
})

test('a new browser never receives shared-password demo account fixtures', () => {
  assert.equal(auth.getAccount('teacher-suresh'), null)
  assert.equal(auth.getAccount('student-aarav'), null)
  assert.equal(localStorage.getItem('kakshya:auth-accounts:v2'), null)

  // Older versions may already have written fake accounts. Remove only
  // unchanged built-in fixtures; do not destroy separately created records.
  // Reuse the retired offline demo marker from the migration under test.
  const legacySample = readFileSync(new URL('../src/lib/localAuth.js', import.meta.url), 'utf8')
    .match(/function isUnchangedSampleAccount\(account\)[^}]+account\.password === '([^']+)'/)[1]
  const personal = {
    id: 'user-local-kept', name: 'Personal Local Record', username: 'local',
    email: 'local@example.test', password: randomUUID(),
  }
  localStorage.setItem('kakshya:auth-accounts:v2', JSON.stringify([
    { id: 'teacher-suresh', name: 'Suresh Adhikari', username: 'suresh', password: legacySample },
    personal,
  ]))
  assert.equal(auth.getAccount('teacher-suresh'), null)
  assert.equal(auth.getAccount(personal.id)?.name, personal.name)
  assert.deepEqual(JSON.parse(localStorage.getItem('kakshya:auth-accounts:v2')), [{
    id: personal.id, name: personal.name, username: personal.username, email: personal.email,
  }])
})

test('old browser registration cannot create a local account or bypass email confirmation', () => {
  const result = auth.registerAccount({
    name: 'New User',
    email: 'new-user@example.com',
    password: randomUUID(),
  })
  assert.equal(result.ok, false)
  assert.match(result.error, /Browser-only accounts are no longer supported/)
  assert.equal(localStorage.getItem('kakshya:auth-accounts:v2'), null)
  assert.equal(auth.loginAccount({ identifier: 'new-user@example.com', password: randomUUID() }).ok, false)
  assert.equal(auth.resetPassword({ password: randomUUID() }).ok, false)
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
    class_links: [{class_id: 'class-1', resource_id: 'resource-1', class_name: 'DBMS'}],
    created_at: '2026-10-09T00:00:00Z',
  })

  assert.equal(asset.serverAsset, true)
  assert.equal(asset.assetId, 'asset-1')
  assert.equal(asset.type, 'slides')
  assert.equal(asset.size, '1.0 MB')
  assert.deepEqual(asset.classes, ['DBMS'])
  assert.deepEqual(asset.classIds, ['class-1'])
  assert.deepEqual(asset.classLinks, [{
    classId: 'class-1', resourceId: 'resource-1', className: 'DBMS', visibility: '',
  }])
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

test('class-visible server material is labelled student-shared, not teacher-shared', () => {
  const resource = serverResources.normalizeServerResource({
    id: 'resource-for-students', classroom_id: 'class-a',
    kind: 'pdf', visibility: 'class-visible',
  })
  assert.equal(resource.visibilityLabel, 'Shared with students')
})

test('uploaded offline resources have separate caches for separate teachers', () => {
  assert.equal(offlineResourceCache.resourceCacheNameForUrl('/api/resources/test/file/'), null)
  setSession('teacher-a', 'Teacher A')
  const firstCache = offlineResourceCache.resourceCacheNameForUrl('/api/resources/test/file/')
  setSession('teacher-b', 'Teacher B')
  const secondCache = offlineResourceCache.resourceCacheNameForUrl('/api/resources/test/file/')
  assert.notEqual(firstCache, secondCache)
  assert.match(firstCache, /teacher-a/)
  assert.match(secondCache, /teacher-b/)
  assert.equal(
    offlineResourceCache.resourceCacheNameForUrl('/resources/dbms-notes-v1.pdf'),
    offlineResourceCache.RESOURCE_CACHE_NAME,
  )
})

test('lesson preparation cannot show unverified cached materials', () => {
  const source = readFileSync(new URL('../src/pages/LivePreflightPage.jsx', import.meta.url), 'utf8')
  assert.match(source, /const verifiedMaterials = resourcesVerified \? \(item\.resources \|\| \[\]\) : \[\]/)
  assert.match(source, /selectedCount=\{selectedInOrder\.length\}/)
  assert.match(source, /resourcesVerified && <p[^>]*role="status">\s*\{selectedInOrder\.length\} selected/)
})

test('teacher API and class cache refuse resources from other uploaders', () => {
  setSession('teacher-a', 'Teacher A')
  const owned = serverResources.normalizeServerResource({
    id: 'mine', classroom_id: 'same-class', name: 'A material',
    kind: 'pdf', visibility: 'class-visible', uploaded_by_id: 'teacher-a',
  })
  const other = serverResources.normalizeServerResource({
    id: 'theirs', classroom_id: 'same-class', name: 'B material',
    kind: 'pdf', visibility: 'class-visible', uploaded_by_id: 'teacher-b',
  })
  assert.equal(owned.ownerUserId, 'teacher-a')
  assert.equal(other.ownerUserId, 'teacher-b')
  assert.equal(serverResources.accountCanUseServerResource(owned, 'same-class'), true)
  assert.equal(serverResources.accountCanUseServerResource(other, 'same-class'), false)
  classResources.replaceServerClassResources('same-class', [owned, other, {
    id: 'legacy', name: 'Missing uploader', kind: 'pdf', visibility: 'class-visible',
  }])
  assert.deepEqual(classResources.getClassResources('same-class').map((r) => r.id), ['mine'])
  setSession('teacher-b', 'Teacher B')
  assert.equal(serverResources.accountCanUseServerResource(owned, 'same-class'), false)
  assert.equal(serverResources.accountCanUseServerResource(other, 'same-class'), true)
})

test('legacy ownerless local resources are not shared with arbitrary co-teachers', () => {
  localStorage.setItem('kakshya:class-resources:v1', JSON.stringify({
    'shared-class': [{ id: 'old-personal-file', name: 'Old material',
      type: 'pdf', visibility: 'class-visible' }],
  }))
  setSession('teacher-a', 'Teacher A')
  assert.deepEqual(classResources.getClassResources('shared-class'), [])
  setSession('teacher-b', 'Teacher B')
  assert.deepEqual(classResources.getClassResources('shared-class'), [])
})

test('legacy class association is usable only by the matching Library owner', () => {
  localStorage.setItem('kakshya:library-resources:v2', JSON.stringify([
    { id: 'older-upload', ownerUserId: 'teacher-a', name: 'Original upload' },
  ]))
  localStorage.setItem('kakshya:class-resources:v1', JSON.stringify({
    'shared-class': [
      { id: 'older-upload', name: 'Original upload', type: 'pdf', visibility: 'class-visible' },
    ],
  }))
  setSession('teacher-a', 'Teacher A')
  assert.deepEqual(
    classResources.getClassResources('shared-class').map((resource) => resource.id),
    ['older-upload'],
  )
  setSession('teacher-b', 'Teacher B')
  assert.deepEqual(classResources.getClassResources('shared-class'), [])
})

test('server class resource cache suppresses local fixtures after hydration', () => {
  setSession('server-cache-user', 'Server Cache User')
  const fallback = [{ id: 'fixture-resource', name: 'Fixture.pdf', type: 'pdf' }]

  classResources.replaceServerClassResources('server-class', [])
  assert.deepEqual(classResources.getClassResources('server-class', fallback), [])

  classResources.replaceServerClassResources('server-class', [
    {
      id: 'server-resource',
      ownerUserId: 'server-cache-user',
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

test('server classroom does not reuse unverified demo or previous-login materials', () => {
  setSession('first-teacher', 'First Teacher')
  classResources.replaceServerClassResources('shared-class', [
    { id: 'first-material', name: 'First teacher lesson', ownerUserId: 'first-teacher', serverBacked: true },
  ])
  setSession('second-teacher', 'Second Teacher')
  const fixture = [{ id: 'demo-item', name: 'Demo lesson' }]
  assert.deepEqual(classResources.getClassResources('shared-class', fixture, true), [])
})

test('lesson recovery must check its stored owner before using it for another teacher', () => {
  const source = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(source, /storedDraft\.userId/)
  assert.match(source, /userId: session\?\.userId/)
  assert.match(source, /serverBacked \? memoryDraft : getClassMemoryDraft\(item\.id\)/)
})

test('local demo material owned by teacher A is not listed to teacher B', () => {
  setSession('teacher-a', 'Teacher A')
  const mine = classResources.shareResourceWithClass('local-class', {
    id: 'private-teacher-file', name: 'Teacher A notes.pdf',
    type: 'pdf', ownerUserId: 'teacher-a',
  }, 'class-visible')
  assert.equal(mine.ok, true)
  assert.equal(classResources.getClassResources('local-class').length, 1)

  setSession('teacher-b', 'Teacher B')
  assert.deepEqual(classResources.getClassResources('local-class'), [])
  assert.equal(classResources.shareResourceWithClass('local-class', {
    id: 'private-teacher-file', name: 'Teacher A notes.pdf',
    ownerUserId: 'teacher-a',
  }).ok, false)
  assert.equal(
    classResources.setClassResourceVisibility('local-class', 'private-teacher-file', 'teacher-private').ok,
    false,
  )

  setSession('teacher-a', 'Teacher A')
  assert.equal(classResources.getClassResources('local-class')[0].id, 'private-teacher-file')
})

test('class material cache never leaks between two teachers on the same device', () => {
  setSession('first-teacher', 'First Teacher')
  classResources.replaceServerClassResources('shared-class', [
    { id: 'first-material', name: 'First teacher lesson', ownerUserId: 'first-teacher', serverBacked: true },
  ])
  assert.equal(classResources.getClassResources('shared-class')[0].id, 'first-material')

  setSession('second-teacher', 'Second Teacher')
  assert.deepEqual(classResources.getClassResources('shared-class'), [])
  classResources.replaceServerClassResources('shared-class', [
    { id: 'second-material', name: 'Second teacher lesson', ownerUserId: 'second-teacher', serverBacked: true },
  ])
  assert.equal(classResources.getClassResources('shared-class')[0].id, 'second-material')

  setSession('first-teacher', 'First Teacher')
  // A shared device must not retain a previous teacher's server material
  // metadata after another account uses it. Rehydrate from Django instead.
  assert.deepEqual(classResources.getClassResources('shared-class', [], true), [])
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

test('normalizePresentationViewport safely defaults when given null, undefined, or partial values', () => {
  const fromNull = presentationWorkspace.normalizePresentationViewport(null)
  assert.deepEqual(fromNull, { zoom: 1, panX: 0, panY: 0 })

  const fromUndefined = presentationWorkspace.normalizePresentationViewport(undefined)
  assert.deepEqual(fromUndefined, { zoom: 1, panX: 0, panY: 0 })

  const fromEmpty = presentationWorkspace.normalizePresentationViewport({})
  assert.deepEqual(fromEmpty, { zoom: 1, panX: 0, panY: 0 })

  const fromCustom = presentationWorkspace.normalizePresentationViewport({ zoom: 1.5, panX: 50, panY: -30 })
  assert.deepEqual(fromCustom, { zoom: 1.5, panX: 50, panY: -30 })
})

test('in-person preflight does not request a webcam, while historical live mode safeguards remain', () => {
  const preflight = readFileSync(new URL('../src/pages/LivePreflightPage.jsx', import.meta.url), 'utf8')
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')

  assert.match(preflight, /const teachingMode = 'classroom'/)
  assert.doesNotMatch(preflight, /Camera preview/)
  assert.ok(!preflight.includes('if (mode.requiresMicrophone && !microphone) return'))
  assert.ok(live.includes('teacherVideoRef'))
  assert.ok(live.includes('syncMediaStreams'))
})

test('localLiveRoom isLiveRoomStateEqual and publishLiveRoomState deduplication', () => {
  const base = {
    classId: 'test-room-dedup-1',
    liveSessionId: 'sess-1',
    status: 'live',
    mode: 'resource',
    page: 1,
    teachingMode: 'whiteboard',
    resource: { id: 'r1' },
    board: { id: 'b1' },
    viewport: { zoom: 1, panX: 0, panY: 0 },
    annotations: [{ id: 'a1' }],
    questions: [],
    participantSignals: {},
  }
  const same = { ...base }
  assert.equal(liveRoom.isLiveRoomStateEqual(base, same), true)

  const changedMode = { ...base, mode: 'board' }
  assert.equal(liveRoom.isLiveRoomStateEqual(base, changedMode), false)

  const changedPage = { ...base, page: 2 }
  assert.equal(liveRoom.isLiveRoomStateEqual(base, changedPage), false)

  const changedResource = { ...base, resource: { id: 'r2' } }
  assert.equal(liveRoom.isLiveRoomStateEqual(base, changedResource), false)

  // Deduplication check on publishLiveRoomState
  const first = liveRoom.publishLiveRoomState(base.classId, base)
  assert.ok(first.updatedAt)

  // Publishing identical state returns the current object without re-publishing
  const second = liveRoom.publishLiveRoomState(base.classId, base)
  assert.equal(second.updatedAt, first.updatedAt)
  assert.deepEqual(second, first)
})

test('LiveAudioMesh initializes room and manages peer presence safely', async () => {
  const { getOrCreateLiveAudioMesh, destroyLiveAudioMesh } = await import('../src/lib/liveAudioMesh.js')
  const classId = 'test-audio-mesh-1'
  const mesh = getOrCreateLiveAudioMesh(classId)
  assert.ok(mesh)

  mesh.joinRoom({
    classId,
    peerId: 'student-1',
    name: 'Aarav Shrestha',
    role: 'student',
  })

  assert.equal(mesh.classId, classId)
  assert.equal(mesh.peerId, 'student-1')
  assert.equal(mesh.isMuted, true)

  mesh.setMuted(false)
  assert.equal(mesh.isMuted, false)

  mesh.setMuted(true)
  assert.equal(mesh.isMuted, true)

  destroyLiveAudioMesh(classId)
  assert.equal(mesh.peerList.size, 0)
})


test('MVP starts in-person teaching only without altering historical mode metadata', () => {
  assert.equal(teachingModes.isTeachingModeAvailable('classroom'), true)
  assert.equal(teachingModes.isTeachingModeAvailable('online'), false)
  assert.equal(teachingModes.isTeachingModeAvailable('hybrid'), false)
  assert.equal(teachingModes.isTeachingModeAvailable('unsupported'), false)

  // Existing session metadata must continue to render old modes accurately.
  assert.equal(teachingModes.normalizeTeachingMode('hybrid'), 'hybrid')
  assert.equal(teachingModes.getTeachingMode('online').shortLabel, 'Online')
  assert.equal(teachingModes.supportsRemoteParticipation('online'), true)
  assert.equal(teachingModes.getTeachingMode('classroom').requiresMicrophone, false)
})

test('teaching preflight stays in-person only while preserving server mode guards', () => {
  const preflight = readFileSync(
    new URL('../src/pages/LivePreflightPage.jsx', import.meta.url), 'utf8',
  )
  assert.match(preflight, /const teachingMode = 'classroom'/)
  assert.doesNotMatch(preflight, /function TeachingModeCard/)
  assert.doesNotMatch(preflight, /Coming soon/)
  assert.match(preflight, /if \(!isTeachingModeAvailable\(teachingMode\)\)/)
  assert.match(preflight, /startServerTeachingSession\(item\.id, teachingMode\)/)
  assert.match(preflight, /Class Memory/)
  assert.match(preflight, /started\.session\.teachingMode !== 'classroom'/)
  assert.match(preflight, /An Online or Hybrid session is still active/)
})

test('in-person presenter gives the teaching stage priority without removing tools', () => {
  const presenter = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(presenter, /const \[materialsOpen, setMaterialsOpen\] = useState\(!classroomTeaching\)/)
  assert.match(presenter, /onToggleMaterials=\{toggleMaterials\}/)
  assert.match(presenter, /!classroomTeaching \? <DeskRail/)
  assert.match(presenter, /<PanelLeft size=\{15\}/)
  assert.match(presenter, /stageMode === 'whiteboard'/)
  assert.match(presenter, /classroomTeaching \? 'pb-0' : 'pb-\[74px\]'/)
  assert.match(presenter, /<ControlDock/)
  assert.match(presenter, /!classroomTeaching \? <div>\s*<ControlDock/)
  assert.doesNotMatch(presenter, /participantCount \+ ' following'/)
  // The clock ticks every second; buttons must not re-render or animate.
  assert.match(presenter, /const InPersonStageControls = memo\(function InPersonStageControls/)
  assert.match(presenter, /const toggleMaterials = useCallback\(/)
  assert.match(presenter, /const showPresentation = useCallback\(/)
  assert.match(presenter, /const showWhiteboard = useCallback\(/)
  assert.match(presenter, /onToggleMaterials=\{toggleMaterials\}/)
  assert.match(presenter, /onPresent=\{showPresentation\}/)
  assert.match(presenter, /onWhiteboard=\{showWhiteboard\}/)
  assert.match(presenter, /<TeachingSaveIndicator state=\{memorySaveState\} \/>/)
  const saveBadge = readFileSync(new URL('../src/components/TeachingSaveIndicator.jsx', import.meta.url), 'utf8')
  assert.match(saveBadge, /shrink-0 items-center justify-center/)
  assert.match(saveBadge, /Save issue — changes may not be committed/)
})

test('in-person image reading view remains separate from saved annotation canvas', () => {
  const presenter = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const surface = readFileSync(new URL('../src/components/ResourceDocumentSurface.jsx', import.meta.url), 'utf8')
  assert.match(presenter, /imageReadingAvailable=\{classroomTeaching && activeResource\?\.kind === 'image'/)
  assert.match(presenter, /setImageReading\(false\)/)
  assert.match(presenter, /Back to annotation canvas/)
  assert.match(presenter, /Reading view · Scroll to read the full image/)
  assert.match(presenter, /<ResourceDocumentSurface[\s\S]*?reading[\s\S]*?\/>/)
  assert.match(surface, /function ImageSurface\(\{ preview, reading = false, boardPresentation = false, onImageInfo \}\)/)
  assert.match(surface, /reading \|\| boardPresentation \? "block h-auto w-full object-contain"/)
})

test('presentation workspace ctrl-wheel zoom has a safe clamp implementation', () => {
  const workspace = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(workspace, /function clamp\(value, min, max\)/)
  assert.match(workspace, /clamp\(normalized.zoom \+ direction, 0\.75, boardPresentation \? BOARD_MAX_ZOOM : 2\.5\)/)
})

test('live teaching keeps essential tools visible and moves only ink styling to optional controls', () => {
  const page = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /function PresenterToolbar\(/)
  for (const tool of ["'Pointer'", "'Pen'", "'Highlighter'", "'Eraser'"]) {
    assert.ok(page.includes(tool), 'Essential teaching tool must stay available: ' + tool)
  }
  assert.match(page, /aria-label="Undo annotation"/)
  assert.match(page, /aria-label="Redo annotation"/)
  assert.match(page, /aria-label="Previous page"/)
  assert.match(page, /aria-label="Next page"/)
  assert.match(page, /aria-label="Previous whiteboard sheet"/)
  assert.match(page, /aria-label="Next whiteboard sheet"/)
  assert.match(page, /aria-label="Reset zoom and fit presentation"/)
  assert.match(page, /aria-label="Fit document width"/)
  assert.match(page, /aria-label=\{activeTool === 'eraser' \? 'Eraser size'/)
  assert.match(page, /aria-expanded=\{styleOpen\}/)
  assert.match(page, /\}, \[activeTool, mode, boardActive\]\)/)
  assert.match(page, /resizableTool && annotationEnabled && styleOpen/)
  assert.match(page, /id="live-ink-style-controls"/)
  assert.match(page, /onClick=\{\(\) => chooseColor\(option.value\)\}/)
  assert.match(page, /onClick=\{\(\) => chooseSize\(option.width\)\}/)
  assert.match(page, /styleButtonRef\.current\?\.focus\(\)/)
  assert.match(page, /<TeachingSaveIndicator/)
  assert.match(page, /<EndTeachingSessionDialog/)
})

test('classroom keyboard shortcuts navigate and activate the expected tools', () => {
  const action = (key, options = {}, state = {}) =>
    classroomKeyboard.resolveTeachingShortcut({ key, ...options }, state)
  assert.equal(action('ArrowRight'), 'next')
  assert.equal(action('PageDown'), 'next')
  assert.equal(action('ArrowLeft'), 'previous')
  assert.equal(action('PageUp'), 'previous')
  assert.equal(action('p'), 'present')
  assert.equal(action('B'), 'whiteboard')
  assert.equal(action('m'), 'materials')
  assert.equal(action('f'), 'fit')
  assert.equal(action('F', { shiftKey: true }), 'fit-width')
  assert.equal(action('f', { shiftKey: true }, { imageReading: true }), null)
  assert.equal(action('f', { shiftKey: true }, { mode: 'whiteboard' }), null)
  assert.equal(action('f', {}, { mode: 'whiteboard' }), null)
  assert.equal(action('1'), 'pointer')
  assert.equal(action('2'), 'pan')
  assert.equal(action('2', {}, { mode: 'whiteboard' }), null)
  assert.equal(action('3'), 'pen')
  assert.equal(action('4'), 'highlight')
  assert.equal(action('5'), 'eraser')
  assert.equal(action('?', { shiftKey: true }), 'open-help')
  assert.equal(action('?'), 'open-help')
  assert.equal(action('Escape', {}, { helpOpen: true }), 'close-help')
  assert.equal(action('ArrowRight', {}, { helpOpen: true }), null)
  assert.equal(action('ArrowRight', {}, { imageReading: true }), null)
  assert.equal(action('3', {}, { imageReading: true }), null)
})

test('classroom keyboard shortcuts preserve browser and form keyboard behavior', () => {
  const action = (key, options = {}, state = {}) =>
    classroomKeyboard.resolveTeachingShortcut({ key, ...options }, state)
  assert.equal(action('z', { ctrlKey: true }), 'undo')
  assert.equal(action('z', { metaKey: true, shiftKey: true }), 'redo')
  assert.equal(action('r', { ctrlKey: true }), null)
  assert.equal(action('l', { ctrlKey: true }), null)
  assert.equal(action('ArrowRight', { shiftKey: true }), null)
  assert.equal(action('m', { altKey: true }), null)
  assert.equal(action('b', { isComposing: true }), null)
  assert.equal(action('m', { defaultPrevented: true }), null)
  assert.equal(action('m', { repeat: true }), null)
  assert.equal(action('ArrowRight', { repeat: true }), 'next')
  const typingTarget = (selector) => ({ closest: () => selector })
  assert.equal(action('b', { target: typingTarget('input') }), null)
  assert.equal(action('3', { target: typingTarget('textarea') }), null)
  assert.equal(action('ArrowRight', { target: typingTarget('[role="dialog"]') }), null)
  // Tool keys work inside the teaching popover; navigation keys remain trapped.
  const penPopoverButton = { closest: (selector) => {
    if (selector === '[data-teaching-popover]' || selector === '[role="dialog"]') return {}
    return null
  } }
  assert.equal(action('4', { target: penPopoverButton }), 'highlight')
  assert.equal(action('3', { target: penPopoverButton }), 'pen')
  assert.equal(action('ArrowRight', { target: penPopoverButton }), null)
  assert.equal(action('p', { target: penPopoverButton }), null)
  const popoverSource = readFileSync(new URL('../src/components/TeachingPopover.jsx', import.meta.url), 'utf8')
  assert.match(popoverSource, /data-teaching-popover/)
  assert.match(popoverSource, /'Escape', 'Tab', '1', '2', '3', '4', '5'/)
  assert.equal(action('z', { ctrlKey: true, target: typingTarget('[contenteditable]') }), null)
  assert.equal(action('m', { target: { isContentEditable: true } }), null)
  assert.equal(action('Delete'), null)
  assert.equal(action('Enter'), null)
  assert.equal(action('Backspace'), null)
  assert.equal(action('Escape'), null)
})

test('in-person teaching screen exposes keyboard help and respects confirmation dialogs', () => {
  const page = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /const InPersonStageControls = memo\(/)
  assert.match(page, /Show keyboard shortcuts/)
  assert.match(page, /previousFocusRef\.current = document\.activeElement/)
  assert.match(page, /previousFocusRef\.current\?\.isConnected/)
  assert.match(page, /event\.key === 'Tab'/)
  const visionBrowser = readFileSync(new URL('./browser_teaching_vision.py', import.meta.url), 'utf8')
  assert.match(visionBrowser, /teacher\.keyboard\.press\("Shift\+Tab"\)/)
  assert.match(visionBrowser, /expect\(help_trigger\)\.to_be_focused\(\)/)
  assert.match(page, /const \[shortcutsOpen, setShortcutsOpen\] = useState\(false\)/)
  assert.match(page, /window\.addEventListener\('keydown', handleTeachingKeydown\)/)
  assert.match(page, /window\.removeEventListener\('keydown', handleTeachingKeydown\)/)
  assert.match(page, /if \(!shortcutsOpen && \(endOpen \|\| resourceModalOpen\)\) return/)
  assert.match(page, /<ShortcutsHelpModal open=\{classroomTeaching && shortcutsOpen\}/)
  assert.match(page, /case 'undo': undoCurrentAnnotation\(\)/)
  assert.match(page, /case 'redo': redoCurrentAnnotation\(\)/)
  assert.match(page, /case 'next': mode === 'whiteboard' \? changeBoard\(1\) : changePage\(1\)/)
})

test('browser checkpoint recovers only the exact active session and recent exit state', () => {
  const now = Date.parse('2026-10-16T10:00:00Z')
  const checkpoint = {
    liveSessionId: 'second-session',
    pagehideCheckpoint: true,
    savedAt: '2026-10-16T09:59:59Z',
    activeId: 'slide-4',
    positions: { 'slide-4': 4 },
  }
  assert.equal(teachingRecovery.matchingTeachingCheckpoint(checkpoint, 'second-session', now), checkpoint)
  assert.equal(teachingRecovery.matchingTeachingCheckpoint(checkpoint, 'first-session', now), null)
  assert.equal(teachingRecovery.matchingTeachingCheckpoint({ ...checkpoint, pagehideCheckpoint: false }, 'second-session', now), null)
  assert.equal(teachingRecovery.matchingTeachingCheckpoint({ ...checkpoint, savedAt: '2026-10-15T09:00:00Z' }, 'second-session', now), null)
  assert.equal(teachingRecovery.matchingTeachingCheckpoint({ ...checkpoint, savedAt: '2026-10-16T10:00:10Z' }, 'second-session', now), null)
  assert.equal(teachingRecovery.matchingTeachingCheckpoint(null, 'second-session', now), null)
})

test('recovered strokes include pending local edits without losing other server targets', () => {
  const server = [
    { target_key: 'resource:slide-id:4', strokes: [{ id: 'server-mark' }] },
    { target_key: 'whiteboard:board-id', strokes: [{ id: 'server-board' }] },
    { target_key: 'resource:slide-id:2', strokes: [{ id: 'other-slide' }] },
  ]
  const local = {
    annotations: {
      'slide-id:4': [{ id: 'server-mark' }, { id: 'last-second-mark' }],
      'whiteboard:board-id': [{ id: 'last-second-board-mark' }],
    },
  }
  const merged = teachingRecovery.mergeRecoveredAnnotations(server, local)
  assert.deepEqual(merged['slide-id:4'].map(s => s.id), ['server-mark', 'last-second-mark'])
  assert.deepEqual(merged['whiteboard:board-id'].map(s => s.id), ['last-second-board-mark'])
  assert.deepEqual(merged['slide-id:2'].map(s => s.id), ['other-slide'])
  assert.deepEqual(teachingRecovery.mergeRecoveredAnnotations(server)['slide-id:4'], [{ id: 'server-mark' }])
  assert.deepEqual(teachingRecovery.checkpointAnnotationTargets(local), [
    { kind: 'resource', resourceId: 'slide-id', page: 4, strokes: local.annotations['slide-id:4'] },
    { kind: 'whiteboard', boardId: 'board-id', strokes: local.annotations['whiteboard:board-id'] },
  ])
})

test('classroom persists a complete checkpoint on pagehide and blocks unsafe hydration', () => {
  const src = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(src, /window\.addEventListener\('pagehide', checkpoint\)/)
  assert.match(src, /document\.addEventListener\('visibilitychange', handleVisibility\)/)
  assert.match(src, /pagehideCheckpoint: true/)
  assert.match(src, /latestDraftRef\.current = \{/)
  assert.match(src, /presentationViewports,/)
  assert.match(src, /if \(!existingBoards\.ok \|\| !serverAnnotations\.ok \|\| !serverMoments\.ok\)/)
  assert.match(src, /matchingTeachingCheckpoint\([\s\S]*?getClassMemoryDraft\(item\.id\)[\s\S]*?realSessionId\)/)
  assert.match(src, /checkpointAnnotationTargets\(safeCheckpoint\)/)
  assert.match(src, /canEnd=\{!serverBacked \|\| serverHydrated\}/)
  assert.match(src, /disabled=\{!canEnd\}/)
  assert.match(src, /Cannot safely load the classroom from Django/)
  assert.match(src, /Check the backend server and/)
  assert.match(src, /pagehideCheckpoint: false/)
  assert.match(src, /\(!serverBacked \? latestSession\?\.resourcePositions/)
})

test('reuse request takes saved material order without copying classroom writing', () => {
  const oldMemory = {
    id: 'memory-1',
    classId: 'class-A',
    usedResourceIds: ['extra'],
    teachingTrace: [
      { kind: 'whiteboard', boardId: 'board-old', strokes: [{ id: 'private-ink' }] },
      { kind: 'resource', resourceId: 'slide-B', page: 9, strokes: [{ id: 'old-ink' }] },
      { kind: 'resource', resourceId: 'slide-A', page: 3, strokes: [{ id: 'other-ink' }] },
      { kind: 'resource', resourceId: 'slide-B', page: 10 },
    ],
  }
  const request = lessonReuse.buildLessonReuseRequest(oldMemory, 'class-A')
  assert.deepEqual(request, {
    classId: 'class-A',
    memoryId: 'memory-1',
    resourceIds: ['slide-B', 'slide-A'],
  })
  assert.equal('strokes' in request, false)
  assert.equal('teachingTrace' in request, false)
  assert.equal('whiteboards' in request, false)
  assert.equal(lessonReuse.buildLessonReuseRequest(oldMemory, 'class-B'), null)
  assert.equal(lessonReuse.buildLessonReuseRequest({
    id: 'board-only', classId: 'class-A', teachingTrace: [{ kind: 'whiteboard' }],
  }, 'class-A'), null)
})

test('reusing a saved lesson filters out removed materials and cross-class IDs', () => {
  const request = {
    classId: 'class-A', memoryId: 'memory-1',
    resourceIds: ['slide-B', 'removed', 'slide-A', 'slide-B'],
  }
  const current = [{ id: 'slide-A' }, { id: 'slide-B' }, { id: 'another' }]
  assert.deepEqual(lessonReuse.resolveLessonReuseSelection(request, 'class-A', current), {
    memoryId: 'memory-1',
    selectedIds: ['slide-B', 'slide-A'],
    requestedCount: 3,
    unavailableCount: 1,
  })
  assert.equal(lessonReuse.resolveLessonReuseSelection(request, 'class-B', current), null)
  assert.deepEqual(lessonReuse.resolveLessonReuseSelection(request, 'class-A', []).selectedIds, [])
  assert.equal(lessonReuse.resolveLessonReuseSelection({
    ...request, resourceIds: 'not-an-array',
  }, 'class-A', current), null)
  assert.deepEqual(current.map(row => row.id), ['slide-A', 'slide-B', 'another'])
})

test('teacher-only Class Memory reuse opens a fresh preflight and honors explicit selection', () => {
  const memoryPage = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  const preflight = readFileSync(new URL('../src/pages/LivePreflightPage.jsx', import.meta.url), 'utf8')
  const classroom = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(memoryPage, /teacherView \? buildLessonReuseRequest\(memory, classId\) : null/)
  assert.match(memoryPage, /state=\{\{ lessonReuse: reuseRequest \}\}/)
  assert.match(memoryPage, /Teach again with these materials/)
  assert.match(preflight, /resolveLessonReuseSelection\(/)
  assert.match(preflight, /selectionEditedRef/)
  assert.match(preflight, /if \(!selectionEditedRef\.current\) return reuseSelection\.selectedIds/)
  assert.match(preflight, /selectionEditedRef\.current = true/)
  assert.match(preflight, /if \(reuseSelection && started\.resumed\)/)
  assert.match(preflight, /End it before starting a new lesson from Class Memory/)
  assert.match(preflight, /reuseSelection\.selectedIds/)
  assert.match(preflight, /New lesson, clean annotations/)
  assert.match(classroom, /const explicitPreparation = Array\.isArray\(location\.state\?\.resources\)/)
  assert.match(classroom, /preparedResources = \[\.\.\.new Set\(preparedIds\.map\(String\)\)\]/)
  assert.match(classroom, /explicitPreparation \? preparedResources : baseResources/)
  assert.match(classroom, /initialResource \? 'resource' : 'whiteboard'/)
})

test('teacher-readable lesson titles simplify upload filenames without mutating saved data', () => {
  const saved = {
    id: 'memory-readable-1',
    topic: 'grade11_digital_media_images_animation_audio_video.pptx',
  }
  assert.equal(sessions.getReadableMemoryTitle(saved), 'Grade11 digital media images animation audio video')
  assert.equal(saved.topic, 'grade11_digital_media_images_animation_audio_video.pptx')
  assert.equal(sessions.getReadableMemoryTitle({ topic: 'Introduction to vectors' }), 'Introduction to vectors')
  assert.equal(sessions.getReadableMemoryTitle(null, 'Mathematics'), 'Mathematics')
})

test('teacher class workspace exposes persistent past lessons with a protected route', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const header = readFileSync(new URL('../src/components/ClassWorkspaceHeader.jsx', import.meta.url), 'utf8')
  const overview = readFileSync(new URL('../src/pages/ClassOverviewPage.jsx', import.meta.url), 'utf8')
  assert.match(app, /path="\/classes\/:classId\/memories"/)
  assert.match(app, /<RequireTeachingClassAccess><ClassNotebookPage audience="teacher"\s*\/>/)
  assert.match(header, /\{ label: 'Past lessons', suffix: '\/memories' \}/)
  assert.match(header, /\{ label: 'Past lessons', suffix: '\/memories' \}/)
  assert.match(overview, /function TeachingHomeHero/)
  assert.match(overview, /function RecentLessonsCard/)
  assert.match(overview, /fetchTeacherMemorySummaries\(item\.id\)/)
  assert.match(overview, /verifiedTeacherSummaries\.classId === item\.id/)
  assert.match(overview, /memory\.summaryOnly \? null : buildLessonReuseRequest/)
  assert.doesNotMatch(overview, /hydrateClassMemories\(/)
  assert.match(overview, /subscribeToClassMemories/)
  assert.match(overview, /buildLessonReuseRequest\(memory, item\.id\)/)
  assert.match(overview, /Past lessons/)
})

test('teachers can browse all committed memories and recover from API failures', () => {
  const history = readFileSync(new URL('../src/pages/ClassNotebookPage.jsx', import.meta.url), 'utf8')
  const memory = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  assert.match(history, /function ClassNotebookPage\(\{ audience = 'student' \}\)/)
  assert.match(history, /teacherView \? resolveClassWorkspace\(classId\) : getStudentClass\(classId\)/)
  assert.match(history, /const memories = allMemories/)
  assert.match(history, /featuredMemory \? memoryPath\(featuredMemory\.id\) : ''/)
  assert.match(history, /to=\{featuredLink\}/)
  assert.match(history, /!teacherView \? resumeMemoryPath\(classId, memory, savedPosition\) : memoryPath\(memory\.id\)/)
  assert.match(history, /role="alert"/)
  assert.match(history, /Retry/)
  assert.match(memory, /classHomePath \+ '\/memories'/)
  assert.match(memory, /Opening your saved lesson/)
  assert.match(memory, /const retryLoading = useCallback\(\(\) => \{\s*clearVerifiedMemory\(\)\s*setVerificationRevision\(value => value \+ 1\)/)
  assert.match(memory, /onClick=\{retryLoading\}/)
  assert.match(memory, /const scope = createInstitutionRequestScope\(authRevision, memoryKey\)/)
  assert.match(memory, /void verifySavedMemory\(\)/)
  assert.match(memory, /\}, \[classId, sessionId, classItem\?\.serverBacked, memoryKey, authRevision, verificationRevision, isCurrentScope\]\)/)
  assert.match(memory, /getReadableMemoryTitle\(memory, classSubject\)/)
  assert.match(memory, /Teach again with these materials/)
})

test('personal preflight shows materials and clear own-device access instead of disabled remote choices', () => {
  const preflight = readFileSync(new URL('../src/pages/LivePreflightPage.jsx', import.meta.url), 'utf8')
  assert.match(preflight, /Prepare lesson/)
  assert.match(preflight, /Teaching on this device · no PIN needed/)
  assert.doesNotMatch(preflight, /BoardPinButton|Past lessons/)
  assert.match(preflight, /Teaching materials/)
  assert.match(preflight, /No materials selected — start directly on a whiteboard/)
  assert.match(preflight, /<StartSummary/)
  assert.doesNotMatch(preflight, /Object\.keys\(TEACHING_MODES\)\.map/)
})

test('idle classroom does not autosave each clock tick or flash saving on quick writes', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /const EMPTY_STROKES = Object\.freeze\(\[\]\)/)
  assert.match(live, /const currentStrokes = annotations\[currentAnnotationKey\] \|\| EMPTY_STROKES/)
  assert.match(live, /const revision = \+\+saveRevisionRef\.current/)
  assert.match(live, /const statusTimer = window\.setTimeout\(\(\) => \{/)
  assert.match(live, /saveRevisionRef\.current === revision/)
  assert.match(live, /\}, 750\)/)
  assert.match(live, /window\.clearTimeout\(statusTimer\)/)
  assert.match(live, /if \(!result\.ok\) setMemorySaveState\('error'\)/)
  assert.doesNotMatch(live, /setMemorySaveState\('saving'\)\s*const timer = window\.setTimeout\(async/)
})

test('teaching UX uses low-distraction neutral surfaces rather than navy panels', () => {
  const overview = readFileSync(new URL('../src/pages/ClassOverviewPage.jsx', import.meta.url), 'utf8')
  const header = readFileSync(new URL('../src/components/ClassWorkspaceHeader.jsx', import.meta.url), 'utf8')
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(overview, /function TeachingHomeHero/)
  assert.match(overview, /Ready to teach\?/)
  assert.doesNotMatch(overview, /bg-\[#14254D\]/)
  assert.match(overview, /<ClassWorkspaceHeader item=\{item\} showActions=\{false\}/)
  assert.match(header, /showActions = true/)
  assert.match(live, /border-b border-\[#E4E9F1\] bg-white px-4 text-ink/)
  assert.match(live, /border-r border-\[#(?:E3E9F3|E5EAF2)\] bg-\[#(?:F8FAFD|FBFCFE)\]/)
})

test('ink keeps fine pointer samples and renders curves instead of magnetic straight segments', () => {
  const points = [{ x: 100, y: 100 }]
  const withSamples = ink.appendInkSamples(points, [
    { x: 105, y: 107 }, { x: 108, y: 116 }, { x: 114, y: 120 },
    { x: 114, y: 120 }, { x: Infinity, y: 99 },
  ])
  assert.equal(withSamples.length, 4)
  assert.deepEqual(points, [{ x: 100, y: 100 }])
  assert.equal(ink.inkStrokePath([]), '')
  assert.match(ink.inkStrokePath([{ x: 0, y: 0 }]), /l 0\.01 0/)
  assert.equal(ink.inkStrokePath([{ x: 0, y: 0 }, { x: 8, y: 8 }]), 'M 0 0 L 8 8')
  const curve = ink.inkStrokePath(withSamples)
  assert.match(curve, /^M 100 100 Q /)
  assert.match(curve, / Q /)
  assert.match(curve, / L 114 120$/)
})

test('owned ink draft matches immutable sample filtering across a long gesture', () => {
  const first = { x: 100, y: 100 }
  const draft = [first]
  let expected = [first]
  for (let index = 0; index < 1200; index++) {
    const samples = [
      { x: 100 + index / 2, y: 100 + index / 3 },
      { x: 100 + index / 2, y: 100 + index / 3 },
      { x: Infinity, y: 0 },
    ]
    const oldLength = expected.length
    expected = ink.appendInkSamples(expected, samples)
    assert.equal(ink.appendInkDraftSamples(draft, samples), expected.length - oldLength)
  }
  assert.deepEqual(draft, expected)
  assert.equal(ink.inkStrokePath(draft), ink.inkStrokePath(expected))
  assert.equal(draft[0], first)
  assert.deepEqual(first, { x: 100, y: 100 })
})

test('published ink previews and final sanitized points do not share the mutable draft array', () => {
  const stroke = { id: 'draft', space: 'workspace-v2', points: [{ x: -80, y: 10 }] }
  const first = ink.snapshotInkDraft(stroke)
  assert.equal(ink.appendInkDraftSamples(stroke.points, [{ x: -80, y: 10 }]), 0)
  ink.appendInkDraftSamples(stroke.points, [{ x: -70, y: 15 }])
  const second = ink.snapshotInkDraft(stroke)
  const committed = ink.sanitizeInkPoints(stroke.points, stroke.space)
  ink.appendInkDraftSamples(stroke.points, [{ x: -60, y: 20 }])
  assert.deepEqual(first.points, [{ x: -80, y: 10 }])
  assert.deepEqual(second.points, [{ x: -80, y: 10 }, { x: -70, y: 15 }])
  assert.deepEqual(committed, second.points)
  assert.notEqual(second.points, stroke.points)
  assert.notEqual(committed, stroke.points)
  assert.equal(first.space, 'workspace-v2')
})

test('live ink preview memoizes completed geometry independently of pointer frames', () => {
  const teaching = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const layer = teaching.slice(teaching.indexOf('export function AnnotationLayer('),
    teaching.indexOf('aria-label="Presentation annotation layer"'))
  assert.match(layer, /const visibleStrokes = tool === 'eraser' && eraserPreview \? eraserPreview : strokes/)
  assert.match(layer, /const completedPaths = useMemo\(\(\) => visibleStrokes\.map/)
  assert.match(layer, /\}\), \[visibleStrokes\]\)/)
  assert.match(teaching, /\{completedPaths\}/)
  assert.match(layer, /setPreview\(draft \? snapshotInkDraft\(boardTouch \? .*smoothBoardInkPoints\(draft\.stroke\.points, draft\.rect, writingFrame\?\.viewBox\)/)
  assert.match(layer, /setPreview\(snapshotInkDraft\(stroke\)\)/)
  assert.match(layer, /if \(appendInkDraftSamples\(draft\.stroke\.points, newPoints\)\) \{\s*schedulePreview\(\)/)
  assert.match(teaching, /targetKey=\{currentAnnotationKey\}/)
})

test('live pen previews coalesced pointer movement without updating the full classroom on every event', () => {
  const teaching = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const replay = readFileSync(new URL('../src/components/ClassMemoryCanvas.jsx', import.meta.url), 'utf8')
  assert.match(teaching, /getCoalescedEvents/)
  assert.match(teaching, /requestAnimationFrame\(\(\) => \{/)
  assert.match(teaching, /draftRef\.current/)
  assert.match(teaching, /onAddStroke\(stroke\)/)
  assert.match(teaching, /d=\{inkStrokePath\(stroke\.points, stroke\.space\)\}/)
  assert.match(teaching, /d=\{inkStrokePath\(preview\.points, preview\.space\)\}/)
  assert.doesNotMatch(teaching, /onUpdateStroke=\{updateStroke\}/)
  assert.match(replay, /d=\{inkStrokePath\(stroke\.points, stroke\.space\)\}/)
  assert.doesNotMatch(replay, /<polyline/)
})

test('Django classroom hydration keeps the teacher chosen whiteboard-only start', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /const prepared = Array\.isArray\(location\.state\?\.resources\)/)
  assert.match(live, /if \(!current\.length\) return prepared \? candidates : hydrated/)
  assert.match(live, /return candidates\[0\]\?\.id \|\| \(prepared \? current : hydrated\[0\]\?\.id \|\| current\)/)
})

test('canvas fit-width respects document aspect ratio without touching stored lesson state', () => {
  const portraitWidth = presentationWorkspace.presentationContentWidth(0.7727, 'pdf')
  const wideWidth = presentationWorkspace.presentationContentWidth(16 / 9, 'slides')
  const portrait = presentationWorkspace.fitPresentationViewportToWidth(portraitWidth)
  const wide = presentationWorkspace.fitPresentationViewportToWidth(wideWidth)
  assert.ok(portrait.zoom > 2 && portrait.zoom <= 2.5)
  assert.deepEqual(wide, { zoom: 1, panX: 0, panY: 0 })
  assert.deepEqual(presentationWorkspace.fitPresentationViewportToWidth('5%'), {
    zoom: 2.5, panX: 0, panY: 0,
  })
  assert.deepEqual(presentationWorkspace.fitPresentationViewportToWidth('invalid'), {
    zoom: 1, panX: 0, panY: 0,
  })
  assert.deepEqual(presentationWorkspace.normalizePresentationViewport(null), {
    zoom: 1, panX: 0, panY: 0,
  })
  assert.deepEqual(
    presentationWorkspace.panPresentationViewport(
      { zoom: 1.6, panX: 10, panY: 20 },
      80, -40, 800, 400,
    ),
    { zoom: 1.6, panX: 110, panY: -80 },
  )
  assert.deepEqual(
    presentationWorkspace.panPresentationViewport(
      { zoom: 1, panX: 300, panY: -300 },
      1000, -1000, 800, 400,
    ),
    { zoom: 1, panX: 320, panY: -320 },
  )
})

test('presentation fits its real teaching area without losing slide or ink aspect ratio', () => {
  assert.deepEqual(presentationWorkspace.fitPresentationStageBounds(1600, 630), {
    width: 1120, height: 630,
  })
  assert.deepEqual(presentationWorkspace.fitPresentationStageBounds(800, 800), {
    width: 800, height: 450,
  })
  assert.deepEqual(presentationWorkspace.fitPresentationStageBounds(1600, 720), {
    width: 1280, height: 720,
  })
  assert.equal(presentationWorkspace.presentationFitPageWidth(16 / 9, 'slides'), '100.00%')
  assert.equal(presentationWorkspace.presentationFitPageWidth(null, 'slides'), '100.00%')
  assert.equal(presentationWorkspace.presentationFitPageWidth(null, 'pdf'), '43.46%')
  assert.equal(presentationWorkspace.presentationFitPageWidth(4 / 3, 'image'), '75.00%')
  const surface = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(surface, /new ResizeObserver\(measure\)/)
  assert.match(surface, /observer\.observe\(parent\)/)
  assert.match(surface, /const next = \{ width: Math\.floor\(rect\.width\), height: Math\.floor\(rect\.height\) \}/)
  const frame = presentationWorkspace.presentationWritingFrame(1600, 630)
  assert.equal(frame.width, 1600)
  assert.equal(frame.height, 630)
  assert.equal(frame.slideWidth, 1120)
  assert.equal(frame.slideHeight, 630)
  assert.equal(frame.left, 240)
  assert.equal(frame.top, 0)
  const rect = { left: 0, top: 0, width: 1600, height: 630 }
  assert.deepEqual(presentationWorkspace.presentationWritingPoint(240, 315, rect, frame), { x: 0, y: 500 })
  assert.deepEqual(presentationWorkspace.presentationWritingPoint(800, 315, rect, frame), { x: 500, y: 500 })
  assert.ok(presentationWorkspace.presentationWritingPoint(100, 315, rect, frame).x < 0)
  assert.ok(presentationWorkspace.presentationWritingPoint(1500, 315, rect, frame).x > 1000)
  assert.equal(presentationWorkspace.presentationWritingFrame(1280, 720).viewBox, '0 0 1000 1000')
  assert.equal(ink.sanitizeInkPoints([{ x: -215, y: 400 }, { x: -150, y: 440 }], 'workspace-v2').length, 2)
  assert.match(ink.inkStrokePath([{ x: -215, y: 400 }, { x: -150, y: 440 }], 'workspace-v2'), /^M -215 400 L -150 440/)
  assert.match(surface, /PresentationInkFrameContext\.Provider value=\{writingFrame \? \{ \.\.\.writingFrame, captureGeometry \} : null\}/)
  assert.match(surface, /new DOMMatrixReadOnly\(window\.getComputedStyle\(node\)\.transform\)/)
  assert.match(live, /writingFrame\?\.captureGeometry\?\.\(\)/)
  assert.match(live, /\.\.\.\(captureGeometry \? \{ captureGeometry \} : \{\}\)/)
  assert.match(surface, /data-presentation-slide-frame/)
  const saved = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  assert.match(saved, /savedWritingAspect=\{hasWideWriting \? wideWritingAspect : null\}/)
  assert.match(saved, /viewBox=\{savedInkViewBox\}/)
  assert.match(live, /space=\{mode === 'resource' \? 'workspace-v2' : null\}/)
  assert.match(live, /presentationWritingPoint\(clientX, clientY, rect, writingFrame\)/)
  assert.match(surface, /style=\{\{ width: pageWidth \|\| contentWidth \}\}/)
  assert.doesNotMatch(surface, /max-w-\[1180px\]/)
  assert.match(live, /pageWidth=\{presentationFitPageWidth\(aspectRatio, resource\?\.kind\)\}/)
  assert.match(live, /'h-full min-h-0 items-center'/)
  assert.match(live, /'h-\[52px\] min-w-0 px-2 py-1 '/)
})

test('cancelled presentation drags do not save ghost pan changes', () => {
  const initial = { zoom: 1.4, panX: 20, panY: -10 }
  const moved = presentationWorkspace.panPresentationViewport(initial, 80, -30, 800, 400)
  assert.equal(presentationWorkspace.shouldCommitPanViewport(initial, moved), true)
  assert.equal(presentationWorkspace.shouldCommitPanViewport(initial, moved, true), false)
  assert.equal(presentationWorkspace.shouldCommitPanViewport(initial, initial), false)
  assert.equal(presentationWorkspace.shouldCommitPanViewport(initial, {
    zoom: 2, panX: initial.panX, panY: initial.panY,
  }), false)
})

test('pan drag previews locally and commits only once on pointer release', () => {
  const surface = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(surface, /const \[panPreview, setPanPreview\] = useState\(null\)/)
  assert.match(surface, /drag\.latest = getDragViewport\(drag, event\)/)
  assert.match(surface, /requestAnimationFrame\(\(\) =>/)
  assert.match(surface, /if \(dragRef\.current === drag\) setPanPreview\(drag\.latest\)/)
  assert.match(surface, /function finishPan\(event, cancelled = false\)/)
  assert.match(surface, /onViewportChange\?\.\(finalViewport\)/)
  assert.match(surface, /onPointerCancel=\{\(event\) => finishPan\(event, true\)\}/)
  assert.match(surface, /onLostPointerCapture=\{\(event\) => finishPan\(event, true\)\}/)
  assert.match(surface, /const finalViewport = cancelled \? drag\.initial : getDragViewport\(drag, event\)/)
  assert.match(surface, /shouldCommitPanViewport\(drag\.initial, finalViewport, cancelled, boardPresentation\)/)
  assert.match(surface, /event\.isPrimary === false/)
  assert.match(surface, /if \(panEnabled \|\| !dragRef\.current\) return/)
  assert.match(surface, /setPanPreview\(null\)\r?\n  \}, \[panEnabled\]\)/)
  assert.doesNotMatch(surface, /function pointerMove\(event\) \{[\s\S]*?updateViewport\(\{\s*panX:/)
})

test('teaching canvas offers fit page and fit width without mixing page dimensions', () => {
  const surface = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(surface, /Fit page/)
  assert.match(surface, /Fit width/)
  assert.match(surface, /fitPresentationViewportToWidth\(contentWidth\)/)
  assert.match(live, /const documentKey = String\(resource\?\.id \|\| ''\) \+ ':' \+ String\(page \|\| 1\)/)
  assert.match(live, /documentDimensions\?\.key === documentKey/)
  assert.match(live, /onDocumentInfo\?\.\(\{ \.\.\.info, documentPage: page \}\)/)
  assert.match(live, /const \[documentRatios, setDocumentRatios\] = useState\(\{\}\)/)
  assert.match(live, /current\[key\] === ratio \? current/)
  assert.match(live, /fitPresentationViewportToWidth\(width\)/)
  assert.match(live, /onFitWidthView=\{fitPresentationWidthView\}/)
  assert.match(live, /case 'fit-width': fitPresentationWidthView\(\); break/)
})

test('single-screen presentation focus hides ordinary classroom chrome but keeps teaching controls', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const workspace = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(live, /const \[presentationFocus, setPresentationFocus\] = useState\(false\)/)
  assert.match(live, /if \(!classroomTeaching\) return/)
  assert.match(live, /onFocus=\{enterPresentationFocus\}/)
  assert.match(live, /requestFullscreen\(\)/)
  assert.match(live, /document\.addEventListener\('fullscreenchange', syncFullscreenExit\)/)
  assert.match(live, /document\.exitFullscreen\?\.\(\)/)
  assert.match(live, /event\.key === 'Escape'/)
  assert.match(live, /!classroomTeaching \? <LiveTopBar/)
  assert.match(live, /focusExitButtonRef=\{focusExitButtonRef\}/)
  assert.match(live, /materialsPicker=\{<TeachingSurfaceSwitcher compact touch/)
  assert.match(live, /exitPresentationFocus=\{exitPresentationFocus\}/)
  assert.match(live, /onWhiteboard=\{showWhiteboard\}/)
  assert.match(live, /onHelp: showShortcutHelp/)
  assert.match(live, /memorySaveState === 'error'/)
  assert.match(live, /!classroomTeaching \? <DeskRail/)
  assert.match(live, /onAddStroke=\{addStroke\}/)
  assert.match(live, /onEraseCommit=\{commitEraserGesture\}/)
  assert.match(live, /focusMode=\{presentationFocus && classroomTeaching\}/)
  assert.match(workspace, /focusMode = false/)
  assert.match(workspace, /const fillTeachingArea = Boolean\(onViewportChange\) && !readerMode && !savedWritingAspect/)
  assert.match(workspace, /'max-w-none '/)
  assert.doesNotMatch(workspace, /150dvh/)
  assert.match(live, /focusMode=\{presentationFocus && classroomTeaching\}/)
  assert.match(live, /focusMode \? 'h-\[52px\] min-w-0 px-2 py-1 '/)
  assert.match(live, /overflow-x-auto overscroll-x-contain whitespace-nowrap/)
  assert.match(live, /data-presentation-focus-toolbar=\{focusMode \? '' : undefined\}/)
  assert.doesNotMatch(live, /focusMode \? 'min-h-\[46px\] flex-wrap/)
})

test('focus does not destroy lesson controls, keyboard navigation or Class Memory', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /<PresenterToolbar/)
  assert.match(live, /const stageAnnotationLayer/)
  assert.match(live, /appendServerTeachingMoment/)
  assert.match(live, /endServerTeachingSession/)
  assert.match(live, /if \(presentationFocus && event\.key === 'Escape' &&/)
  assert.match(live, /!shortcutsOpen && !endOpen && !resourceModalOpen/)
  assert.doesNotMatch(live, /onEnd=\{endSession\}[^\n]*presentationFocus/)
})

test('presentation focus can switch teaching materials and displays durable save state', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const switcher = readFileSync(new URL('../src/components/TeachingSurfaceSwitcher.jsx', import.meta.url), 'utf8')
  assert.match(live, /triggerRef=\{focusMaterialSelectRef\}/)
  assert.match(live, /<TeachingSurfaceSwitcher/)
  assert.match(live, /onSelectResource=\{selectResource\}/)
  assert.match(live, /onSelectBoard=\{openWhiteboard\}/)
  assert.match(live, /disabled=\{!stageNavigationReady\}/)
  assert.match(switcher, /aria-label="Choose teaching material"/)
  assert.match(switcher, /resources\.map\(\(resource, index\) =>/)
  assert.match(switcher, /boards\.map\(\(board, index\) =>/)
  assert.match(switcher, /onSelectResource\?\.\(id\)/)
  assert.match(switcher, /onSelectBoard\?\.\(id\)/)
  assert.match(live, /case 'materials':[\s\S]*?if \(classroomTeaching\) focusMaterialSelectRef\.current\?\.click\(\)/)
  assert.match(live, /<TeachingSaveIndicator state=\{memorySaveState\} compact \/>/)
  const indicator = readFileSync(new URL('../src/components/TeachingSaveIndicator.jsx', import.meta.url), 'utf8')
  assert.match(indicator, /state === 'saved'/)
  assert.match(indicator, /state === 'error' \|\| state === 'conflict'/)
  assert.match(indicator, /role=\{failed \? 'alert' : 'status'\}/)
  assert.match(readFileSync(new URL('../src/components/BoardSessionDock.jsx', import.meta.url), 'utf8'), /aria-label="Exit presentation focus"/)
  assert.match(live, /!\['INPUT', 'SELECT', 'TEXTAREA'\]\.includes\(event\.target\?\.tagName\)/)
})

test('revision guard serializes sequential stage saves and advances only on success', async () => {
  const guard = teachingStageRevision.createTeachingStageRevisionGuard()
  assert.equal(guard.hydrate({ id: 'lesson-a', revision: 4 }), true)
  const accepted = []
  const write = async (id, stage, revision) => {
    accepted.push({ id, stage, revision })
    return { ok: true, session: { revision: revision + 1 } }
  }
  const one = await guard.save('lesson-a', { page: 1 }, write)
  const two = await guard.save('lesson-a', { page: 2 }, write)
  assert.equal(one.ok, true)
  assert.equal(two.ok, true)
  assert.deepEqual(accepted.map((item) => item.revision), [4, 5])
  assert.equal(guard.currentRevision(), 6)
  assert.equal(guard.isConflicted(), false)
  const wrongSession = await guard.save('lesson-b', { page: 3 }, write)
  assert.equal(wrongSession.ok, false)
  assert.equal(accepted.length, 2)
})

test('revision guard stops saving after another teacher tab changes the stage', async () => {
  const guard = teachingStageRevision.createTeachingStageRevisionGuard()
  guard.hydrate({ id: 'lesson', revision: 3 })
  const revisions = []
  const write = async (_id, _stage, revision) => {
    revisions.push(revision)
    return { ok: false, conflict: true, error: 'Stale stage revision' }
  }
  const conflict = await guard.save('lesson', { page: 8 }, write)
  assert.equal(conflict.ok, false)
  assert.equal(conflict.conflict, true)
  assert.equal(guard.isConflicted(), true)
  const prevented = await guard.save('lesson', { page: 9 }, write)
  assert.equal(prevented.ok, false)
  assert.equal(prevented.conflict, true)
  assert.deepEqual(revisions, [3])
  guard.hydrate({ id: 'next-lesson', revision: 0 })
  assert.equal(guard.isConflicted(), false)
})

test('in-person classroom uses guarded stage writes and cannot end on revision conflicts', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/teachingApi.js', import.meta.url), 'utf8')
  assert.match(api, /expected_revision: expectedRevision/)
  assert.match(api, /payload\?\.code === 'stale_stage_revision'/)
  assert.match(live, /stageRevisionGuard\.hydrate\(activeSession\.session\)/)
  assert.match(live, /stageRevisionGuard\.save\(sessionId, stage, patchTeachingStage\)/)
  assert.match(live, /saveStageWithRevision\(liveSessionId, \{/)
  assert.match(live, /saveStageWithRevision\(realSessionId, \{/)
  assert.match(live, /if \(stageRevisionGuard\.isConflicted\(\)\)/)
  assert.match(live, /Another tab or device updated this lesson/)
})

test('annotation revision guard uses independent versions for each teaching surface', async () => {
  const guard = annotationRevision.createAnnotationRevisionGuard()
  assert.equal(guard.hydrate('session-a', [
    { target_key: 'resource:file-a:1', revision: 3, strokes: [{ id: 'old' }] },
    { target_key: 'whiteboard:board-a', revision: 6, strokes: [] },
  ]), true)
  const accepted = []
  const persist = async (id, target, revision) => {
    accepted.push({ id, key: annotationRevision.annotationTargetKey(target), revision })
    return { ok: true, annotation: { revision: revision + 1 } }
  }
  const resource = { kind: 'resource', resourceId: 'file-a', page: 1, strokes: [{ id: 'new' }] }
  const board = { kind: 'whiteboard', boardId: 'board-a', strokes: [{ id: 'board' }] }
  assert.equal((await guard.save('session-a', resource, persist)).ok, true)
  assert.equal((await guard.save('session-a', board, persist)).ok, true)
  assert.equal((await guard.save('session-a', resource, persist)).ok, true)
  // The third save contains exactly the same resource strokes; it must
  // not make a redundant PUT or consume another server revision.
  assert.deepEqual(accepted.map((item) => item.revision), [3, 6])
  assert.deepEqual(guard.snapshot(), {
    'resource:file-a:1': 4,
    'whiteboard:board-a': 7,
  })
  assert.equal((await guard.save('wrong-session', resource, persist)).ok, false)
  assert.equal(accepted.length, 2)
})

test('annotation conflicts stop later ink writes rather than overwriting the server', async () => {
  const guard = annotationRevision.createAnnotationRevisionGuard()
  guard.hydrate('lesson', [])
  let writeCount = 0
  const persist = async () => {
    writeCount += 1
    return { ok: false, conflict: true, error: 'Stale annotation revision' }
  }
  const target = { kind: 'whiteboard', boardId: 'whiteboard-x', strokes: [{ id: 'local-ink' }] }
  assert.equal((await guard.save('lesson', target, persist)).conflict, true)
  assert.equal(guard.isConflicted(), true)
  assert.equal((await guard.save('lesson', target, persist)).conflict, true)
  assert.equal(writeCount, 1)
})

test('checkpoint recovery refuses an annotation version mismatch before autosave', () => {
  const guard = annotationRevision.createAnnotationRevisionGuard()
  guard.hydrate('lesson', [
    { target_key: 'whiteboard:board-x', revision: 5, strokes: [{ id: 'server' }] },
  ])
  assert.equal(guard.canRecover({
    annotations: { 'whiteboard:board-x': [{ id: 'draft' }] },
    annotationRevisions: { 'whiteboard:board-x': 4 },
  }), false)
  assert.equal(guard.canRecover({
    annotations: { 'whiteboard:board-x': [{ id: 'draft' }] },
    annotationRevisions: { 'whiteboard:board-x': 5 },
  }), true)
  assert.equal(guard.canRecover({
    annotations: { 'whiteboard:board-x': [{ id: 'draft' }] },
  }), false)
  assert.equal(guard.canRecover({
    annotations: { 'whiteboard:board-x': [{ id: 'server' }] },
  }), true)
})

test('live teacher sends annotation revisions, blocks conflicting saves and keeps local draft', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/teachingApi.js', import.meta.url), 'utf8')
  assert.match(api, /expected_revision: expectedRevision/)
  assert.match(api, /stale_annotation_revision/)
  assert.match(live, /annotationRevisionGuard\.hydrate\(realSessionId, serverAnnotations\.annotations\)/)
  assert.match(live, /annotationRevisionGuard\.recoveryPlan\(checkpoint\)/)
  assert.match(live, /recoveryPlan\.conflictedKeys\.length/)
  assert.match(live, /annotationRevisionGuard\.save\(sessionId, target, saveServerAnnotations\)/)
  assert.match(live, /saveAnnotationsWithRevision\(liveSessionId, target\)/)
  assert.match(live, /annotationRevisions: annotationRevisionGuard\.snapshot\(\)/)
  assert.match(live, /annotationRevisionGuard\.isConflicted\(\)/)
  assert.match(live, /Handwriting changed in another tab or device/)
})

test('conflict recovery copies preserve separate tabs and filter by teacher/class/session', () => {
  const common = {
    classId: 'class-42',
    sessionId: 'session-42',
    userId: 'teacher-1',
    capturedAt: '2026-10-18T13:00:00.000Z',
  }
  const original = {
    ...common,
    draft: { liveSessionId: 'session-42', annotations: {
      'whiteboard:board-a': [{ id: 'stroke-from-tab-a' }],
    }, resources: [], boards: [{ id: 'board-a', name: 'Board A' }] },
  }
  const changed = {
    ...common,
    capturedAt: '2026-10-18T13:01:00.000Z',
    draft: { liveSessionId: 'session-42', annotations: {
      'whiteboard:board-b': [{ id: 'stroke-from-tab-b' }],
    }, resources: [], boards: [{ id: 'board-b', name: 'Board B' }] },
  }
  assert.equal(teachingConflictRecovery.saveTeachingRecoveryCopy(original, { tabId: 'tab-a' }).ok, true)
  assert.equal(teachingConflictRecovery.saveTeachingRecoveryCopy(changed, { tabId: 'tab-b' }).ok, true)
  const copies = teachingConflictRecovery.listTeachingRecoveryCopies(common)
  assert.equal(copies.length, 2)
  assert.equal(copies[0].draft.annotations['whiteboard:board-b'][0].id, 'stroke-from-tab-b')
  assert.equal(copies[1].draft.annotations['whiteboard:board-a'][0].id, 'stroke-from-tab-a')
  assert.equal(teachingConflictRecovery.listTeachingRecoveryCopies({ ...common, userId: 'student' }).length, 0)
  assert.equal(teachingConflictRecovery.listTeachingRecoveryCopies({ ...common, classId: 'other' }).length, 0)
  assert.equal(teachingConflictRecovery.listTeachingRecoveryCopies({ ...common, sessionId: 'another-session' }).length, 0)
})

test('conflict recovery snapshots are lesson-specific and retain ink and revision baselines', () => {
  assert.equal(teachingConflictRecovery.buildTeachingRecoveryCopy({
    classId: 'class-1', sessionId: 'session-1', userId: 'teacher',
    draft: { liveSessionId: 'another-session' },
  }), null)
  const copy = teachingConflictRecovery.buildTeachingRecoveryCopy({
    classId: 'class-1', sessionId: 'session-1', userId: 'teacher',
    reason: 'annotation-save-conflict', capturedAt: '2026-10-18T13:02:00.000Z',
    draft: {
      liveSessionId: 'session-1',
      annotations: {
        'resource:abc:2': [{ id: 'first' }, { id: 'second' }],
        'whiteboard:board-1': [{ id: 'third' }],
      },
      annotationRevisions: { 'resource:abc:2': 4 },
      resources: [{ id: 'abc', name: 'Slides' }],
      boards: [{ id: 'board-1', name: 'Worked example' }],
    },
  })
  const summary = teachingConflictRecovery.summarizeTeachingRecoveryCopy(copy)
  assert.equal(copy.draft.annotationRevisions['resource:abc:2'], 4)
  assert.equal(copy.reason, 'annotation-save-conflict')
  assert.equal(summary.strokeCount, 3)
  assert.deepEqual(summary.targets, [
    { label: 'Slides · page 2', strokes: 2 },
    { label: 'Worked example', strokes: 1 },
  ])
  assert.equal(teachingConflictRecovery.teachingRecoveryFilename(copy),
    'kakshya-unsaved-teaching-20261018130200.json')
  assert.equal(teachingConflictRecovery.listTeachingRecoveryCopies({
    classId: 'class-1', sessionId: 'session-1', userId: 'teacher',
  }).length, 0)
})

test('classroom archives conflicted drafts separately instead of replacing shared recovery checkpoints', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const panel = readFileSync(new URL('../src/components/TeachingConflictRecoveryPanel.jsx', import.meta.url), 'utf8')
  assert.match(live, /preserveLocalConflictCopy\('annotation-save-conflict', sessionId\)/)
  assert.match(live, /preserveLocalConflictCopy\('stage-save-conflict', sessionId\)/)
  assert.match(live, /preserveLocalConflictCopy\('checkpoint-revision-conflict', realSessionId, checkpoint\)/)
  assert.match(live, /saveTeachingRecoveryCopy\(\{[\s\S]*?reason: 'conflict-page-exit'/)
  assert.match(live, /<TeachingConflictRecoveryPanel/)
  assert.match(live, /downloadTeachingRecoveryCopy\(copy\)/)
  assert.match(panel, /Download recovery copy/)
  assert.match(panel, /This is not the authoritative Class Memory/)
})

test('a checkpoint with identical strokes is safe even if the acknowledged revision was older', () => {
  const guard = annotationRevision.createAnnotationRevisionGuard()
  guard.hydrate('lesson', [{
    target_key: 'whiteboard:board-a', revision: 9,
    strokes: [{ id: 'same-stroke' }],
  }, {
    target_key: 'resource:pdf-a:4', revision: 3,
    strokes: [{ id: 'server-only' }],
  }])
  const checkpoint = {
    annotations: {
      'whiteboard:board-a': [{ id: 'same-stroke' }],
      'pdf-a:4': [{ id: 'server-only' }],
    },
    annotationRevisions: {
      'whiteboard:board-a': 8,
      'resource:pdf-a:4': 2,
    },
  }
  assert.equal(guard.canRecover(checkpoint), true)
  assert.deepEqual(guard.recoveryPlan(checkpoint), { pendingKeys: [], conflictedKeys: [] })
})

test('recovery replays only unpublished marks, not Django documents that were already saved', () => {
  const guard = annotationRevision.createAnnotationRevisionGuard()
  guard.hydrate('lesson', [{
    target_key: 'resource:pdf-a:1', revision: 2,
    strokes: [{ id: 'already-in-django' }],
  }, {
    target_key: 'whiteboard:board-b', revision: 4,
    strokes: [{ id: 'newer-from-another-tab' }],
  }])
  const plan = guard.recoveryPlan({
    annotations: {
      'pdf-a:1': [{ id: 'already-in-django' }],
      'pdf-a:2': [{ id: 'pending-local-mark' }],
      'whiteboard:board-b': [{ id: 'old-mark' }],
    },
    annotationRevisions: {
      'resource:pdf-a:1': 1,
      'resource:pdf-a:2': 0,
      'whiteboard:board-b': 3,
    },
  })
  assert.deepEqual(plan.pendingKeys, ['pdf-a:2'])
  assert.deepEqual(plan.conflictedKeys, ['whiteboard:board-b'])
})

test('recovery failures distinguish a Django connection problem from a checkpoint mismatch', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /setRestoreIssue\('checkpoint-conflict'\)/)
  assert.match(live, /setRestoreIssue\('server'\)/)
  assert.match(live, /Django is available, but this browser has older unsaved teaching changes/)
  assert.match(live, /Open saved Django lesson \(keep recovery copy\)/)
  assert.match(live, /skipRecoveryCheckpoint\s*\?\s*null/)
  assert.match(live, /stageRevision: stageRevisionGuard\.currentRevision\(\)/)
  assert.match(live, /recoveryPlan\.pendingKeys\.map/)
  assert.match(live, /checkpointAnnotationTargets\(safeCheckpoint\)/)
  assert.match(live, /preserveLocalConflictCopy\('checkpoint-stage-superseded'/)
})

test('whiteboard backgrounds expose safe presets with accessible dark surfaces', () => {
  const expected = ['grid', 'white', 'ruled', 'dots', 'cream', 'dark', 'green']
  assert.deepEqual(whiteboardBackgrounds.WHITEBOARD_BACKGROUNDS.map((preset) => preset.id), expected)
  assert.equal(whiteboardBackgrounds.normalizeWhiteboardBackground('arbitrary-css'), 'grid')
  assert.equal(whiteboardBackgrounds.whiteboardBackgroundStyle('dark').backgroundColor, '#131a2b')
  assert.equal(whiteboardBackgrounds.whiteboardBackgroundStyle('green').backgroundColor, '#164b3b')
  assert.equal(whiteboardBackgrounds.whiteboardBackgroundStyle('grid').backgroundSize, '30px 30px')
  assert.equal(whiteboardBackgrounds.isDarkWhiteboardBackground('dark'), true)
  assert.equal(whiteboardBackgrounds.isDarkWhiteboardBackground('cream'), false)
  assert.ok(annotationStyles.PEN_COLORS.some((color) => color.value === '#FFFFFF'))
})

test('live whiteboard uses a full-stage surface instead of 16:9 or fixed 900px paper', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  // Search by function boundaries instead of literal LF separators: Git on
  // Windows can check out this JSX file with CRLF line endings.
  function whiteboardDefinition(source) {
    const start = source.indexOf('function WhiteboardStage(')
    const end = source.indexOf('function LinkStage(', start + 1)
    return start >= 0 && end > start ? source.slice(start, end) : null
  }
  const board = whiteboardDefinition(live)
  assert.ok(board, 'WhiteboardStage definition is present')
  const windowsBoard = whiteboardDefinition(live.replace(/\r?\n/g, '\r\n'))
  assert.ok(windowsBoard, 'WhiteboardStage must also be locatable with Windows CRLF line endings')
  assert.match(windowsBoard, /h-full min-h-0 w-full flex-1 overflow-hidden/)
  assert.match(board, /h-full min-h-0 w-full flex-1 overflow-hidden/)
  assert.match(board, /whiteboardBackgroundStyle\(backgroundStyle\)/)
  assert.doesNotMatch(board, /aspect-\[16\/9\]|max-w-\[900px\]|150dvh/)
  assert.match(live, /mode === 'whiteboard'\s*\? 'overflow-hidden p-0 '/)
  assert.match(live, /mode === 'whiteboard'\s*\? 'h-full min-h-0 items-stretch'/)
  assert.match(live, /mode === 'whiteboard' \? activeBoardId/)
  const picker = readFileSync(new URL('../src/components/WhiteboardBackgroundPicker.jsx', import.meta.url), 'utf8')
  assert.match(live, /<WhiteboardBackgroundPicker/)
  assert.match(picker, /aria-label="Whiteboard background"/)
  assert.match(picker, /aria-pressed=\{selected === preset\.id\}/)
  assert.match(live, /onBoardBackgroundChange=\{changeWhiteboardBackground\}/)
})

test('whiteboard background is versioned on the API and preserved in server Class Memory', () => {
  const api = readFileSync(new URL('../src/lib/teachingApi.js', import.meta.url), 'utf8')
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const memoryCanvas = readFileSync(new URL('../src/components/ClassMemoryCanvas.jsx', import.meta.url), 'utf8')
  assert.match(api, /export async function updateServerWhiteboardBackground\(/)
  assert.match(api, /background_style: backgroundStyle, expected_revision: expectedRevision/)
  assert.match(api, /backgroundStyle: board\.background_style \|\| 'grid'/)
  assert.match(api, /backgroundRevision: Number\(board\.background_revision \|\| 0\)/)
  assert.match(live, /updateServerWhiteboardBackground\(/)
  assert.match(live, /backgroundRevision: result\.board\.backgroundRevision/)
  assert.match(memoryCanvas, /whiteboardBackgroundStyle\(board\?\.backgroundStyle \|\| board\?\.background_style\)/)
})

test('server Class Memory preserves ink from each visit rather than final page state', () => {
  const raw = {
    id: 'memory-capture-1',
    session_id: 'lesson-1',
    classroom_id: 'class-1',
    title: 'Teaching fractions',
    snapshot: {
      started_at: '2026-10-18T10:00:00Z',
      ended_at: '2026-10-18T10:25:00Z',
      teaching_mode: 'classroom',
      trace: [
        {
          id: 'm1', client_key: 'first-board', kind: 'whiteboard',
          created_at: '2026-10-18T10:02:00Z',
          strokes_snapshot: [{ id: 'early-example' }],
          background_style_snapshot: 'white',
          whiteboard: { id: 'board-a', name: 'Problems' },
        },
        {
          id: 'm2', client_key: 'slide-one', kind: 'resource',
          created_at: '2026-10-18T10:05:10Z',
          strokes_snapshot: [],
          resource: { id: 'resource-a', name: 'Notes', kind: 'pdf', position: 1 },
        },
        {
          id: 'm3', client_key: 'second-board', kind: 'whiteboard',
          created_at: '2026-10-18T10:17:04Z',
          strokes_snapshot: [{ id: 'early-example' }, { id: 'later-example' }],
          background_style_snapshot: 'green',
          whiteboard: { id: 'board-a', name: 'Problems' },
        },
      ],
      annotations: [
        { target_key: 'whiteboard:board-a', strokes: [{ id: 'final-page-ink' }] },
        { target_key: 'resource:resource-a:1', strokes: [{ id: 'late-slide-mark' }] },
      ],
      whiteboards: [
        { id: 'board-a', name: 'Problems', background_style: 'dark' },
      ],
    },
  }
  const memory = teachingApi.normalizeServerMemory(raw)
  assert.deepEqual(memory.teachingTrace.map((entry) => entry.atSeconds), [120, 310, 1024])
  assert.deepEqual(memory.teachingTrace.map((entry) => entry.captureStatus), ['moment', 'moment', 'moment'])
  assert.deepEqual(memory.teachingTrace.map((entry) => entry.strokes.map((stroke) => stroke.id)), [
    ['early-example'], [], ['early-example', 'later-example'],
  ])
  assert.deepEqual(memory.teachingTrace.filter((entry) => entry.kind === 'whiteboard')
    .map((entry) => entry.backgroundStyle), ['white', 'green'])
  assert.deepEqual(memory.resourceArtifacts[0].strokes, [])
  assert.equal(memory.whiteboards[0].backgroundStyle, 'dark')
  assert.equal(memoryPresentation.memoryMomentTimeLabel(memory.teachingTrace[1]), '05:10')
  assert.equal(memoryPresentation.memoryMomentCaptureLabel(memory.teachingTrace[1]), 'Captured during this visit')
})

test('old saved lessons display their final ink without falsely claiming exact moment capture', () => {
  const memory = teachingApi.normalizeServerMemory({
    id: 'memory-old',
    snapshot: {
      started_at: '2026-10-18T10:00:00Z',
      trace: [{
        kind: 'whiteboard',
        whiteboard: { id: 'board-legacy', name: 'Old board' },
        created_at: null,
      }],
      annotations: [
        { target_key: 'whiteboard:board-legacy', strokes: [{ id: 'final-only' }] },
      ],
      whiteboards: [{ id: 'board-legacy', background_style: 'cream' }],
    },
  })
  const entry = memory.teachingTrace[0]
  assert.equal(entry.atSeconds, null)
  assert.equal(entry.captureStatus, 'legacy-final')
  assert.deepEqual(entry.strokes, [{ id: 'final-only' }])
  assert.equal(entry.backgroundStyle, 'cream')
  assert.equal(memoryPresentation.memoryMomentTimeLabel(entry), '')
  assert.match(memoryPresentation.memoryMomentCaptureLabel(entry), /final saved annotations/)
})

test('teaching moment fidelity is recorded in Django-backed session and Class Memory views', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const memory = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /strokes: Array\.isArray\(moment\.strokes_snapshot\)/)
  assert.match(live, /teachingMomentSeconds\(/)
  const shared = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const navigation = readFileSync(new URL('../src/lib/studentStudyNavigation.js', import.meta.url), 'utf8')
  assert.match(navigation, /memoryMomentTimeLabel\(entry\)/)
  assert.match(shared, /memoryMomentCaptureLabel\(selectedMoment\.entry\)/)
  assert.match(shared, /backgroundStyle: selectedMoment\?\.entry\.backgroundStyle/)
  assert.match(memory, /<StudentClassMemoryView/)
})

test('navigating away flushes pending annotations before next moment capture', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /const previousInkTargetRef = useRef\(null\)/)
  assert.match(live, /previous\.key !== currentAnnotationKey/)
  assert.match(live, /saveAnnotationsWithRevision\(liveSessionId, departingTarget\)/)
  assert.match(live, /previousInkTargetRef\.current = target/)
  assert.match(live, /Navigation cancels the ordinary 320ms ink debounce/)
})

test('cross-class lesson destinations include only other active teacher classes', () => {
  const payload = [
    { id: 'source', name: 'Original', membership_role: 'teacher', operational_status: 'active' },
    { id: 'batch-b', name: 'Second batch', membership_role: 'teacher', operational_status: 'active' },
    { id: 'batch-c', name: 'Other subject', membership_role: 'teacher', operational_status: 'active' },
    { id: 'student', name: 'Student class', membership_role: 'student', operational_status: 'active' },
    { id: 'archived', name: 'Archive', membership_role: 'teacher', operational_status: 'archived' },
    { id: 'paused', name: 'Paused', membership_role: 'teacher', operational_status: 'suspended' },
  ]
  assert.deepEqual(lessonReuseApi.eligibleReuseDestinations(payload, 'source'), [
    { id: 'batch-b', name: 'Second batch' },
    { id: 'batch-c', name: 'Other subject' },
  ])
  assert.deepEqual(lessonReuseApi.eligibleReuseDestinations({}, 'source'), [])
})

test('cross-class lesson reuse requires an explicit destination and only transfers material IDs', () => {
  const api = readFileSync(new URL('../src/lib/lessonReuseApi.js', import.meta.url), 'utf8')
  const ui = readFileSync(new URL('../src/components/ReuseLessonAcrossClasses.jsx', import.meta.url), 'utf8')
  const memory = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  assert.match(api, /reuse-memory\/.*memoryId/)
  assert.match(api, /shareWithStudents \? 'class-visible' : 'teacher-private'/)
  assert.match(api, /await hydrateClassResources\(targetClassId\)/)
  assert.match(api, /resourceIds: payload\.resource_ids/)
  assert.doesNotMatch(api, /strokes:|whiteboards:|teachingTrace:|annotations:/)
  assert.match(ui, /Make copied materials visible to students/)
  assert.match(ui, /checked=\{share\}/)
  assert.match(ui, /navigate\('\/classes\/'.*targetId.*'\/start'/)
  assert.match(ui, /state: \{ lessonReuse: result\.lessonReuse \}/)
  assert.match(memory, /<ReuseLessonAcrossClasses sourceClassId=\{classId\} memoryId=\{memory\.id\}/)
  assert.match(memory, /memory\.serverBacked \? \(/)
})

test('acknowledged handwriting does not resend identical document or consume another revision', async () => {
  const guard = annotationRevision.createAnnotationRevisionGuard()
  assert.equal(guard.hydrate('lesson', [{
    target_key: 'resource:deck-a:2', revision: 8, strokes: [{ id: 'saved-stroke' }],
    }, {
    target_key: 'whiteboard:board-a', revision: 2, strokes: [],
  }]), true)
  let calls = 0
  const persist = async (_id, _target, revision) => {
    calls += 1
    return { ok: true, annotation: { revision: revision + 1 } }
  }
  const saved = {
    kind: 'resource', resourceId: 'deck-a', page: 2,
    strokes: [{ id: 'saved-stroke' }],
  }
  const result = await guard.save('lesson', saved, persist)
  assert.equal(result.ok, true)
  assert.equal(result.unchanged, true)
  assert.equal(calls, 0)
  assert.equal(guard.snapshot()['resource:deck-a:2'], 8)
  assert.equal((await guard.save('lesson',
    { kind: 'whiteboard', boardId: 'board-a', strokes: [] }, persist)).unchanged, true)
  assert.equal(calls, 0)
  assert.equal(guard.hasUnsavedAnnotations({
    'deck-a:2': [{ id: 'saved-stroke' }], 'whiteboard:board-a': [],
  }), false)

  const changed = await guard.save('lesson',
    { ...saved, strokes: [{ id: 'new-stroke' }] }, persist)
  assert.equal(changed.ok, true)
  assert.equal(changed.unchanged, undefined)
  assert.equal(calls, 1)
  assert.equal(guard.snapshot()['resource:deck-a:2'], 9)
  assert.equal(guard.hasUnsavedAnnotations({ 'deck-a:2': [{ id: 'unsaved' }] }), true)
  assert.equal(guard.hasUnsavedAnnotations({ 'deck-a:2': [{ id: 'new-stroke' }] }), false)
})

test('manual in-person save retry is serialized, ordered and recoverable after a network failure', async () => {
  const queue = asyncWriteQueue.createAsyncWriteQueue()
  const order = []
  let failInk = true
  const request = {
    sessionId: 'lesson-1', queue, moments: [{ clientKey: 'moment-1' }],
    annotationTargets: [{ kind: 'whiteboard', boardId: 'board-1', strokes: [{ id: 'ink' }] }],
    stage: { mode: 'whiteboard', board: { id: 'board-1' } },
    appendMoment: async (_id, moment) => {
      order.push('moment:' + moment.clientKey)
      return { ok: true }
    },
    saveAnnotation: async () => {
      order.push('ink')
      return failInk ? { ok: false, error: 'Network unavailable' } : { ok: true }
    },
    saveStage: async () => { order.push('stage'); return { ok: true } },
    isConflicted: () => false,
  }
  const first = await teachingSaveRetry.retryTeachingSaves(request)
  assert.equal(first.ok, false)
  assert.equal(first.phase, 'handwriting')
  assert.equal(first.error, 'Network unavailable')
  assert.deepEqual(order, ['moment:moment-1', 'ink'])
  failInk = false
  const second = await teachingSaveRetry.retryTeachingSaves(request)
  assert.equal(second.ok, true)
  assert.deepEqual(order, ['moment:moment-1', 'ink',
    'moment:moment-1', 'ink', 'stage'])
})

test('manual retry never writes after a real revision conflict', async () => {
  const queue = asyncWriteQueue.createAsyncWriteQueue()
  let calls = 0
  let conflicted = false
  const args = {
    sessionId: 'lesson-a', queue, moments: [{ clientKey: 'm-1' }],
    annotationTargets: [{ kind: 'whiteboard', boardId: 'board-a', strokes: [{ id: 'ink' }] }],
    stage: { mode: 'whiteboard' },
    appendMoment: async () => { calls++; return { ok: true } },
    saveAnnotation: async () => { calls++; conflicted = true; return { ok: false, conflict: true, error: 'Stale ink' } },
    saveStage: async () => { calls++; return { ok: true } },
    isConflicted: () => conflicted,
  }
  const result = await teachingSaveRetry.retryTeachingSaves(args)
  assert.equal(result.ok, false)
  assert.equal(result.conflict, true)
  assert.equal(result.error, 'Stale ink')
  assert.equal(calls, 2)
  const again = await teachingSaveRetry.retryTeachingSaves(args)
  assert.equal(again.conflict, true)
  assert.equal(calls, 2)
})

test('in-person classroom presents an actionable save retry without hiding existing conflicts', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /async function retryClassroomSaves\(\)/)
  assert.match(live, /retryTeachingSaves\(\{/)
  assert.match(live, /onClick=\{retryClassroomSaves\}/)
  assert.match(live, /!stageConflict && !annotationConflict/)
  assert.match(live, /Retry saves/)
  assert.match(live, /retrySavingRef\.current/)
  assert.match(live, /stageAckRevisionRef\.current === saveRevisionRef\.current/)
  assert.match(live, /hasUnsavedAnnotations\(latestDraftRef\.current\?\.annotations \|\| \{\}\)/)
})


test('refresh bootstrap loads authenticated class data concurrently and splits heavy routes', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const classesApi = readFileSync(new URL('../src/lib/classroomsApi.js', import.meta.url), 'utf8')
  assert.match(app, /const LiveTeachingPage = lazy\(\(\) => import\('\.\/pages\/LiveTeachingPage'\)\)/)
  assert.match(app, /const ClassMemoryPage = lazy\(\(\) => import\('\.\/pages\/ClassMemoryPage'\)\)/)
  assert.match(app, /<Suspense fallback=\{<LoadingWorkspace \/>\}>/)
  assert.match(app, /requestKakshya\('\/api\/classes\/', \{ timeoutMs: 15000 \}\)\.catch\(/)
  assert.match(app, /response: \{ ok: false, status: 0 \}/)
  assert.match(app, /void refreshClassroomDirectory\(/)
  assert.doesNotMatch(app, /hydrateClassrooms\(classesRequest\)/)
  assert.match(classesApi, /hydrateClassrooms\(prefetchedRequest = null\)/)
  assert.match(classesApi, /prefetchedRequest \|\| requestKakshya\('\/api\/classes\/', \{ timeoutMs: 15000 \}\)/)
})


test('focused student study navigation preserves pages, whiteboards and visit order', () => {
  const memory = {
    teachingTrace: [
      { id: 'm1', kind: 'resource', resourceId: 'pdf-a', resourceName: 'Handout.pdf', page: 1, atSeconds: 20 },
      { id: 'm2', kind: 'whiteboard', boardId: 'board-one', boardName: 'Whiteboard 1', atSeconds: 75 },
      { id: 'm3', kind: 'resource', resourceId: 'slides-b', resourceName: 'Deck.pptx', resourceKind: 'slides', page: 4, atSeconds: 105 },
      { id: 'm4', kind: 'whiteboard', boardId: 'board-one', boardName: 'Whiteboard 1', atSeconds: 180 },
      { id: 'hidden', kind: 'screen' },
    ],
    resourceArtifacts: [
      { momentId: 'm1', resourceId: 'pdf-a', page: 1, strokes: [] },
      { momentId: 'm3', resourceId: 'slides-b', page: 4, strokes: [{ id: 'a' }] },
    ],
  }
  const pages = [{ page: 1, strokes: [] }, { page: 2, strokes: [{ id: 'ink' }] }]
  const result = studentStudyNavigation.buildClassStudyNavigation(memory, 'pdf-a', pages)
  assert.deepEqual(result.pages.map((x) => x.key), ['page:1', 'page:2'])
  assert.equal(result.pages[1].annotated, true)
  assert.deepEqual(result.boards.map((x) => x.key), ['board:board-one'])
  assert.deepEqual(result.moments.map((x) => x.key), ['moment:0', 'moment:1', 'moment:2', 'moment:3'])
  assert.equal(result.moments[1].time, '01:15')
  assert.equal(result.moments[2].label, 'Slide 4')
  assert.deepEqual(studentStudyNavigation.studyNavigationSequence('page:1', result), result.pages)
  assert.deepEqual(studentStudyNavigation.studyNavigationSequence('board:board-one', result), result.boards)
  assert.deepEqual(studentStudyNavigation.studyNavigationSequence('moment:2', result), result.moments)
  assert.equal(studentStudyNavigation.findStudyMomentArtifact(memory, memory.teachingTrace[2]).momentId, 'm3')
  assert.equal(studentStudyNavigation.findStudyMomentArtifact(memory, memory.teachingTrace[1]), null)
})

test('student study workspace puts focused viewer and study navigation in one layout', () => {
  const page = readFileSync(new URL('../src/pages/StudentResourcePage.jsx', import.meta.url), 'utf8')
  const workspace = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const shell = readFileSync(new URL('../src/components/WorkspaceShell.jsx', import.meta.url), 'utf8')
  assert.match(page, /<StudentStudyWorkspace/)
  assert.match(page, /subscribeToClassMemories/)
  assert.match(page, /requestedBoard/)
  assert.match(page, /requestedMoment/)
  assert.match(workspace, /aria-label="Study navigation"/)
  assert.match(workspace, /Class flow/)
  assert.match(workspace, /Chronological class flow/)
  assert.match(workspace, /isBoard \? NotebookTabs/)
  assert.match(workspace, /Jump to a teaching moment/)
  assert.match(workspace, /h-\[100dvh\]/)
  assert.match(workspace, /overflow-hidden/)
  assert.match(workspace, /ref=\{viewerRef\}/)
  assert.match(workspace, /onDocumentPageCount/)
  assert.match(workspace, /hideSidebar hideTopbar>/)
  assert.match(workspace, /mainLabel=\{fullMemoryMode \? 'Class Memory reader' : 'Resource viewer'\}/)
  assert.match(workspace, /mainTabIndex=\{fullMemoryMode \? 0 : -1\}/)
  assert.match(shell, /<main id=\{contentId\} aria-label=\{mainLabel\} tabIndex=\{mainTabIndex\}/)
  assert.doesNotMatch(workspace, /Hide saved teacher writing|Show saved teacher writing/)
  assert.match(workspace, /onClick=\{\(\) => setFocused/)
  assert.match(shell, /!hideSidebar \? <WorkspaceSidebar/)
})


test('class replay opens the real chronological moment and respects page/board deep links', () => {
  const trace = [
    { id: 'm1', kind: 'resource', resourceId: 'a', page: 1, atSeconds: 0 },
    { id: 'm2', kind: 'whiteboard', boardId: 'w1', atSeconds: 20 },
    { id: 'm3', kind: 'resource', resourceId: 'a', page: 1, atSeconds: 30 },
    { id: 'm4', kind: 'resource', resourceId: 'b', page: 9, atSeconds: 50 },
  ]
  const nav = studentStudyNavigation.buildClassStudyNavigation(
    { teachingTrace: trace }, 'a', [{ page: 1, strokes: [] }],
  )
  const target = studentStudyNavigation.resolveClassReplayTarget
  assert.equal(target(nav, { resourceId: 'a' }), 'moment:0')
  assert.equal(target(nav, { resourceId: 'a', page: 1 }), 'moment:2')
  assert.equal(target(nav, { resourceId: 'a', momentIndex: 0 }), 'moment:0')
  assert.equal(target(nav, { resourceId: 'a', momentIndex: 3 }), 'moment:3')
  assert.equal(target(nav, { resourceId: 'a', momentIndex: 44 }), 'moment:0')
  assert.equal(target(nav, { resourceId: 'a', boardId: 'w1' }), 'moment:1')
  assert.equal(target({ pages: [{ key: 'page:1' }], moments: [] }, {}), 'page:1')
})


test('PPTX type scales with slide geometry instead of overflowing fixed-pixel boxes', () => {
  const pptxLayout = readFileSync(new URL('../src/lib/pptxSlideLayout.js', import.meta.url), 'utf8')
  const docSurface = readFileSync(new URL('../src/components/ResourceDocumentSurface.jsx', import.meta.url), 'utf8')
  const canvas = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  assert.match(pptxLayout, /PPTX_LAYOUT_REFERENCE_WIDTH = 960/)
  assert.match(pptxLayout, /return .*\+ 'cqw'/)
  assert.match(docSurface, /containerType: 'inline-size'/)
  assert.match(docSurface, /fontSize: 'calc\(var\(--pptx-text-fit, 1\) \* ' \+ pptxTextSizeCqw\(element\.fontSize\)/)
  assert.doesNotMatch(docSurface, /fontSize: Math\.max\(Number\(element\.fontSize/)
  assert.match(canvas, /contentWidth=\{workspaceContentWidth\}/)
})

test('student Focus mode gives more space to the lesson with an always-available exit', () => {
  const workspace = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(workspace, /\{!focused \? <header/)
  assert.match(workspace, /aria-label="Exit focused study view"/)
  assert.match(workspace, /onClick=\{\(\) => setFocused\(false\)\}/)
  assert.match(workspace, /ref=\{viewerRef\}/)
})


test('student reader supports page-fit and width-fit without altering ink coordinates', () => {
  assert.equal(studyViewerSizing.studyFitWidthZoom(1600, 800), 197)
  assert.equal(studyViewerSizing.studyFitWidthZoom(640, 800), 100)
  assert.equal(studyViewerSizing.studyFitWidthZoom(3600, 600), 300)
  const workspace = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(workspace, /aria-label="Fit entire material to viewer"/)
  assert.match(workspace, /aria-label="Fit material to viewer width"/)
  assert.match(workspace, /studyFitWidthZoom\(viewerSize\.width, fitWidth, 800\)/)
})


test('study reader fits the full slide by default with opt-in Width reading', () => {
  const workspace = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const surface = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  const stage = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(workspace, /const \[fitMode, setFitMode\] = useState\('page'\)/)
  assert.match(workspace, /fitMode === 'width'\s*\? studyFitWidthZoom\(viewerSize\.width, fitWidth, 800\)/)
  assert.match(workspace, /onClick=\{\(\) => \{ setZoom\(100\); setFitMode\('page'\) \}\}/)
  assert.match(workspace, /onClick=\{\(\) => setFitMode\('width'\)\}/)
  assert.match(workspace, /fitMode === 'page' \? 'Fit lesson'/)
  assert.match(workspace, /Reading options · ' \+ effectiveZoom \+ '%'/)
  assert.match(workspace, /stableReaderBounds=\{materialBounds\}/)
  assert.match(surface, /readerBounds=\{readerBounds\}/)
  assert.match(stage, /readerCrop = false/)
  assert.match(stage, /readerScale = null/)
  assert.match(stage, /visibleViewport\.zoom \* \(readerScale \|\| \(readerCrop \? 1\.1 : 1\)\)/)
  assert.match(stage, /\{overlay\}/)
})


test('study canvas crop must not hide teacher ink drawn near any stage boundary', () => {
  const guard = studyViewerSizing.canCropSavedPresentationInk
  assert.equal(guard([{ points: [{ x: 500, y: 500 }] }]), true)
  assert.equal(guard([{ points: [{ x: 10, y: 500 }] }]), false)
  assert.equal(guard([{ points: [{ x: 990, y: 500 }] }]), false)
  assert.equal(guard([{ points: [{ x: 500, y: 10 }] }]), false)
  assert.equal(guard([{ points: [{ x: 500, y: 990 }] }]), false)
  assert.equal(guard([], 1.1), true)
})


test('Page fit keeps complete teaching stage inside the visible student viewer', () => {
  const fit = studyViewerSizing.studyFitPageWidth
  // Wide screen: page stays within the available height, with safe letterbox.
  assert.equal(Math.round(fit(1300, 500, 16 / 9)), 839)
  // Tall view: width is the limiting dimension.
  assert.equal(fit(600, 900, 16 / 9), 572)
  // A portrait document is fitted by its height, not stretched.
  assert.equal(Math.round(fit(900, 600, 0.75)), 429)
  // Tiny views should never force a 260px canvas past available width.
  assert.equal(fit(200, 120, 16 / 9) <= 172, true)
  assert.equal(fit(200, 120, 16 / 9) / (16 / 9) <= 92, true)

  const workspace = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(workspace, /const \[fitMode, setFitMode\] = useState\('page'\)/)
  assert.match(workspace, /const fitAspect = displayedBoard \? 16 \/ 9/)
  assert.match(workspace, /replayMaterialBounds\(selectedVersion\?\.session, activeResourceId, displayPage, contentAspect, displayKind\)/)
  assert.match(workspace, /materialBounds\?\.aspectRatio \|\| contentAspect/)
  assert.match(workspace, /studyFitPageWidth\(/)
  assert.match(workspace, /aria-pressed=\{fitMode === 'page'\}/)
  assert.match(workspace, /Show the complete annotated lesson without scrolling/)
  assert.match(workspace, /onClick=\{\(\) => setFitMode\('width'\)\}/)
})


test('student Full Class Memory reuses focused study reader while teacher view keeps reuse tools', () => {
  const memory = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  const student = readFileSync(new URL('../src/components/StudentClassMemoryView.jsx', import.meta.url), 'utf8')
  const workspace = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(memory, /if \(trace\.length\) return <StudentClassMemoryView/)
  assert.match(memory, /teacherTools=\{teacherTools\}/)
  assert.match(memory, /rememberPosition=\{!teacherView\}/)
  assert.match(memory, /<StudentClassMemoryView/)
  assert.match(memory, /<ReuseLessonAcrossClasses/)
  assert.match(memory, /buildLessonReuseRequest\(memory, classId\)/)
  assert.match(student, /<StudentStudyWorkspace/)
  assert.match(student, /fullMemoryMode/)
  assert.match(student, /backLabel = 'Class notebook'/)
  assert.match(student, /buildClassStudyNavigation\(memory, resourceId, memoryPages\)/)
  assert.match(student, /memory\.resourceArtifacts/)
  assert.match(student, /'moment:' \+ startingIndex/)
  assert.match(student, /onNavigate=\{navigate\}/)
  assert.match(workspace, /!fullMemoryMode && memoryVersions\.length/)
  assert.match(workspace, /!fullMemoryMode \? \(/)
  assert.match(workspace, /!fullMemoryMode && navigation\.moments\.length && navigation\.pages\.length/)
})

test('full lesson class-reader navigation stays in Class Memory and handles board-only sessions', () => {
  const student = readFileSync(new URL('../src/components/StudentClassMemoryView.jsx', import.meta.url), 'utf8')
  assert.match(student, /firstResource\?\.resourceId \|\| 'class-memory-' \+ memory\.id/)
  assert.match(student, /view="class"/)
  assert.match(student, /cleanAllowed=\{false\}/)
  assert.match(student, /navigation\.moments\.some/)
  assert.match(student, /setSearchParams\(key\.startsWith\('moment:'\)/)
  assert.match(student, /\{ replace: true \}/)
})


test('student memory disables competing legacy keyboard/timeline listeners', () => {
  const memory = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(memory, /addEventListener\('keydown'|IntersectionObserver|viewMode/)
  assert.match(memory, /if \(trace\.length\) return <StudentClassMemoryView/)
})


test('Class Memory replays landscape slides with more screen coverage without shifting annotations', () => {
  const context = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  const stage = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  const reader = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(context, /materialStageBounds\(/)
  assert.match(context, /readerBounds=\{readerBounds\}/)
  assert.match(stage, /visibleViewport\.zoom \* \(readerScale \|\| \(readerCrop \? 1\.1 : 1\)\)/)
  assert.match(stage, /\{overlay\}/)
  assert.match(reader, /aria-label="Saved full-screen classroom whiteboard"/)
  assert.match(reader, /<TeachingTraceOverlay strokes=\{displayedBoard\.strokes \|\| \[\]\}/)
  assert.match(reader, /const fullBoard = Boolean\(showingMemory && displayedBoard && fitMode === 'page'\)/)
  assert.match(reader, /aria-label="Class pace"/)
})


test('student lesson maximizes real slide area instead of showing a giant empty gray reader', () => {
  const reader = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const stage = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  const surface = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  assert.match(reader, /<nav className="min-h-0 flex-1 space-y-1 overflow-y-auto/)
  assert.match(reader, /aria-label="Class pace"/)
  assert.match(reader, /aria-label="Jump to a teaching moment"/)
  assert.match(reader, /aria-label="Study navigation"/)
  assert.match(reader, /mb-1 flex shrink-0 flex-wrap items-center/)
  assert.doesNotMatch(reader, /mb-2 flex shrink-0 items-center gap-3 rounded-\[9px\]/)
  assert.match(reader, /!focused && view === 'clean' \? <footer/)
  assert.match(stage, /readerMode = false/)
  assert.match(stage, /readerMode[\s\S]*?bg-\[#F8FAFC\]/)
  assert.match(surface, /readerMode=\{reading\}/)
  assert.match(reader, /reading readingCrop=\{fitMode === 'width'\}/)
})


test('reader removes nested 900px slide and 1120px canvas ceilings without changing the teacher stage', () => {
  const stage = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  const surface = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  assert.match(stage, /'max-w-none '/)
  assert.doesNotMatch(stage, /max-w-\[1180px\]/)
  assert.match(surface, /snapshot\.format === 'resource-placeholder' &&/)
  assert.match(surface, /reading \|\| isServerResourceId\(snapshot\.resourceId\)/)
  assert.match(surface, /return 'max-w-none'/)
  assert.doesNotMatch(surface, /className=\{reading \? 'max-w-\[1120px\]'/)
  assert.match(surface, /const readerBounds = reading \? stableReaderBounds \|\| replayMaterialBounds\(/)
  assert.match(surface, /readerMode=\{reading\}/)
})



test('student material-aware bounds enlarge slide without cutting off teacher writing', () => {
  const crop = materialStage.materialStageBounds
  const slide = crop(16 / 9, 'slides', [])
  assert.ok(slide.aspectRatio > 1.7 && slide.aspectRatio < 1.85)
  assert.ok(slide.xMin >= 0 && slide.xMax <= 1000)
  assert.ok(slide.xMax - slide.xMin < 860)
  assert.ok(slide.yMax - slide.yMin < 860)
  // The complete slide grows by ~20% compared with fitting the padded stage.
  assert.ok((1000 / (slide.xMax - slide.xMin)) > 1.18)
  const edgeWriting = crop(16 / 9, 'slides', [
    { points: [{ x: 4, y: 500 }, { x: 980, y: 970 }] },
  ])
  assert.equal(edgeWriting.xMin, 0)
  assert.ok(edgeWriting.xMax >= 980 && edgeWriting.yMax >= 970)
  // Portrait PDFs keep their original portrait geometry.
  const portrait = crop(0.75, 'pdf', [])
  assert.ok(portrait.aspectRatio < 0.9)
  assert.ok(portrait.xMax - portrait.xMin < slide.xMax - slide.xMin)
  // Don't gamble with invalid/unknown stroke coordinates.
  assert.equal(crop(16 / 9, 'slides', [{ points: [] }]).xMin, 0)
  assert.equal(crop(16 / 9, 'slides', [{ points: [{ x: -10, y: 500 }] }]).xMax, 1000)
})

test('Class Memory fits actual material bounds and keeps ink and slide in one stage', () => {
  const reader = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const surface = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  const stage = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(reader, /materialBounds\?\.aspectRatio/)
  assert.match(reader, /replayMaterialBounds\(selectedVersion\?\.session, activeResourceId, displayPage, contentAspect, displayKind\)/)
  assert.doesNotMatch(reader, /<StudyLessonContext/)
  assert.match(surface, /readerBounds=\{readerBounds\}/)
  assert.match(stage, /readerBounds = null/)
  assert.match(stage, /readerWindow = readerMode && readerBounds/)
  assert.match(stage, /width: \(100000 \/ cropWidth\) \+ '%'/)
  assert.match(stage, /height: \(100000 \/ cropHeight\) \+ '%'/)
  assert.match(stage, /\{overlay\}/)
  assert.match(reader, /aria-label="Saved full-screen classroom whiteboard"/)
})


// Stability is product behavior: no shifting when repeating a slide or
// toggling annotations, even if the first visit has fewer strokes.
test('repeated saved material uses one crop across all teaching moments', () => {
  const stable = materialStage.lessonMaterialBounds
  const memory = {
    resourceArtifacts: [
      { resourceId: 'deck-1', page: 2,
        strokes: [{ space: 'workspace-v1', points: [{ x: 120, y: 180 }] }] },
      { resourceId: 'deck-1', page: 2,
        strokes: [{ space: 'workspace-v1', points: [{ x: 915, y: 812 }] }] },
      { resourceId: 'deck-2', page: 1,
        strokes: [{ space: 'workspace-v1', points: [{ x: 3, y: 3 }] }] },
    ],
    teachingTrace: [
      { kind: 'resource', resourceId: 'deck-1', page: 2,
        strokes: [{ space: 'workspace-v1', points: [{ x: 50, y: 500 }] }] },
      { kind: 'whiteboard', boardId: 'b1', strokes: [{ points: [{ x: 0, y: 0 }] }] },
    ],
  }
  const crop = stable(memory, 'deck-1', 16 / 9, 'slides')
  assert.ok(crop.xMin <= 50)
  assert.ok(crop.xMax >= 915)
  assert.ok(crop.yMax >= 812)
  assert.ok(crop.xMin > 3) // Do not mix unrelated document ink.
  assert.deepEqual(crop, stable(memory, 'deck-1', 16 / 9, 'slides'))
  assert.equal(stable(memory, 'clean', 16 / 9, 'slides'), null)
  assert.equal(stable(null, 'deck-1', 16 / 9, 'slides'), null)
  const malformed = { resourceArtifacts: [{
    resourceId: 'deck-1', strokes: [{ space: 'workspace-v1', points: [{ x: -2, y: 15 }] }],
  }] }
  assert.equal(stable(malformed, 'deck-1', 16 / 9, 'slides').xMax, 1000)
})

test('Class Memory replays saved annotations without a hide-ink mode', () => {
  const reader = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const surface = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  assert.match(reader, /const displayedArtifact = showingMemory && !displayedBoard && resourceArtifact/)
  assert.match(reader, /stableReaderBounds=\{materialBounds\}/)
  assert.doesNotMatch(reader, /showWriting=\{|Hide ink|Show ink/)
  assert.match(reader, /const \[documentAspects, setDocumentAspects\] = useState\(\{\}\)/)
  assert.match(surface, /!workspaceStrokes\.length && !\(reading && stableReaderBounds\)/)
  assert.match(surface, /showWriting && contentStrokes\.length/)
  assert.match(surface, /showWriting \? <TeachingTraceOverlay strokes=\{workspaceStrokes\}/)
  assert.match(surface, /readerBounds=\{readerBounds\}/)
})


test('Page view centers content while custom zoom retains natural scrolling', () => {
  const reader = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(reader, /fitMode === 'page' && !fullBoard \? ' flex flex-col justify-center' : ''/)
  assert.match(reader, /const fullBoard = Boolean\(showingMemory && displayedBoard && fitMode === 'page'\)/)
})


test('teacher writing review skips blank visits and uses saved per-moment ink', () => {
  const trace = [
    { id: 'plain', kind: 'resource', resourceId: 'deck', page: 1, strokes: [] },
    { id: 'marked', kind: 'resource', resourceId: 'deck', page: 2, strokes: [{ id: 'ink' }] },
    { id: 'board', kind: 'whiteboard', boardId: 'b1', strokes: [{ id: 'stroke' }] },
    { id: 'blank-visit', kind: 'resource', resourceId: 'deck', page: 2, strokes: [] },
    { id: 'legacy', kind: 'resource', resourceId: 'old', page: 4 },
  ]
  const artifacts = [
    { momentId: 'marked', resourceId: 'deck', page: 2, strokes: [{ id: 'saved' }] },
    { resourceId: 'old', page: 4, strokes: [{ id: 'legacy-stroke' }] },
  ]
  assert.deepEqual(memoryPresentation.memoryWrittenMomentIndices(trace, artifacts, []), [1, 2, 4])
  assert.deepEqual(memoryPresentation.memoryWrittenMomentIndices([
    { kind: 'whiteboard', boardId: 'b1', strokes: [] },
  ], [], [{ id: 'b1', strokes: [{ id: 'final' }] }]), [])
  const student = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const teacher = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  assert.match(student, /function reviewNextWrittenMoment\(\)/)
  assert.match(student, /navigate\('moment:' \+ nextWritten\)/)
  assert.match(student, /Next written moment/)
  assert.match(student, /Review teacher writing/)
  assert.match(teacher, /<StudentClassMemoryView/)
  assert.match(student, /writtenMomentIndices\.includes\(index\)/)
})


test('study progress stays account-scoped, rejects invalid positions and never stores lesson content', () => {
  assert.equal(studyProgress.readStudyProgress('class-1', 'student-a'), null)
  assert.equal(studyProgress.saveStudyProgress('class-1', 'lesson-1', 2, 7, 'student-a'), true)
  assert.deepEqual(
    { ...studyProgress.readStudyProgress('class-1', 'student-a'), viewedAt: 0 },
    { sessionId: 'lesson-1', momentIndex: 2, totalMoments: 7, viewedAt: 0 },
  )
  assert.equal(studyProgress.readStudyProgress('class-1', 'student-b'), null)
  assert.equal(studyProgress.readStudyProgress('class-2', 'student-a'), null)
  assert.equal(studyProgress.saveStudyProgress('class-1', 'lesson-1', 7, 7, 'student-a'), false)
  assert.equal(studyProgress.saveStudyProgress('class-1', 'lesson-1', -1, 7, 'student-a'), false)
  assert.equal(studyProgress.saveStudyProgress('class-1', 'lesson-1', 1, 0, 'student-a'), false)
  assert.equal(studyProgress.resumeMomentIndex(studyProgress.readStudyProgress('class-1', 'student-a'), 'lesson-1', 7), 2)
  assert.equal(studyProgress.resumeMomentIndex(studyProgress.readStudyProgress('class-1', 'student-a'), 'other', 7), 0)
  assert.equal(studyProgress.resumeMomentIndex(studyProgress.readStudyProgress('class-1', 'student-a'), 'lesson-1', 2), 0)
  assert.equal(
    studyProgress.resumeMemoryPath('class-1', { id: 'lesson-1', teachingTrace: Array(7).fill({}) },
      studyProgress.readStudyProgress('class-1', 'student-a')),
    '/student/classes/class-1/memory/lesson-1?moment=2',
  )
  assert.ok(!window.localStorage.getItem('kakshya:student-study-position:v1:student-a:class-1').includes('strokes'))
})

test('student study experience offers a consistent last-position return path', () => {
  const view = readFileSync(new URL('../src/components/StudentClassMemoryView.jsx', import.meta.url), 'utf8')
  const classPage = readFileSync(new URL('../src/pages/StudentClassPage.jsx', import.meta.url), 'utf8')
  const notebook = readFileSync(new URL('../src/pages/ClassNotebookPage.jsx', import.meta.url), 'utf8')
  assert.match(view, /hasValidDeepLink \? Number\(requestedMoment\) : \(sections.find/)
  assert.match(view, /saveStudyProgress\(classId, memory\.id, Number\(studyTarget\.slice\(7\)\), navigation\.moments\.length\)/)
  assert.match(classPage, /resumeMemoryPath\(item\.id, featuredMemory, savedPosition\)/)
  assert.match(notebook, /Continue where you left off/)
  assert.match(notebook, /resumeMemoryPath\(classId, featuredMemory, savedPosition\)/)
  assert.match(notebook, /teacherView \? 'Review this lesson'/)
})


test('student and teacher notebook filters only visible lesson history', () => {
  const notebook = ['pages/ClassNotebookPage.jsx', 'components/NotebookLessons.jsx', 'lib/notebookLessons.js']
    .map(path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')).join('\n')
  assert.match(notebook, /const normalizedQuery = lessonQuery\.trim\(\)\.toLocaleLowerCase\(\)/)
  assert.match(notebook, /getReadableMemoryTitle\(memory, classItem\?\.subject\)/)
  assert.match(notebook, /dateLabel\(memory\.endedAt\)/)
  assert.match(notebook, /const grouped = visibleMemories\.reduce/)
  assert.match(notebook, /id="student-lesson-search"/)
  assert.match(notebook, /placeholder = 'Search lesson titles or class dates'/)
  assert.match(notebook, /No lessons found/)
  assert.match(notebook, /setLessonQuery\(''\)/)
})


test('Class Notebook calendar uses local class dates, leap years and month boundaries', () => {
  const localLesson = new Date(2026, 9, 22, 23, 55, 0)
  assert.equal(notebookDates.classMemoryDayKey(localLesson.toISOString()), '2026-10-22')
  assert.equal(notebookDates.classMemoryDayKey(null), '')
  assert.equal(notebookDates.classMemoryDayKey('not-a-date'), '')
  assert.equal(notebookDates.classMemoryMonthKey('2026-10-22'), '2026-10')
  assert.equal(notebookDates.classMemoryMonthKey('2026-13-01'), '')
  assert.equal(notebookDates.stepClassMemoryMonth('2026-12', 1), '2027-01')
  assert.equal(notebookDates.stepClassMemoryMonth('2026-01', -1), '2025-12')
  assert.equal(notebookDates.stepClassMemoryMonth('invalid', 1), '')
  assert.ok(notebookDates.classMemoryMonthLabel('2026-10'))
  const october = notebookDates.classMemoryCalendarDays('2026-10')
  assert.deepEqual(october.slice(0, 3), [null, null, null])
  assert.equal(october[3], '2026-10-01')
  assert.ok(october.includes('2026-10-31'))
  assert.equal(october.length % 7, 0)
  const leapFebruary = notebookDates.classMemoryCalendarDays('2028-02')
  assert.ok(leapFebruary.includes('2028-02-29'))
  assert.ok(!leapFebruary.includes('2028-02-30'))
  assert.equal(notebookDates.classMemoryCalendarDays('invalid').length, 0)
  assert.ok(notebookDates.classMemoryCalendarDayLabel('2026-10-22').length > 0)
  assert.equal(notebookDates.classMemoryCalendarDayLabel('2026-02-30'), '')
})

test('student Class Notebook has day-based calendar controls without exposing other classes', () => {
  const notebook = ['pages/ClassNotebookPage.jsx', 'components/NotebookLessons.jsx', 'lib/notebookLessons.js']
    .map(path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')).join('\n')
  assert.match(notebook, /!teacherView && memories\.length/)
  assert.match(notebook, /const allMemories = memoriesVerified\s*\?\s*teacherServerHistory[\s\S]*?: getClassMemories\(classId\)\s*:\s*\[\]/)
  assert.match(notebook, /const dayLessonCounts = new Map\(\)/)
  assert.match(notebook, /memories\.forEach\(\(memory\) =>/)
  assert.match(notebook, /classMemoryCalendarDays\(calendarMonth\)/)
  assert.match(notebook, /dateKey\(memory\.endedAt\) === selectedDay/)
  assert.match(notebook, /Find class notes by date/)
  assert.match(notebook, /type="month"\s+value=\{calendarMonth\}/)
  assert.match(notebook, /aria-label="Previous month"/)
  assert.match(notebook, /aria-label="Next month"/)
  assert.match(notebook, /disabled=\{!count\}/)
  assert.match(notebook, /aria-pressed=\{active\}/)
  assert.match(notebook, /aria-haspopup="dialog"/)
  assert.match(notebook, /aria-expanded=\{calendarOpen\}/)
  assert.match(notebook, /\{calendarOpen \? \(/)
  assert.match(notebook, /document.addEventListener\('pointerdown', dismissOutside\)/)
  assert.match(notebook, /document.addEventListener\('keydown', dismissEscape\)/)
  assert.match(notebook, /setCalendarOpen\(false\)/)
  assert.match(notebook, /role="region"\s+aria-label="Saved lesson results"/)
  assert.match(notebook, /Clear date/)
  assert.match(notebook, /!teacherView && classMemoryCalendarDayLabel/)
  assert.match(notebook, /searchParams\.get\('day'\)/)
  assert.match(notebook, /setCalendarDayFilter\(''\)/)
  assert.match(notebook, /setSearchParams\(\(current\) =>/)
  assert.match(notebook, /setLessonQuery\(''\)/)
  assert.match(notebook, /resumeMemoryPath\(classId, memory, savedPosition\)/)
})

test('student class overview removes unscheduled dead space but preserves real sessions', () => {
  const has = studentClassOverview.hasUpcomingStudentClass
  assert.equal(has('No class scheduled'), false)
  assert.equal(has('No class scheduled at the moment'), false)
  assert.equal(has(''), false)
  assert.equal(has('Not scheduled'), false)
  assert.equal(has('Tomorrow · 09:00'), true)
  assert.equal(has('Monday at 10:30'), true)
  assert.equal(studentClassOverview.readableStudentMaterialName('Research_Discussion_Rev3.pptx'),
    'Research Discussion Rev3.pptx')
  const page = readFileSync(new URL('../src/pages/StudentClassPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /const hasSchedule = !isLive && hasUpcomingStudentClass\(item\.nextLabel\)/)
  assert.match(page, /\{hasSchedule \? \(/)
  assert.doesNotMatch(page, /'Next session'/)
  assert.match(page, /isLive && \([\s\S]*?Follow lesson/)
  assert.doesNotMatch(page, /classPath \+ '\/join'/)
  assert.doesNotMatch(page, /if \(!item\) return null/)
  assert.match(page, /return <StudentClassAccessMessage/)
})

test('student class overview puts study first, materials immediately below, and no phantom right column', () => {
  const page = readFileSync(new URL('../src/pages/StudentClassPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /aria-label="Class learning navigation"/)
  assert.match(page, /to=\{classPath \+ '\/notebook'\}/)
  assert.match(page, /to=\{classPath \+ '\/resources'\}/)
  assert.match(page, /aria-labelledby="continue-lesson-title"/)
  assert.match(page, /getReadableMemoryTitle\(featuredMemory, item\.subject\)/)
  assert.match(page, /resumeMemoryPath\(item\.id, featuredMemory, savedPosition\)/)
  assert.match(page, /aria-labelledby="class-materials-title"/)
  assert.match(page, /announcement \? 'xl:grid-cols/)
  assert.match(page, /getStudentVisibleResources\(item\.id\)/)
  assert.match(page, /readableStudentMaterialName\(resource\.name\)/)
  assert.match(page, /min-h-\[54px\]/)
  assert.match(page, /className="mt-3 break-words/)
})


test('public landing pairs the teaching board with a local notebook and keeps account routing', () => {
  const page = readFileSync(new URL('../src/pages/PublicLandingPage.jsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../src/styles/PublicLandingPage.css', import.meta.url), 'utf8')
  const demo = readFileSync(new URL('../src/components/landing/LessonDemo.jsx', import.meta.url), 'utf8')
  const board = readFileSync(new URL('../src/components/landing/SampleBoard.jsx', import.meta.url), 'utf8')
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

  assert.match(page, /function LandingHeader\(/)
  assert.match(demo, /Teach once, <span>revisit anytime\./)
  assert.match(board, /timer\(/)
  assert.match(board, /loop\.stop\(\)/)
  assert.match(board, /manual \?\? reduced/)
  assert.doesNotMatch(board, /Replay/)
  assert.match(page, /Start teaching/)
  assert.match(page, /getAuthSession\(\)/)
  assert.match(page, /canCreateClass\(/)
  assert.match(page, /getLearningClassIds\(/)
  assert.match(page, /to=\{teacherHref\}/)
  assert.match(page, /to=\{studentHref\}/)
  assert.match(page, /aria-expanded=\{panel === 'menu'\}/)
  assert.match(page, /aria-controls="landing-mobile-navigation"/)
  assert.match(page, /selectStage\(0\)/)
  assert.match(page, /selectStage\(2\)/)
  assert.match(page, /href="#schools"/)
  assert.match(board, /<BoardSessionDock/)
  assert.match(demo, /<NotebookLessons/)
  assert.match(demo, /temporaryBoardSheet\(1\)/)
  assert.doesNotMatch(demo + board, /localStorage|sessionStorage|localSessions|teachingApi|fetch\(/)
  assert.match(css, /\.public-landing/)
  assert.match(css, /@media \(max-width:/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(html, /Kakshya — one classroom workspace for learning/)
  assert.match(html, /<title>Kakshya<\/title>/)
})

test('slow Django class hydration does not hide the authenticated app or existing classes', async () => {
  auth.acceptServerIdentity({
    id: 'teacher-startup', name: 'Teacher', teaching_enabled: true,
    email: 'teacher@example.com',
  })
  classroomsApi.normalizeServerClass({ id: 'abc', name: 'Sample' })
  const initialPayload = [{
    id: 'class-a', name: 'Chemistry', membership_role: 'teacher',
    is_creator: true, student_count: 2,
  }, {
    id: 'class-b', name: 'Physics', membership_role: 'student',
    is_creator: false,
  }]
  await classroomsApi.hydrateClassrooms(Promise.resolve({
    response: { ok: true, status: 200 }, payload: initialPayload,
  }))
  assert.equal(memberships.getTeachingClassIds('teacher-startup').length, 1)
  assert.equal(memberships.getLearningClassIds('teacher-startup').length, 1)

  classroomStartup.resetClassroomLoadState()
  let resolveRequest
  const delayedResponse = new Promise((resolve) => { resolveRequest = resolve })
  const refresh = classroomStartup.refreshClassroomDirectory(delayedResponse)
  assert.equal(classroomStartup.getClassroomLoadState().status, 'loading')
  assert.equal(memberships.getLearningClassIds('teacher-startup').length, 1)
  assert.equal(memberships.getTeachingClassIds('teacher-startup').length, 1)
  resolveRequest({
    response: { ok: true, status: 200 },
    payload: [...initialPayload, {
      id: 'class-c', name: 'Mathematics', membership_role: 'student', student_count: 0,
    }],
  })
  const result = await refresh
  assert.equal(result.ok, true)
  assert.equal(classroomStartup.getClassroomLoadState().status, 'ready')
  assert.equal(memberships.getLearningClassIds('teacher-startup').length, 2)
  assert.equal(memberships.getTeachingClassIds('teacher-startup').length, 1)
})

test('a failed or timed-out class refresh preserves the last confirmed membership cache', async () => {
  auth.acceptServerIdentity({ id: 'student-slow', name: 'Student', teaching_enabled: false })
  const payload = [{ id: 'class-1', name: 'English', membership_role: 'student' }]
  await classroomsApi.hydrateClassrooms(Promise.resolve({
    response: { ok: true, status: 200 }, payload,
  }))
  const failure = await classroomStartup.refreshClassroomDirectory(Promise.reject(
    new Error('backend temporarily unreachable'),
  ))
  assert.equal(failure.ok, false)
  assert.equal(classroomStartup.getClassroomLoadState().status, 'error')
  assert.deepEqual(memberships.getLearningClassIds('student-slow'), ['class-1'])
  assert.equal(classroomsApi.normalizeServerClass(payload[0]).title, 'English')

  const serverFailure = await classroomsApi.hydrateClassrooms(Promise.resolve({
    response: { ok: false, status: 503 },
    payload: { detail: 'Database is restarting.' },
  }))
  assert.equal(serverFailure.ok, false)
  assert.deepEqual(memberships.getLearningClassIds('student-slow'), ['class-1'])
})

test('startup routes never await the slow class list before showing verified dashboard', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const home = readFileSync(new URL('../src/pages/WorkspaceHome.jsx', import.meta.url), 'utf8')
  const classes = readFileSync(new URL('../src/pages/UnifiedClassesPage.jsx', import.meta.url), 'utf8')
  const studentClasses = readFileSync(new URL('../src/pages/StudentClassesPage.jsx', import.meta.url), 'utf8')
  const authApi = readFileSync(new URL('../src/lib/authenticateApi.js', import.meta.url), 'utf8')
  assert.match(app, /void refreshClassroomDirectory\(/)
  assert.doesNotMatch(app, /result\.authenticated \? hydrateClassrooms\(/)
  assert.match(app, /setAuthReady\(true\)/)
  assert.match(app, /useState\(\(\) => !getSessionHint\(\) && window\.location\.pathname !== GOOGLE_CALLBACK_PATH\)/)
  assert.match(app, /setAuthReady\(!cachedIdentity\)/)
  assert.match(app, /if \(cachedIdentity\) setAuthUnavailable\(true\)/)
  assert.match(app, /<Route path="\/" element={<PublicLandingPage \/>} \/>/)
  assert.match(app, /could not verify your session/)
  assert.match(app, /import PublicLandingPage from '\.\/pages\/PublicLandingPage'/)
  assert.match(authApi, /timeoutMs: 5000/)
  assert.match(home, /useClassroomDirectory\(\)/)
  assert.match(classes, /directory\.revision/)
  assert.match(studentClasses, /<ClassroomLoadNotice directory=\{directory\}/)
})

test('real classroom announcement UI waits for Django confirmation', () => {
  const teacher = readFileSync(new URL('../src/pages/ClassOverviewPage.jsx', import.meta.url), 'utf8')
  const student = readFileSync(new URL('../src/pages/StudentClassPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/classAnnouncementsApi.js', import.meta.url), 'utf8')
  assert.match(teacher, /postClassAnnouncement\(item.id, text\)/)
  assert.match(teacher, /if \(result\?\.ok\)/)
  assert.match(teacher, /setAnnouncement\(result.announcement\)/)
  assert.match(student, /fetchLatestClassAnnouncement\(classId\)/)
  assert.match(student, /serverAnnouncement\?\.classId === item\.id/)
  assert.match(student, /window\.setInterval\(refreshAnnouncement, 30000\)/)
  assert.match(student, /announcement\.author, announcement\.posted/)
  assert.match(api, /classId: item\.class_id/)
  assert.match(teacher, /announcementLoading/)
  assert.match(api, /method: 'POST', csrf: true/)
  assert.match(api, /timeoutMs: 12000/)
})

test('Django accounts never receive fabricated notification seed activity', async () => {
  const notifications = await import('../src/lib/localNotifications.js')
  auth.acceptServerIdentity({
    id: 'account116', name: 'Teacher', email: 'account116@example.com',
    teaching_enabled: true,
  })
  assert.deepEqual(notifications.getNotifications('account'), [])
  assert.equal(notifications.getUnreadNotificationCount('account'), 0)
  assert.equal(notifications.getNotificationLoadState().status, 'loading')
  assert.equal(typeof notifications.hydrateAccountNotifications, 'function')
  assert.equal(typeof notifications.getNotificationLoadState, 'function')
})

test('real notifications page and bell use server-confirmed account events and read state', () => {
  const api = readFileSync(new URL('../src/lib/localNotifications.js', import.meta.url), 'utf8')
  const page = readFileSync(new URL('../src/pages/NotificationsPage.jsx', import.meta.url), 'utf8')
  const shell = readFileSync(new URL('../src/components/WorkspaceShell.jsx', import.meta.url), 'utf8')
  const backend = readFileSync(new URL('../backend/classrooms/notification_api.py', import.meta.url), 'utf8')
  assert.match(api, /requestKakshya\('\/api\/notifications\/'/)
  assert.match(api, /method: 'PATCH', csrf: true, body: \{ ids \}/)
  assert.match(api, /session\?\.authSource === 'django'/)
  assert.match(page, /Retry notifications/)
  assert.match(page, /Classroom updates are unavailable/)
  assert.match(page, /setActionError\(result\.error \|\| 'Could not mark the notification as read\.'\)/)
  assert.match(page, /return\s*\}\s*\}\s*navigate\(item\.target\)/)
  assert.match(page, /await markAllNotificationsRead/)
  assert.match(shell, /hydrateAccountNotifications\(\)/)
  assert.match(shell, /if \(!document.hidden\) void hydrateAccountNotifications\(\{ passive: true \}\)/)
  assert.match(page, /useSyncExternalStore\(subscribeToAuthChanges, getAuthRevision, getAuthRevision\)/)
  assert.match(backend, /ClassNotificationRead\.objects\.get_or_create/)
  assert.match(backend, /ClassMembership\.objects\.filter/)
  assert.match(backend, /ClassAnnouncement\.objects\.filter/)
})

test('students load fresh Django materials instead of trusting stale browser-only data', () => {
  const overview = readFileSync(new URL('../src/pages/StudentClassPage.jsx', import.meta.url), 'utf8')
  const allMaterials = readFileSync(new URL('../src/pages/SharedMaterialsPage.jsx', import.meta.url), 'utf8')
  const perClass = readFileSync(new URL('../src/pages/StudentClassResourcesPage.jsx', import.meta.url), 'utf8')
  const source = readFileSync(new URL('../src/data/studentExperience.js', import.meta.url), 'utf8')
  for (const page of [overview, allMaterials, perClass]) {
    assert.match(page, /hydrateClassResources\(/)
    assert.match(page, /subscribeToClassResourceChanges\(/)
    assert.match(page, /visibilitychange/)
    assert.match(page, /45000/)
  }
  assert.match(allMaterials, /\[classes, revision, materialStatus\.verifiedClassIds\]/)
  assert.match(allMaterials, /verifiedClassIds: serverIds\.filter/)
  assert.match(allMaterials, /loading: false,\s*error:/)
  assert.match(overview, /resourceState\.error/)
  assert.match(source, /resource\.visibility === 'class-visible'/)
  assert.match(source, /getStudentVisibleResources\(classItem\.id\)\.find/)
})
test('Django profile UI requires server save and authenticates email changes', () => {
  const settingsPage = readFileSync(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/authenticateApi.js', import.meta.url), 'utf8')
  const localAuth = readFileSync(new URL('../src/lib/localAuth.js', import.meta.url), 'utf8')
  assert.match(settingsPage, /await updateKakshyaProfile\(/)
  assert.match(settingsPage, /currentPassword/)
  assert.match(settingsPage, /aria-invalid=\{errorField === 'email'\}/)
  assert.match(settingsPage, /aria-invalid=\{errorField === 'current_password'\}/)
  assert.match(settingsPage, /emailChanged/)
  assert.match(settingsPage, /if \(!result.ok\)/)
  assert.match(api, /method: 'PATCH', csrf: true/)
  assert.match(api, /return \{ ok: true, session: acceptServerIdentity\(payload\) \}/)
  assert.match(localAuth, /phone: String\(user.phone \|\| ''\)/)
})

test('teacher class guard never renders a different demo class for an unknown ID', async () => {
  const workspace = await import('../src/lib/classWorkspace.js')
  const { teacherClassAccessState } = await import('../src/lib/teacherClassAccess.js')
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const source = readFileSync(new URL('../src/lib/classWorkspace.js', import.meta.url), 'utf8')

  assert.equal(workspace.resolveClassWorkspace('unknown-teacher-class-117'), null)
  assert.doesNotMatch(source, /if \(!summary\) return withSessionMemory\(classOverviewData\['dbms-tuition'\]\)/)
  assert.match(app, /teacherClassAccessState\(/)
  assert.match(app, /useClassroomDirectory\(/)
  assert.match(app, /requestKakshya\('\/api\/classes\/'/)
  assert.match(app, /Retry class access/)
  assert.match(app, /Back to classes/)
  assert.match(app, /if \(status !== 'ready'\)/)

  const django = { isDjango: true, sessionUserId: 'teacher117', directoryUserId: 'teacher117' }
  assert.equal(teacherClassAccessState({ ...django, directoryStatus: 'loading' }), 'loading')
  assert.equal(teacherClassAccessState({ ...django, directoryStatus: 'error', classFound: true, canManage: true }), 'unavailable')
  assert.equal(teacherClassAccessState({ ...django, directoryStatus: 'ready', classFound: false, probeStatus: 'missing' }), 'missing')
  assert.equal(teacherClassAccessState({ ...django, directoryStatus: 'ready', classFound: true, probeStatus: 'denied' }), 'denied')
  assert.equal(teacherClassAccessState({ ...django, directoryStatus: 'ready', classFound: false, probeStatus: 'archived' }), 'archived')
  assert.equal(teacherClassAccessState({ ...django, directoryStatus: 'ready', classFound: true, canManage: true, operationalStatus: 'paused' }), 'paused')
  assert.equal(teacherClassAccessState({ ...django, directoryStatus: 'ready', classFound: true, canManage: true, operationalStatus: 'active' }), 'ready')
  assert.equal(teacherClassAccessState({ ...django, directoryStatus: 'ready', directoryUserId: 'other-user', classFound: true, canManage: true }), 'loading')
  assert.equal(teacherClassAccessState({ classFound: false }), 'missing')
  assert.equal(teacherClassAccessState({ classFound: true, canManage: false }), 'denied')
})

test('teacher direct-link detail recovery validates the exact class and role before cache repair', async () => {
  const { classifyTeacherClassDetail } = await import('../src/lib/teacherClassAccess.js')
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const id = 'eab27d1d-385f-4fab-949e-58528c16764a'
  const active = {
    id, name: 'Teacher classroom', membership_role: 'teacher',
    operational_status: 'active', is_creator: false,
  }
  assert.equal(classifyTeacherClassDetail({ status: 200, ok: true }, active, id), 'ready')
  assert.equal(classifyTeacherClassDetail({ status: 200, ok: true }, { ...active, id: 'other-class' }, id), 'unavailable')
  assert.equal(classifyTeacherClassDetail({ status: 200, ok: true }, { ...active, membership_role: 'student' }, id), 'denied')
  assert.equal(classifyTeacherClassDetail({ status: 200, ok: true }, { ...active, membership_role: null }, id), 'denied')
  assert.equal(classifyTeacherClassDetail({ status: 200, ok: true }, { ...active, operational_status: 'archived' }, id), 'archived')
  assert.equal(classifyTeacherClassDetail({ status: 200, ok: true }, { ...active, operational_status: 'suspended' }, id), 'paused')
  assert.equal(classifyTeacherClassDetail({ status: 200, ok: true }, { ...active, operational_status: '' }, id), 'unavailable')
  assert.equal(classifyTeacherClassDetail({ status: 403, ok: false }, null, id), 'denied')
  assert.equal(classifyTeacherClassDetail({ status: 404, ok: false }, null, id), 'missing')
  assert.equal(classifyTeacherClassDetail({ status: 500, ok: false }, null, id), 'unavailable')
  assert.equal(classifyTeacherClassDetail(null, null, id), 'unavailable')
  assert.ok(app.includes('classifyTeacherClassDetail(response, payload, classId)'))
  assert.ok(app.includes('upsertServerClass(verifiedClass)'))
  assert.ok(app.includes('isCreator: Boolean(payload.is_creator)'))
  assert.ok(app.includes('getAuthSession()?.userId !== session.userId'))
})

test('student class deep links show real loading, denied and missing states instead of blank pages', async () => {
  const { studentClassAccessState } = await import('../src/lib/studentClassAccess.js')
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const page = readFileSync(new URL('../src/pages/StudentClassPage.jsx', import.meta.url), 'utf8')
  const message = readFileSync(new URL('../src/components/StudentClassAccessMessage.jsx', import.meta.url), 'utf8')

  assert.match(app, /studentClassAccessState\(/)
  assert.match(app, /useClassroomDirectory\(/)
  assert.match(app, /requestKakshya\('\/api\/classes\/'/)
  assert.match(app, /if \(status !== 'ready'\)/)
  assert.match(app, /setProbe\(\{ key: '', status: 'idle' \}\)/)
  assert.match(page, /if \(!item\) \{/)
  assert.doesNotMatch(page, /if \(!item\) return null/)
  assert.match(page, /StudentClassAccessMessage/)
  assert.match(message, /Back to your classes/)
  assert.match(message, /Retry class access/)
  const sharedPanel = readFileSync(new URL('../src/components/RouteStatusPanel.jsx', import.meta.url), 'utf8')
  assert.match(message, /<RouteStatusPanel/)
  assert.match(sharedPanel, /aria-busy=\{loading\}/)

  const django = { isDjango: true, sessionUserId: 'student118', directoryUserId: 'student118' }
  assert.equal(studentClassAccessState({ ...django, directoryStatus: 'idle', classFound: true, canLearn: true }), 'loading')
  assert.equal(studentClassAccessState({ ...django, directoryStatus: 'loading', classFound: true, canLearn: true }), 'loading')
  assert.equal(studentClassAccessState({ ...django, directoryStatus: 'error', classFound: true, canLearn: true }), 'unavailable')
  assert.equal(studentClassAccessState({ ...django, directoryStatus: 'ready', classFound: true, canLearn: true, operationalStatus: 'active' }), 'ready')
  assert.equal(studentClassAccessState({ ...django, directoryStatus: 'ready', classFound: false, probeStatus: 'missing' }), 'missing')
  assert.equal(studentClassAccessState({ ...django, directoryStatus: 'ready', classFound: true, probeStatus: 'denied' }), 'denied')
  assert.equal(studentClassAccessState({ ...django, directoryStatus: 'ready', classFound: false, probeStatus: 'archived' }), 'archived')
  assert.equal(studentClassAccessState({ ...django, directoryStatus: 'ready', classFound: true, canLearn: true, operationalStatus: 'paused' }), 'paused')
  assert.equal(studentClassAccessState({ ...django, directoryStatus: 'ready', classFound: false, canLearn: true, probeStatus: 'unavailable' }), 'unavailable')
  assert.equal(studentClassAccessState({ ...django, directoryStatus: 'ready', directoryUserId: 'other-student', classFound: true, canLearn: true }), 'loading')
  assert.equal(studentClassAccessState({ classFound: false }), 'missing')
  assert.equal(studentClassAccessState({ classFound: true, canLearn: false }), 'denied')
})

test('student deep links recover server-confirmed enrollment and fail closed on stale or rejected details', async () => {
  const { classifyStudentClassDetail, studentClassAccessState } =
    await import('../src/lib/studentClassAccess.js')
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const id = 'ab2f4e4c-c7aa-4f37-b719-9894a960b0cd'
  const active = { id, name: 'New enrollment', membership_role: 'student', operational_status: 'active' }

  assert.equal(classifyStudentClassDetail({ status: 200, ok: true }, active, id), 'ready')
  assert.equal(classifyStudentClassDetail({ status: 200, ok: true }, { ...active, id: 'wrong-class' }, id), 'unavailable')
  assert.equal(classifyStudentClassDetail({ status: 200, ok: true }, { ...active, membership_role: 'teacher' }, id), 'denied')
  assert.equal(classifyStudentClassDetail({ status: 200, ok: true }, { ...active, membership_role: null }, id), 'denied')
  assert.equal(classifyStudentClassDetail({ status: 200, ok: true }, { ...active, operational_status: 'archived' }, id), 'archived')
  assert.equal(classifyStudentClassDetail({ status: 200, ok: true }, { ...active, operational_status: 'suspended' }, id), 'paused')
  assert.equal(classifyStudentClassDetail({ status: 200, ok: true }, { ...active, operational_status: '' }, id), 'unavailable')
  assert.equal(classifyStudentClassDetail({ status: 401, ok: false }, null, id), 'denied')
  assert.equal(classifyStudentClassDetail({ status: 403, ok: false }, null, id), 'denied')
  assert.equal(classifyStudentClassDetail({ status: 404, ok: false }, null, id), 'missing')
  assert.equal(classifyStudentClassDetail({ status: 500, ok: false }, null, id), 'unavailable')
  assert.equal(classifyStudentClassDetail(null, null, id), 'unavailable')

  // A confirmed refusal wins over a stale local positive. Django routes use
  // the server-owned projections, never a demo/local membership alone.
  const django = { isDjango: true, directoryStatus: 'ready',
    directoryUserId: 'enrolled-student', sessionUserId: 'enrolled-student',
    classFound: true, canLearn: true, operationalStatus: 'active' }
  assert.equal(studentClassAccessState({ ...django, probeStatus: 'denied' }), 'denied')
  assert.equal(studentClassAccessState({ ...django, probeStatus: 'unavailable' }), 'unavailable')
  assert.equal(studentClassAccessState({ ...django, probeStatus: 'idle' }), 'ready')
  assert.match(app, /getServerClasses\(\)/)
  assert.match(app, /membership\?\.source === 'server'/)
  assert.match(app, /classifyStudentClassDetail\(response, payload, classId\)/)
  assert.match(app, /upsertServerClass\(verifiedClass\)/)
  assert.match(app, /upsertServerMembership\(\{/)
  assert.match(app, /getAuthSession\(\)\?\.userId !== userId/)
  assert.match(app, /if \(!active \|\| getAuthSession/)
})

// Retired local-only assignments must not appear in active search or navigation.
// Keep old bookmarked URLs safe and honest, without reviving submission screens.
test('retired assignment routes show a truthful landing state with working alternatives', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const workspaceShell = readFileSync(new URL('../src/components/WorkspaceShell.jsx', import.meta.url), 'utf8')
  const retired = readFileSync(new URL('../src/pages/RetiredAssignmentsPage.jsx', import.meta.url), 'utf8')
  const language = readFileSync(new URL('../src/lib/localization.js', import.meta.url), 'utf8')

  assert.match(app, /path="\/classes\/:classId\/assignments"[\s\S]*?<RetiredAssignmentsPage audience="teacher"/)
  assert.match(app, /path="\/student\/assignments"[\s\S]*?<RetiredAssignmentsPage audience="student"/)
  assert.match(app, /path="\/student\/assignments\/:assignmentId"[\s\S]*?<RetiredAssignmentsPage audience="student"/)
  assert.match(app, /path="\/student\/downloads"[\s\S]*?<Navigate to="\/materials"/)
  assert.doesNotMatch(app, /<ClassAssignmentsPage|<StudentAssignmentsPage|<StudentAssignmentSubmissionPage/)

  assert.doesNotMatch(workspaceShell, /label: WORKSPACE_TERMS\.tasks/)
  assert.match(workspaceShell, /label: WORKSPACE_TERMS\.sharedMaterials.*to: '\/materials'/)
  assert.match(language, /'nav\.materials': 'Materials'/)
  assert.doesNotMatch(language, /  ne: \{/)

  assert.match(retired, /Assignments are not available here/)
  assert.match(retired, /No work can be submitted from this page/)
  assert.match(retired, /classHref/)
  assert.match(retired, /to="\/materials"/)
  assert.match(retired, /to="\/app"/)
  assert.match(retired, /focus-ring/)
});

test('retired demo search and assignment modules stay absent while scoped search remains available', () => {
  const root = new URL('../src/', import.meta.url)
  for (const path of ['components/GlobalSearchDialog.jsx', 'lib/localAssignments.js', 'data/assignmentData.js']) {
    assert.equal(existsSync(new URL(path, root)), false, path + ' must remain retired')
  }
  function checkSources(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const url = new URL(encodeURIComponent(entry.name) + (entry.isDirectory() ? '/' : ''), directory)
      if (entry.isDirectory()) checkSources(url)
      else if (entry.isFile() && /\.(?:js|jsx|ts|tsx|css|html|mjs)$/.test(entry.name)) {
        const source = readFileSync(url, 'utf8')
        assert.doesNotMatch(source, /GlobalSearchDialog|global-search-title|Search Kakshya|\blocalAssignments\b|\bassignmentData\b|\bassignmentSeed\b|\bgetAssignments\b|\bgetAssignment\b|\bcreateAssignment\b|\bgetStudentSubmission\b|\bsaveStudentDraft\b|\bsubmitStudentAssignment\b|\bgetAssignmentStudentState\b/, url.pathname)
      }
    }
  }
  checkSources(root)
  const classes = readFileSync(new URL('pages/UnifiedClassesPage.jsx', root), 'utf8')
  const materials = readFileSync(new URL('pages/SharedMaterialsPage.jsx', root), 'utf8')
  const library = readFileSync(new URL('pages/LibraryPage.jsx', root), 'utf8')
  assert.match(classes, /placeholder="Search classes"/)
  assert.match(materials, /placeholder="Search materials or classes"/)
  assert.match(library, /placeholder="Search resources"/)
})

test('class membership batch keeps join statuses, roster actions and mixed-role class lists truthful', () => {
  const join = readFileSync(new URL('../src/pages/JoinClassPage.jsx', import.meta.url), 'utf8')
  const roster = readFileSync(new URL('../src/pages/ClassStudentsPage.jsx', import.meta.url), 'utf8')
  const classes = readFileSync(new URL('../src/pages/UnifiedClassesPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/classroomsApi.js', import.meta.url), 'utf8')
  const membership = readFileSync(new URL('../src/lib/localMemberships.js', import.meta.url), 'utf8')
  assert.match(api, /fetchMyClassJoinStatus/)
  assert.match(api, /join-requests\/mine\//)
  assert.match(api, /retry_declined: retryDeclined/)
  assert.match(join, /fetchMyClassJoinStatus\(classItem\.id\)/)
  assert.match(join, /document\.hidden/)
  assert.match(join, /visibilitychange/)
  assert.match(join, /requestState === 'declined'/)
  assert.match(join, /Request again/)
  assert.match(join, /status === 'approved'/)
  assert.match(join, /hydrateClassrooms\(\)/)
  assert.match(roster, /busyRequestId/)
  assert.match(roster, /disabled=\{Boolean\(busyRequestId\)\}/)
  assert.match(roster, /await confirmAction\(/)
  assert.match(roster, /Retry roster/)
  assert.match(roster, /active learners/)
  assert.match(membership, /status: item\.status \|\| 'active'/)
  assert.match(classes, /Filter classes by role/)
  assert.match(classes, /Paused by administrator/)
  assert.match(classes, /retryClassroomDirectory\(\)/)
  assert.match(classes, /Last confirmed list/)
})

test('paused membership blocks re-request and shows a non-actionable pause state', () => {
  const page = readFileSync(new URL('../src/pages/JoinClassPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../backend/classrooms/views.py', import.meta.url), 'utf8')
  assert.match(page, /Class membership paused/)
  assert.match(page, /setRequestState\('paused'\)/)
  assert.match(page, /const declined = requestState === 'declined'/)
  assert.match(page, /\{declined \? \(/)
  assert.match(api, /existing_membership\.status == ClassMembership\.Status\.PAUSED/)
  assert.match(api, /"request_status": "paused"/)
})

test('teacher prep batch prioritizes an authorized teaching action over learner shortcuts', async () => {
  const { chooseFocus } = await import('../src/lib/teacherHomePriority.js')
  const inactive = { id: 'archived', archived: true, operationalStatus: 'archived', state: 'live' }
  const paused = { id: 'paused', operationalStatus: 'suspended', state: 'live' }
  const teaching = { id: 'teacher-a', operationalStatus: 'active', serverBacked: true, state: 'noSchedule' }
  const learning = { id: 'learner-b', state: 'live' }
  assert.equal(chooseFocus([], []), null)
  assert.equal(chooseFocus([teaching], [])?.item.id, teaching.id)
  assert.equal(chooseFocus([teaching], [learning])?.mode, 'teaching')
  assert.equal(chooseFocus([paused, inactive, teaching], [learning])?.item.id, teaching.id)
  assert.equal(chooseFocus([paused, inactive], [learning])?.mode, 'learning')
  assert.equal(chooseFocus([paused, inactive], [])?.item, undefined)
  assert.equal(chooseFocus([{ id: 'scheduled', state: 'upcoming' }, teaching], [])?.item.id, teaching.id)
  const source = readFileSync(new URL('../src/pages/WorkspaceHome.jsx', import.meta.url), 'utf8')
  assert.match(source, /chooseFocus\(teaching, learning\)/)
  assert.match(source, /fetchTeacherMemorySummaryPage\(focusedClassId, 1, 1\)/)
  assert.doesNotMatch(source, /hydrateClassMemories\(/)
  assert.match(source, /:\s*getLatestClassMemory\(focusedClassId\)/)
  assert.match(source, /useSyncExternalStore\(subscribeToAuthChanges, getAuthRevision, getAuthRevision\)/)
  assert.match(source, /!active \|\| getAuthRevision\(\) !== authRevision/)
  assert.match(source, /memoryState\?\.classId === focusedClassId[\s\S]*?memoryState\?\.authRevision === authRevision/)
  assert.match(source, /verifiedScope && memoryState\.status === 'ready' \? memoryState\.memory : null/)
  assert.match(source, /to=\{'\/classes\/' \+ item\.id \+ '\/memory\/' \+ latestMemory\.id\}/)
  assert.match(source, /Retry lessons/)
  assert.match(source, /Teach on this device/)
  assert.match(source, /Review: \{getReadableMemoryTitle/)
  assert.match(source, /Could not verify your classes/)
  assert.doesNotMatch(source, /\{learning\.length \? <MaterialsPanel/)
})

test('teacher class creation and overview respect server statuses and do not mistake failures for emptiness', () => {
  const create = readFileSync(new URL('../src/pages/CreateClassPage.jsx', import.meta.url), 'utf8')
  const overview = readFileSync(new URL('../src/pages/ClassOverviewPage.jsx', import.meta.url), 'utf8')
  const header = readFileSync(new URL('../src/components/ClassWorkspaceHeader.jsx', import.meta.url), 'utf8')
  const workspace = readFileSync(new URL('../src/lib/classWorkspace.js', import.meta.url), 'utf8')
  assert.match(create, /if \(creatingRef\.current \|\| busy\) return/)
  assert.match(create, /creatingRef\.current = true/)
  assert.match(create, /creatingRef\.current = false/)
  assert.match(create, /disabled=\{busy \|\| !name\.trim\(\) \|\| schedulePartial\}/)
  assert.match(create, /aria-invalid=\{invalid\}/)
  assert.match(create, /schedule-validation/)
  assert.match(create, /role=\{schedulePartial \? 'alert'/)
  assert.match(create, /navigate\('\/classes\/' \+ result\.classItem\.id, \{ replace: true \}\)/)
  assert.match(overview, /Teaching unavailable · \{item\.operationalStatus\}/)
  assert.match(overview, /Saved lesson history could not be verified/)
  assert.match(overview, /hydrateClassResources\(item\.id\)/)
  assert.match(overview, /Retry resources/)
  assert.match(overview, /resourceLoading/)
  assert.match(overview, /!resourceLoading && !resourceError/)
  assert.match(header, /Teaching paused/)
  assert.match(header, /showActions && \(!item\.operationalStatus \|\| item\.operationalStatus === 'active'\)/)
  assert.match(workspace, /operationalStatus: summary\.operationalStatus \|\| 'active'/)
  assert.match(workspace, /summary\.serverBacked \? \[\] : libraryData\.resources/)
})

test('teacher material attachment validates upload metadata and explains all three permissions', async () => {
  const { validateLibraryUpload } = await import('../src/lib/resourceFileValidation.js')
  const { resourceVisibilityOptions, visibilityHint, canStudentBrowseResource } = await import('../src/lib/resourceVisibility.js')
  assert.equal(validateLibraryUpload(null), 'Choose a file to upload.')
  assert.match(validateLibraryUpload({ name: 'slides.ppt', size: 1000 }), /Unsupported file/)
  assert.match(validateLibraryUpload({ name: 'notes.pdf', size: 0 }), /empty/)
  assert.match(validateLibraryUpload({ name: 'large.pdf', size: 25 * 1024 * 1024 + 1 }), /25 MB/)
  assert.equal(validateLibraryUpload({ name: 'limit.pdf', size: 25 * 1024 * 1024 }), '')
  assert.match(validateLibraryUpload({ name: 'Lesson.pdf', size: 100 }, ['lesson.PDF']), /already exists/)
  assert.equal(validateLibraryUpload({ name: 'notes.pdf', size: 100 }), '')
  assert.equal(validateLibraryUpload({ name: 'slides.pptx', size: 100 }), '')
  assert.equal(resourceVisibilityOptions.length, 3)
  assert.match(visibilityHint('present-only'), /Not in student materials/)
  assert.match(visibilityHint('class-visible'), /Enrolled students/)
  assert.match(visibilityHint('teacher-private'), /Students cannot/)
  assert.equal(canStudentBrowseResource({ visibility: 'teacher-private' }), false)
  assert.equal(canStudentBrowseResource({ visibility: 'present-only' }), false)
  assert.equal(canStudentBrowseResource({ visibility: 'class-visible' }), true)
})

test('class and Library sharing uses real Django confirmation and never claims an unauthorized upload worked', () => {
  const composer = readFileSync(new URL('../src/components/ClassMaterialComposer.jsx', import.meta.url), 'utf8')
  const resourcePage = readFileSync(new URL('../src/pages/ClassResourcesPage.jsx', import.meta.url), 'utf8')
  const library = readFileSync(new URL('../src/pages/LibraryPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/classResourcesApi.js', import.meta.url), 'utf8')
  for (const action of ['fetchLibraryAssets', 'uploadLibraryAsset', 'createClassResource']) {
    assert.match(composer, new RegExp(action + '\\('))
  }
  assert.match(composer, /onAdded\(created\.resource\)/)
  assert.match(composer, /classItem\.operationalStatus !== 'active'/)
  assert.match(composer, /resourceVisibilityOptions/)
  assert.match(composer, /aria-labelledby="attach-class-material-title"/)
  assert.match(resourcePage, /ClassMaterialComposer/)
  assert.match(resourcePage, /updateServerResourceVisibility\(item\.id, resource\.id, visibility\)/)
  assert.match(resourcePage, /deleteServerResource\(item\.id, resource\.id\)/)
  assert.match(resourcePage, /await confirmAction\(/)
  assert.match(resourcePage, /resourceLoading \|\| resourceError \|\| verifiedClassId !== classId/)
  assert.match(resourcePage, /Retry resources/)
  assert.match(library, /validateLibraryUpload\(file, knownNames\)/)
  assert.match(library, /selected\.entries\(\)/)
  assert.match(library, /uploadProgress/)
  assert.match(library, /multiple/)
  assert.match(library, /visibilityHint\(visibility\)/)
  assert.match(library, /onShare\(selectedClass, visibility\)/)
  assert.match(library, /item\.classIds\.map\(String\)\.includes\(String\(classItem\.id\)\)/)
  assert.match(library, /await confirmAction\(/)
  assert.match(library, /event\.key === 'Escape'/)
  assert.match(library, /controls\[controls\.length - 1\]\.focus\(\)/)
  assert.match(library, /linkButtonRef\.current\?\.focus\(\)/)
  // Validate the current link safety contract, not retired help copy.
  assert.match(library, /function validLibraryLink\(value\)/)
  assert.match(library, /import \{ safeExternalHttpUrl \} from '\.\.\/lib\/safeExternalHttpUrl'/)
  assert.match(library, /return Boolean\(safeExternalHttpUrl\(value\)\)/)
  assert.match(library, /!name \|\| !validLibraryLink\(url\)/)
  assert.doesNotMatch(library, /accept="\.pdf,\.ppt,\.pptx/)
  assert.match(api, /forbidden: response\.status === 403/)
})

test('student materials must verify Django permissions, honor revocation and explain offline/stale files', () => {
  const page = readFileSync(new URL('../src/pages/StudentClassResourcesPage.jsx', import.meta.url), 'utf8')
  const source = readFileSync(new URL('../src/data/studentExperience.js', import.meta.url), 'utf8')
  assert.match(page, /const verifiedResources = verified \? resources : \[\]/)
  assert.match(page, /setVerifiedClassId\(result\.ok \? classId : ''\)/)
  assert.match(page, /setAccessRevoked\(Boolean\(result\.forbidden \|\| result\.missing\)\)/)
  assert.match(page, /Retry shared materials/)
  assert.match(page, /Checking your current access to class materials/)
  assert.match(page, /Offline ready · last downloaded/)
  assert.match(page, /cached copy may be stale/)
  assert.match(page, /View in Kakshya · not downloadable/)
  assert.match(source, /resource\.visibility === 'class-visible'/)
})

test('cached Django student resource reader rechecks permission before opening a file', () => {
  const src = readFileSync(new URL('../src/pages/StudentResourcePage.jsx', import.meta.url), 'utf8')
  assert.match(src, /verifyCleanFile = serverResourceId && !memoryResource/)
  assert.match(src, /fetchServerResource\(resourceId\)/)
  assert.match(src, /verified: Boolean\(result\.ok\)/)
  assert.match(src, /forbidden: Boolean\(result\.forbidden\)/)
  assert.match(src, /Resource access denied/)
  assert.match(src, /Retry verifying resource/)
  assert.match(src, /!resourceLookup\.verified/)
  // A saved Class Memory moment can still be read as a snapshot; it must not
  // turn into permission to fetch the current clean file.
  assert.match(src, /cleanResource \|\| memoryResource/)
})

test('preflight blocks unverified materials, suspended classes and duplicate server starts', () => {
  const p = readFileSync(new URL('../src/pages/LivePreflightPage.jsx', import.meta.url), 'utf8')
  assert.match(p, /setVerifiedClassId\(result\.ok \? classId : ''\)/)
  assert.match(p, /resourcesVerified=\{resourcesVerified\}/)
  assert.match(p, /blockedClass=\{blockedClass\}/)
  assert.match(p, /if \(startLock\.current \|\| phase !== 'preflight'\) return/)
  assert.match(p, /startLock\.current = true/)
  assert.match(p, /startLock\.current = false/)
  assert.match(p, /Retry class materials/)
  assert.match(p, /Manage materials/)
  assert.match(p, /No materials selected — start directly on a whiteboard/)
  assert.match(p, /const teachingMode = 'classroom'/)
  assert.match(p, /if \(reuseSelection && started\.resumed\)/)
})

test('live teaching end dialog and saving indicator do not modify ink persistence', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const dialog = readFileSync(new URL('../src/components/EndTeachingSessionDialog.jsx', import.meta.url), 'utf8')
  const indicator = readFileSync(new URL('../src/components/TeachingSaveIndicator.jsx', import.meta.url), 'utf8')
  assert.match(live, /<EndTeachingSessionDialog/)
  assert.match(live, /saving=\{endSaving\}/)
  assert.match(live, /<TeachingSaveIndicator state=\{memorySaveState\} \/>/)
  assert.match(live, /<TeachingSaveIndicator state=\{memorySaveState\} compact \/>/)
  assert.match(dialog, /role="dialog" aria-modal="true"/)
  assert.match(dialog, /aria-busy=\{saving\}/)
  assert.match(dialog, /onKeyDown=\{\(event\) => \{/)
  assert.match(dialog, /event\.key === 'Escape' && !saving/)
  assert.match(dialog, /cancelRef\.current\?\.focus\(\)/)
  assert.match(dialog, /aria-describedby="end-class-description"/)
  assert.match(dialog, /Save, end & review/)
  assert.match(dialog, /If saving fails, you can retry without losing work/)
  assert.match(indicator, /Save issue — changes may not be committed/)
  assert.match(live, /await liveWriteQueue\.drain\(\)/)
  assert.match(live, /stageRevisionGuard\.isConflicted\(\)/)
  assert.match(live, /annotationRevisionGuard\.isConflicted\(\)/)
  assert.match(live, /saveAnnotationsWithRevision\(liveSessionId, target\)/)
  assert.match(live, /endServerTeachingSession\(liveSessionId, \{/)
  assert.match(live, /Retry saves/)
})

test('summary only celebrates a verified Django Class Memory and supports retry', () => {
  const p = readFileSync(new URL('../src/pages/SessionSummaryPage.jsx', import.meta.url), 'utf8')
  assert.match(p, /fetchServerMemory\(memoryId\)/)
  assert.match(p, /result\.memory\?\.id === memoryId && result\.memory\?\.classId === classId/)
  assert.match(p, /verifiedServer/)
  assert.match(p, /saved = Boolean\(source\?\.memoryVersion/)
  assert.match(p, /Retry checking the save/)
  assert.match(p, /<details className="mt-5/)
  assert.match(p, /Lesson ID: \{source\.id\}/)
  assert.match(p, /aria-label="Lesson summary"/)
  assert.match(p, /aria-label="Lesson facts"/)
  assert.match(p, /Lesson saved/)
  assert.doesNotMatch(p, /Class Memory confirmed in Django|Continue next time|Added to the class notebook/)
  assert.match(p, /Review Class Memory/)
  assert.match(p, /Go to class/)
  assert.match(p, /This local demonstration is not a server-confirmed lesson/)
})

test('past lessons, chronology and cross-class reuse offer truthful review actions', () => {
  const notebook = readFileSync(new URL('../src/pages/ClassNotebookPage.jsx', import.meta.url), 'utf8')
  const memory = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  const reuse = readFileSync(new URL('../src/components/ReuseLessonAcrossClasses.jsx', import.meta.url), 'utf8')
  const reuseApi = readFileSync(new URL('../src/lib/lessonReuseApi.js', import.meta.url), 'utf8')
  assert.match(notebook, /const normalizedQuery = lessonQuery\.trim\(\)/)
  assert.match(notebook, /Review lesson/)
  assert.match(notebook, /No replayable moments · lesson record still available/)
  const reader = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(reader, /Teaching moments in chronological order/)
  assert.match(reader, /aria-label=\{momentIndex === undefined \? undefined : 'Moment ' \+ \(momentIndex \+ 1\)/)
  assert.match(reader, /Review teacher writing/)
  assert.match(memory, /<StudentClassMemoryView/)
  assert.match(reuse, /This copies material references only/)
  assert.match(reuse, /New material references: \{share/)
  assert.match(reuse, /submitLock\.current = true/)
  assert.match(reuse, /Already-attached files retain their existing visibility/)
  assert.match(reuseApi, /copied: true/)
  assert.match(reuseApi, /repeating may create duplicates/)
})

test('workspace next-action card keeps class details readable beside long lesson review titles', () => {
  const source = readFileSync(new URL('../src/pages/WorkspaceHome.jsx', import.meta.url), 'utf8')
  // Old md:grid-cols-[minmax(0,1fr)_auto] let the long Review link consume
  // the entire card, crushing "OOP" into "O…" despite plenty of screen width.
  assert.doesNotMatch(source, /md:grid-cols-\[minmax\(0,1fr\)_auto\]/)
  assert.match(source, /flex min-w-0 flex-wrap items-center justify-between gap-4/)
  assert.match(source, /<h2 className="min-w-0 break-words text-\[19px\]/)
  assert.match(source, /flex-1/)
  assert.match(source, /flex-\[1_1_270px\]/)
  assert.match(source, /sm:max-w-\[28rem\]/)
  assert.match(source, /<span className="min-w-0 truncate">Review:/)
  assert.match(source, /to=\{primaryHref\}/)
  assert.match(source, /\/memory\/' \+ latestMemory\.id/)
})

test('student class status does not present cached timetable or paused access as verified live', async () => {
  const { studentClassStatus } = await import('../src/lib/studentClassStatus.js')
  assert.equal(studentClassStatus({ operationalStatus: 'suspended', serverBacked: true }).label, 'Paused')
  assert.equal(studentClassStatus({ operationalStatus: 'archived', serverBacked: true }).label, 'Archived')
  assert.match(studentClassStatus({ serverBacked: true }, 'loading').label, /verifying/)
  assert.equal(studentClassStatus({ serverBacked: true, state: 'live' }, 'ready').label, 'Joined')
  assert.equal(studentClassStatus({ serverBacked: false, state: 'live' }).label, 'Joined')
  assert.equal(studentClassStatus({ serverBacked: false, state: 'recent' }).label, 'Recent')
})

test('student joined class list distinguishes membership, materials permission and Django outages', () => {
  const page = readFileSync(new URL('../src/pages/StudentClassesPage.jsx', import.meta.url), 'utf8')
  const data = readFileSync(new URL('../src/data/studentExperience.js', import.meta.url), 'utf8')
  assert.match(page, /getTeachingClassIds\(session\?\.userId\)/)
  assert.match(page, /View teaching classes/)
  assert.match(page, /const verified = !isDjango \|\| directory\.status === 'ready'/)
  assert.match(page, /previously loaded classes/i)
  assert.match(page, /getStudentVisibleResources\(item\.id\)/)
  assert.match(page, /resources === null \? 'Check shared materials'/)
  assert.match(page, /Retry class list/)
  assert.match(page, /Your requests will appear separately below/)
  assert.match(page, /<ClassRequestList directory=\{directory\} showEmpty \/>/)
  assert.match(data, /operationalStatus: summary\.operationalStatus \|\| 'active'/)
  assert.doesNotMatch(page, /item\.resources \|\| \[\]\)\.filter/)
})

test('student class overview verifies its latest lesson and material list before offering cached links', () => {
  const page = readFileSync(new URL('../src/pages/StudentClassPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /const memoriesVerified = !item\.serverBacked/)
  assert.match(page, /memoryState\.verified/)
  assert.match(page, /memoryState\.classId === item\.id && memoryState\.accountId === getAuthSession\(\)\?\.userId && memoryState\.verified && !memoryState\.error/)
  assert.match(page, /memoriesVerified \? \(item\.serverBacked \? memoryState\.items : getClassMemories\(item\.id\)\) : \[\]/)
  assert.match(page, /fetchStudentMemoryIndex\(classId, \{/)
  assert.match(page, /scope: 'latest', resumeId: readStudyProgress\(classId\)\?\.sessionId/)
  assert.doesNotMatch(page, /hydrateClassMemories\(/)
  assert.match(page, /Retry lessons/)
  assert.match(page, /saved on this device/)
  assert.match(page, /const resourcesVerified = !item\.serverBacked/)
  assert.match(page, /resourcesVerified \? getStudentVisibleResources\(item\.id\) : \[\]/)
  assert.match(page, /followableLessonId\(item, liveSession\?\.accountId === accountId \? liveSession : null, roomState\)/)
  assert.match(page, /setLiveSession\(result\.ok && result\.session/)
  assert.match(page, /document\.addEventListener\('visibilitychange', refreshMemories\)/)
  assert.match(page, /fetchLatestClassAnnouncement\(classId\)/)
  assert.match(page, /StudentClassAccessMessage/)
})

test('student following requires explicit opt-in for this active lesson', async () => {
  const { followableLessonId } = await import('../src/lib/studentClassStatus.js')
  const item = { id: 'math', serverBacked: true, state: 'live' }
  const session = { id: 'lesson', classId: 'math', status: 'active', followEnabled: true }
  const room = { classId: 'math', liveSessionId: 'demo', status: 'live', followEnabled: true }
  assert.equal(followableLessonId(item, session), 'lesson')
  assert.equal(followableLessonId(item, null, room), '')
  for (const change of [{ followEnabled: false }, { followEnabled: 'true' }, { followEnabled: undefined },
    { classId: 'other' }, { status: 'ended' }, { id: '' }]) {
    assert.equal(followableLessonId(item, { ...session, ...change }, room), '')
  }
  assert.equal(followableLessonId({ ...item, archived: true }, session), '')
  assert.equal(followableLessonId({ ...item, operationalStatus: 'suspended' }, session), '')
  const demo = { ...item, serverBacked: false }
  assert.equal(followableLessonId(demo, null, room), 'demo')
  assert.equal(followableLessonId(demo, null, { ...room, followEnabled: false }), '')
  assert.equal(followableLessonId(demo, null, { ...room, status: 'ended' }), '')
  const page = readFileSync(new URL('../src/pages/StudentClassPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /fetchActiveTeachingSession\(classId\)/)
  assert.match(page, /window\.setInterval\(checkLive, 12000\)/)
  assert.match(page, /liveSessionId: followId, microphone: false, camera: false/)
  assert.doesNotMatch(page, /getUserMedia|DeviceToggle|liveDefaults|setMicrophone|setCamera/)
})

test('student live stage only claims Following after current Django confirmation', () => {
  const page = readFileSync(new URL('../src/pages/StudentLiveStagePage.jsx', import.meta.url), 'utf8')
  assert.match(page, /setServerStatus\(\{ classId, phase: 'checking'/)
  assert.match(page, /result\.forbidden/)
  assert.match(page, /followableLessonId\(item, result\.session\)/)
  assert.match(page, /phase: 'unavailable'/)
  assert.match(page, /const sessionVerified = Boolean\(liveSessionId\)/)
  assert.match(page, /serverStatus\.sessionId === liveSessionId/)
  assert.match(page, /if \(!item \|\| !sessionVerified\)/)
  assert.match(page, /Retry live connection/)
  assert.match(page, /const stop = startLessonPolling\(checkTeacherStage\)/)
  assert.match(page, /active = false\s+stop\(\)/)
  assert.match(page, /if \(!sessionVerified \|\| !classId \|\| !session\?\.userId \|\| classroom\) return undefined/)
  const css = readFileSync(new URL('../src/styles/FollowLesson.css', import.meta.url), 'utf8')
  assert.match(css, /min\(100cqw, 100cqh \* var\(--follow-aspect\)\)/)
  assert.match(css, /prefers-reduced-motion: no-preference/)
  assert.match(page, /savedWritingAspect=\{writingAspect\}/)
  assert.match(page, /inkStrokePath\(stroke.points, stroke.space\)/)
  assert.match(page, /aria-label="Zoom in"/)
  assert.match(page, /footer=\{!classroom &&/)
  assert.doesNotMatch(page, /animate-pulse|TeacherPresence|setCamOn/)
  assert.doesNotMatch(page, /window\.setInterval\(\(\) => hydrateActiveLiveRoom\(classId\), 1000\)/)
})

test('student reader shows next/previous and whole-page fit while keeping advanced controls optional', () => {
  const study = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(study, /aria-label="Lesson page and moment controls"/)
  assert.match(study, /aria-label="Previous page or lesson moment"/)
  assert.match(study, /aria-label="Next page or lesson moment"/)
  assert.match(study, /fitMode === 'page' \? 'Fit lesson'/)
  assert.match(study, /Reading options · ' \+ effectiveZoom \+ '%'/)
  assert.match(study, /<details className="group min-w-0">/)
  assert.match(study, /role="group" aria-label="Fit and zoom options"/)
  assert.match(study, /Fit entire material to viewer/)
  assert.match(study, /setFitMode\('page'\)/)
  assert.match(study, /setFitMode\('width'\)/)
  assert.doesNotMatch(study, /aria-pressed=\{visibleResourceMarks\}/)
  assert.match(study, /fitMode === 'page'/)
  assert.match(study, /onClick=\{onDownload\}/)
  assert.match(study, /whiteboardBackgroundStyle\(displayedBoard\.backgroundStyle\)/)
})

test('student saved Class Memory never renders unverified cached Django snapshots', () => {
  const page = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  const student = readFileSync(new URL('../src/components/StudentClassMemoryView.jsx', import.meta.url), 'utf8')
  assert.match(page, /const memoryKey = classId \+ ':' \+ sessionId/)
  assert.match(page, /const authorizedMemory = detail\?\.ok && detail\.memory\?\.id === sessionId/)
  assert.match(page, /detail\.memory\?\.id === sessionId/)
  assert.doesNotMatch(page, /hydrateClassMemories\(/)
  assert.match(page, /detail\.memory\?\.classId === classId/)
  assert.match(page, /setVerifiedMemoryKey\(authorizedMemory \? memoryKey : ''\)/)
  assert.match(page, /setVerifiedServerMemory\(authorizedMemory \|\| null\)/)
  assert.match(page, /classItem\?\.serverBacked \? verifiedServerMemory : getClassMemory\(classId, sessionId\)/)
  assert.match(page, /scopeRef\.current === scope && scope\.isActive\(getAuthRevision\(\), memoryKey\)/)
  assert.match(page, /if \(!isCurrentScope\(scope\)\) return\s*setVerifiedServerMemory\(authorizedMemory \|\| null\)/)
  assert.match(page, /scope\.invalidate\(\)\s*unsubscribe\(\)/)
  assert.match(page, /key=\{JSON\.stringify\(\[revision, classId, sessionId, props\.audience \|\| 'student'\]\)\}/)
  assert.match(page, /scopeRef\.current\?\.invalidate\(\)[\s\S]*?setVerifiedMemoryKey\(''\)[\s\S]*?setVerifiedServerMemory\(null\)/)
  assert.match(page, /classItem\?\.serverBacked && verifiedMemoryKey !== memoryKey/)
  assert.match(page, /This saved lesson is not accessible from your account/)
  assert.match(page, /<StudentClassMemoryView/)
  assert.match(student, /readStudyProgress\(classId\)/)
  assert.match(student, /saveStudyProgress\(classId, memory\.id/)
  assert.match(student, /cleanAllowed=\{false\}/)
  assert.match(student, /downloadable=\{false\}/)
})

test('student notebook requires verified class history and keeps blank lesson records without pretending they replay', () => {
  const src = readFileSync(new URL('../src/pages/ClassNotebookPage.jsx', import.meta.url), 'utf8')
  assert.match(src, /setVerifiedClassId\(result\.ok \? classId : ''\)/)
  assert.match(src, /verifiedClassId === classId && !loading && !loadError/)
  assert.match(src, /const allMemories = memoriesVerified\s*\?\s*teacherServerHistory[\s\S]*?: getClassMemories\(classId\)\s*:\s*\[\]/)
  assert.match(src, /const memories = allMemories/)
  assert.match(src, /const playableMemories = memories\.filter/)
  assert.match(src, /const latest = !teacherView \? playableMemories\[0\]/)
  assert.match(src, /resumeMemoryPath\(classId, featuredMemory, savedPosition\)/)
  assert.match(src, /saved on this device/)
  assert.match(src, /They remain in the chronology/)
  assert.match(src, /No replayable moments · lesson record still available/)
  assert.match(src, /role="alert"/)
  assert.match(src, /Retry/)
})

test('aggregated student materials link to the exact origin class and hide failed membership fetches', () => {
  const src = readFileSync(new URL('../src/pages/SharedMaterialsPage.jsx', import.meta.url), 'utf8')
  const data = readFileSync(new URL('../src/data/studentExperience.js', import.meta.url), 'utf8')
  assert.match(src, /directory\.status === 'ready' && directory\.userId === session\?\.userId/)
  assert.match(src, /verifiedClassIds: serverIds\.filter/)
  assert.match(src, /classItem\.serverBacked && !materialStatus\.verifiedClassIds\.includes\(classItem\.id\)/)
  assert.match(src, /Unconfirmed links are hidden/)
  assert.match(src, /const materialHref = '\/student\/resources\/' \+ encodeURIComponent\(resource\.id\)/)
  assert.match(src, /encodeURIComponent\(resource\.classId\)/)
  assert.match(src, /From \{resource\.classTitle\}/)
  assert.match(src, /verifyOfflineResource\(resource\)/)
  assert.match(src, /Saved file missing/)
  assert.match(src, /Online only/)
  assert.match(src, /role="alert"/)
  assert.match(data, /getStudentResource\(resourceId, preferredClassId = ''\)/)
  assert.match(data, /String\(classItem\.id\) !== String\(preferredClassId\)/)
})

test('offline download labels depend on proven cached bytes rather than local metadata', async () => {
  const src = readFileSync(new URL('../src/lib/localDownloads.js', import.meta.url), 'utf8')
  const cache = readFileSync(new URL('../src/lib/offlineResourceCache.js', import.meta.url), 'utf8')
  const reader = readFileSync(new URL('../src/pages/StudentResourcePage.jsx', import.meta.url), 'utf8')
  const study = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const classFiles = readFileSync(new URL('../src/pages/StudentClassResourcesPage.jsx', import.meta.url), 'utf8')
  assert.match(src, /STORAGE_KEY \+ ':' \+ encodeURIComponent/)
  assert.match(src, /const verifiedCacheUrls = new Set\(\)/)
  assert.match(src, /hasCachedResourceFile\(record\.cachedUrl\)/)
  assert.match(src, /state: 'checking'/)
  assert.match(src, /state: 'unavailable'/)
  assert.match(src, /readCachedResourceFile\(status\.download\.cachedUrl\)/)
  assert.match(src, /URL\.createObjectURL\(blob\)/)
  assert.doesNotMatch(src, /const seedDownloads =/)
  assert.match(cache, /content-type/)
  assert.match(cache, /bytes\.size === 0/)
  assert.match(cache, /export async function readCachedResourceFile/)
  assert.match(reader, /verifyOfflineResource\(resource\)/)
  assert.match(reader, /openVerifiedOfflineFile\(resource\)/)
  assert.match(reader, /URL\.revokeObjectURL\(blobUrl\)/)
  assert.match(reader, /setOfflineRevision\(\(count\) => count \+ 1\)/)
  assert.match(reader, /getStudentResource\(resourceId, requestedClassId\)/)
  assert.match(study, /Open saved copy/)
  assert.match(study, /The in-app preview may need a connection/)
  assert.match(classFiles, /verifyOfflineResource\(resource\)/)
  assert.match(classFiles, /Saved file missing/)
  const { getDownloadState } = await import('../src/lib/localDownloads.js')
  assert.equal(getDownloadState({ id: 'not-saved-anywhere', access: 'downloadable' }).state, 'not-downloaded')
})

test('workspace vocabulary and contextual nav remain consistent for teaching and learning', async () => {
  const { WORKSPACE_TERMS } = await import('../src/lib/workspaceVocabulary.js')
  const shell = readFileSync(new URL('../src/components/WorkspaceShell.jsx', import.meta.url), 'utf8')
  const header = readFileSync(new URL('../src/components/ClassWorkspaceHeader.jsx', import.meta.url), 'utf8')
  const docs = readFileSync(new URL('../docs/ui-vocabulary-and-recovery.md', import.meta.url), 'utf8')
  assert.equal(WORKSPACE_TERMS.sharedMaterials, 'Shared Materials')
  assert.equal(WORKSPACE_TERMS.myLibrary, 'My Library')
  assert.equal(WORKSPACE_TERMS.classMemory, 'Class Memory')
  assert.equal(WORKSPACE_TERMS.followClass, 'Follow Class')
  assert.match(shell, /label: WORKSPACE_TERMS.sharedMaterials/)
  assert.match(shell, /label: WORKSPACE_TERMS.myLibrary/)
  assert.match(shell, /location\.pathname\.startsWith\('\/student\/classes'\)/)
  assert.match(header, /aria-label="Class breadcrumb"/)
  assert.match(header, /aria-current="page"/)
  assert.match(header, /Class code copied/)
  assert.match(header, /Class code unavailable/)
  assert.match(header, /<FeedbackToast message=\{copyError\} tone="error"/)
  assert.match(docs, /Class notebook/)
})

test('shared route panel differentiates loading, failed access, empty and retry states', () => {
  const panel = readFileSync(new URL('../src/components/RouteStatusPanel.jsx', import.meta.url), 'utf8')
  const teacher = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const student = readFileSync(new URL('../src/components/StudentClassAccessMessage.jsx', import.meta.url), 'utf8')
  const directory = readFileSync(new URL('../src/components/ClassroomLoadNotice.jsx', import.meta.url), 'utf8')
  assert.match(panel, /'filtered-empty'/)
  assert.match(panel, /offline:/)
  assert.match(panel, /forbidden:/)
  assert.match(panel, /unavailable:/)
  assert.match(panel, /aria-busy=\{loading\}/)
  assert.match(panel, /role=\{nonError \? 'status' : 'alert'\}/)
  assert.match(panel, /!\['empty', 'filtered-empty', 'archived'\]\.includes\(state\)/)
  assert.match(teacher, /<RouteStatusPanel/)
  assert.match(student, /<RouteStatusPanel/)
  assert.match(teacher, /retryLabel="Retry class access"/)
  assert.match(student, /backLabel="Back to your classes"/)
  assert.match(directory, /Previously loaded classes remain available/)
})

test('mobile navigation is a trapped and accessible dialog with focus restored on close', () => {
  const shell = readFileSync(new URL('../src/components/WorkspaceShell.jsx', import.meta.url), 'utf8')
  const endDialog = readFileSync(new URL('../src/components/EndTeachingSessionDialog.jsx', import.meta.url), 'utf8')
  assert.match(shell, /aria-modal="true" aria-label="Navigation menu"/)
  assert.match(shell, /ref=\{drawerRef\}/)
  assert.match(shell, /aria-controls="workspace-mobile-navigation"/)
  assert.match(shell, /event\.key === 'Escape'/)
  assert.match(shell, /event\.key !== 'Tab'/)
  assert.match(shell, /event\.shiftKey/)
  assert.match(shell, /document\.activeElement === first/)
  assert.match(shell, /document\.activeElement === last/)
  assert.match(shell, /closeButtonRef\.current\?\.focus\(\)/)
  assert.match(shell, /previous\?\.isConnected/)
  assert.match(shell, /mobileMenuButtonRef\.current\?\.focus\(\)/)
  assert.match(shell, /document\.body\.style\.overflow = 'hidden'/)
  assert.match(shell, /location\.pathname/)
  assert.match(shell, /accountButtonRef\.current\?\.focus\(\)/)
  assert.match(shell, /aria-controls="workspace-account-menu"/)
  assert.match(endDialog, /event\.key === 'Escape' && !saving/)
  assert.match(endDialog, /cancelRef\.current\?\.focus\(\)/)
})

test('teaching access never offers cached Django approval when status check failed', () => {
  const page = readFileSync(new URL('../src/pages/TeachingAccessPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /const verified = !isDjango \|\|/)
  assert.match(page, /check\.userId === userId && check\.status === 'ready'/)
  assert.match(page, /const teachingEnabled = verified && hasTeachingAccess\(userId\)/)
  assert.match(page, /const creationAvailable = teachingEnabled && canCreateClass\(userId\)/)
  assert.match(page, /const liveAvailable = teachingEnabled && canStartTeachingSession\(userId\)/)
  assert.match(page, /Checking server permissions/)
  assert.match(page, /Previously cached teaching access does not authorize/)
  assert.match(page, /Retry eligibility check/)
  assert.match(page, /document\.hidden \|\| refreshing/)
  const api = readFileSync(new URL('../src/lib/teachingAccessApi.js', import.meta.url), 'utf8')
  assert.match(api, /getAuthSession\(\)\?\.userId !== requestedBy/)
  assert.match(api, /Your account changed during the eligibility check/)
  assert.match(api, /Your account changed while sending the request/)
  assert.match(page, /window\.setInterval\(refresh, 30000\)/)
  assert.match(page, /<ApprovedState creationAvailable=\{creationAvailable\}/)
  assert.match(page, /Teaching is paused/)
  assert.match(page, /Your account stays in learning mode until/)
  assert.match(page, /if \(submitting\) return/)
})

test('coalesced classroom requests only share in-flight same-account same-class reads', async () => {
  const { coalesceClassroomRead } = await import('../src/lib/classroomRequestCoalescer.js')
  const { resetClassroomTimings, getClassroomTimingSummary, recordClassroomTiming } =
    await import('../src/lib/classroomPerformance.js')
  resetClassroomTimings()
  let resolveFirst
  let count = 0
  const pending = () => {
    count++
    return new Promise((resolve) => { resolveFirst = resolve })
  }
  const first = coalesceClassroomRead('active-session-request', 'same-class', pending)
  const second = coalesceClassroomRead('active-session-request', 'same-class', pending)
  assert.equal(first, second, 'same pending request should be shared')
  await Promise.resolve()
  assert.equal(count, 1)
  const independent = coalesceClassroomRead('active-session-request', 'different-class', async () => ({ ok: true }))
  assert.notEqual(independent, first)
  resolveFirst({ ok: true, session: { id: 's-1' } })
  assert.deepEqual(await first, await second)
  await independent
  const third = await coalesceClassroomRead('active-session-request', 'same-class', async () => {
    count++
    return { ok: false, forbidden: true }
  })
  assert.equal(count, 2)
  assert.equal(third.forbidden, true)
  assert.equal(recordClassroomTiming('student-stage-ready', 325, true)?.durationMs, 325)
  assert.equal(recordClassroomTiming('invalid-user-id-or-class', 325), null)
  const stats = getClassroomTimingSummary()
  const active = stats.find((item) => item.label === 'active-session-request')
  assert.equal(active.count, 3)
  assert.equal(active.failures, 1)
  assert.ok(stats.find((item) => item.label === 'student-stage-ready').p50Ms === 325)
  resetClassroomTimings()
})

test('classroom poll intervals pause hidden tabs and stop duplicate class and stage requests', () => {
  const api = readFileSync(new URL('../src/lib/teachingApi.js', import.meta.url), 'utf8')
  const files = readFileSync(new URL('../src/lib/classResourcesApi.js', import.meta.url), 'utf8')
  const student = readFileSync(new URL('../src/pages/StudentClassPage.jsx', import.meta.url), 'utf8')
  const stage = readFileSync(new URL('../src/pages/StudentLiveStagePage.jsx', import.meta.url), 'utf8')
  const guide = readFileSync(new URL('../docs/classroom-reliability-qa.md', import.meta.url), 'utf8')
  assert.match(api, /coalesceClassroomRead\('active-session-request', classId/)
  assert.match(api, /coalesceClassroomRead\('class-memories-request', classId/)
  assert.match(files, /coalesceClassroomRead\('class-materials-request', classId/)
  assert.match(student, /if \(document\.hidden \|\| checking\) return/)
  assert.match(student, /window\.setInterval\(refreshAnnouncement, 30000\)/)
  assert.match(student, /window\.setInterval\(refreshResources, 45000\)/)
  assert.match(student, /recordClassroomTiming\('student-class-ready'/)
  const scheduler = readFileSync(new URL('../src/lib/lessonPolling.js', import.meta.url), 'utf8')
  assert.match(stage, /startLessonPolling\(checkTeacherStage\)/)
  assert.match(scheduler, /page\.hidden \|\| pending/)
  assert.match(scheduler, /clock\.setTimeout/)
  assert.match(scheduler, /lessonPollDelay\(failures, result\?\.retrySeconds\)/)
  assert.match(stage, /recordClassroomTiming\('student-stage-ready'/)
  assert.match(stage, /window\.requestAnimationFrame/)
  assert.match(stage, /if \(document\.hidden \|\| !sessionVerified/)
  assert.match(stage, /document\.addEventListener\('visibilitychange', publishPresence\)/)
  assert.match(guide, /p50\/p95/)
  assert.match(guide, /PR #67/)
})

test('not-found links recover by active role without assuming class membership', async () => {
  const { describeMissingRoute } = await import('../src/lib/missingRouteRecovery.js')
  assert.equal(describeMissingRoute('/student/classes/missing/unknown', true).backTo, '/student/classes')
  assert.equal(describeMissingRoute('/classes/missing/start/unknown', true).backTo, '/classes?view=teaching')
  assert.equal(describeMissingRoute('/bad-link', true).backTo, '/classes')
  assert.equal(describeMissingRoute('/student/classes/missing', false).backTo, '/auth/login')
  const page = readFileSync(new URL('../src/pages/NotFoundPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /role="alert"/)
  const helper = readFileSync(new URL('../src/lib/missingRouteRecovery.js', import.meta.url), 'utf8')
  assert.match(helper, /A missing page does not grant class access/)
  assert.match(page, /pathname=\{location\.pathname\}/)
})

test('settings retain device-local preferences but no longer offer language selection', async () => {
  const page = readFileSync(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8')
  const shell = readFileSync(new URL('../src/components/SettingsShell.jsx', import.meta.url), 'utf8')
  const router = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const localization = readFileSync(new URL('../src/lib/localization.js', import.meta.url), 'utf8')
  const storage = readFileSync(new URL('../src/lib/localSettings.js', import.meta.url), 'utf8')
  const { translate, useLocale } = await import('../src/lib/localization.js')
  assert.match(page, /Preferences save in this browser for this account/)
  assert.match(page, /not synced to another device/)
  assert.doesNotMatch(page, /LanguageSettings|saveLocaleSettings|formatLocalePreview/)
  assert.doesNotMatch(shell, /id: 'language'/)
  assert.match(shell, /id: 'security'/)
  assert.match(router, /path="\/settings\/language".*<Navigate to="\/settings\/profile" replace/)
  assert.doesNotMatch(localization, /  ne: \{/)
  assert.equal(translate('ne', 'nav.home'), 'Home')
  assert.equal(useLocale().language, 'en')
  assert.doesNotMatch(storage, /export function saveLocaleSettings/)
  assert.match(storage, /document\.documentElement\.lang = 'en'/)
})

test('support distinguishes failed history retrieval from an empty account and permits retry', () => {
  const page = readFileSync(new URL('../src/pages/SupportPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /const \[historyError, setHistoryError\]/)
  assert.match(page, /const \[historyVerified, setHistoryVerified\]/)
  assert.match(page, /setHistoryError\(err\.message/)
  assert.match(page, /role="alert" className="p-5 text-center"/)
  assert.match(page, /Retry support history/)
  assert.match(page, /Previously loaded cases are hidden/)
  assert.match(page, /<FeedbackToast message=\{success\}/)
  assert.match(page, /if \(submitting\) return/)
})

test('route performance marks do not encode student or class identifiers', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const support = readFileSync(new URL('../src/pages/SupportPage.jsx', import.meta.url), 'utf8')
  assert.match(app, /performance\.mark\('kakshya:route-open'\)/)
  assert.doesNotMatch(app, /performance\.mark\('kakshya:route:' \+ pathname\)/)
  assert.doesNotMatch(support, /acknowledged within 1 business day/)
})

test('auth form validation handles invalid names, emails and passwords before hitting Django', async () => {
  const { validateEmail, validateLogin, validateRegistration, validatePasswordPair } =
    await import('../src/lib/authFormValidation.js')
  assert.equal(validateEmail('   '), 'Enter your email address.')
  assert.equal(validateEmail('not-an-email'), 'Enter a valid email address.')
  assert.equal(validateEmail(' valid@example.com '), '')
  const password = randomUUID().slice(0, 8)
  assert.equal(validateLogin({ identifier: '', password }), 'Enter your email or username.')
  assert.equal(validateLogin({ identifier: ' student ', password }), '')
  assert.equal(validateRegistration({ name: ' ', email: 'a@b.co', password }), 'Enter your full name.')
  assert.equal(validateRegistration({ name: 'Student', email: 'wrong', password }), 'Enter a valid email address.')
  assert.equal(validateRegistration({ name: 'Student', email: 's@b.co', password: password.slice(0, 7) }), 'Use at least 8 characters for your password.')
  assert.equal(validateRegistration({ name: 'Student', email: 's@b.co', password }), '')
  assert.equal(validatePasswordPair({ password, confirm: randomUUID() }), 'Passwords do not match.')
  assert.equal(validatePasswordPair({ password, confirm: password }), '')
})

test('public/mobile keyboard navigation and auth forms preserve honest failure/retry UX', () => {
  const publicPage = readFileSync(new URL('../src/pages/PublicLandingPage.jsx', import.meta.url), 'utf8')
  const authPages = readFileSync(new URL('../src/pages/AuthPages.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/authenticateApi.js', import.meta.url), 'utf8')
  assert.match(publicPage, /menuButtonRef\.current\?\.focus\(\)/)
  assert.match(publicPage, /aria-controls="landing-mobile-navigation"/)
  assert.match(publicPage, /aria-label="Mobile navigation"/)
  assert.match(publicPage, /event\.key !== 'Escape'/)
  assert.match(authPages, /aria-pressed=\{visible\}/)
  const signIn = readFileSync(new URL('../src/components/SignInForm.jsx', import.meta.url), 'utf8')
  assert.match(signIn, /aria-pressed=\{visible\}/)
  assert.match(authPages, /<SignInForm[\s\S]*?<GoogleSignInOption disabled=\{busy\} onBusyChange=\{setGoogleBusy\}/)
  assert.match(signIn, /\{children\}/)
  assert.match(signIn, /disabled=\{busy \|\| googleBusy \|\| !identifier.trim\(\) \|\| !password\}/)

  assert.match(authPages, /if \(busy\) return/g)
  assert.match(authPages, /validateRegistration\(\{ name, email, password \}\)/)
  assert.match(authPages, /validatePasswordPair\(\{ password, confirm \}\)/)
  assert.match(authPages, /<ErrorMessage>\{error\}<\/ErrorMessage>/)
  assert.match(api, /could not reach the authentication service/)
  assert.match(api, /csrfToken = ''/)
})

test('dormant demo-era pages and shells are removed without losing deep-link recovery', () => {
  const oldFiles = ["src/components/AppShell.jsx","src/components/StudentShell.jsx","src/pages/TeacherHome.jsx","src/pages/ClassesPage.jsx","src/pages/StudentHome.jsx","src/pages/ClassAssignmentsPage.jsx","src/pages/StudentAssignmentSubmissionPage.jsx","src/pages/StudentAssignmentsPage.jsx","src/pages/StudentDownloadsPage.jsx"]
  for (const path of oldFiles) {
    assert.equal(existsSync(new URL('../' + path, import.meta.url)), false, path + ' must remain retired')
  }
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(app, /<RetiredAssignmentsPage audience="teacher"/)
  assert.match(app, /<RetiredAssignmentsPage audience="student"/)
  assert.match(app, /path="\/student\/downloads" element=\{<RequireAuth><Navigate to="\/materials"/)
  assert.doesNotMatch(app, /import[^\n]*\/(?:TeacherHome|StudentHome|ClassesPage|StudentDownloadsPage|StudentShell|AppShell)(?:['".]|$)/)
  const guide = readFileSync(new URL('../docs/dormant-ui-retirement.md', import.meta.url), 'utf8')
  assert.match(guide, /WorkspaceShell/)
  assert.match(guide, /RetiredAssignmentsPage/)
})

test('staff keeps explicit confirmation in both redesigned and legacy operations', () => {
  const legacy = readFileSync(new URL('../src/pages/AdminSubscriptionsLegacyPage.jsx', import.meta.url), 'utf8')
  const detail = readFileSync(new URL('../src/components/InstitutionDetailPanel.jsx', import.meta.url), 'utf8')
  const reviewer = readFileSync(new URL('../src/components/InstitutionAccessReviewPanel.jsx', import.meta.url), 'utf8')
  const cases = readFileSync(new URL('../src/pages/AdminSupportCasesPage.jsx', import.meta.url), 'utf8')
  const requests = readFileSync(new URL('../src/pages/AdminTeachingRequestsPage.jsx', import.meta.url), 'utf8')
  const users = readFileSync(new URL('../src/pages/AdminUserManagePage.jsx', import.meta.url), 'utf8')
  assert.match(legacy, /Remove this teacher from the institution/)
  assert.match(legacy, /Pausing, canceling or expiring a subscription/)
  assert.match(legacy, /Reduce teacher seat capacity/)
  assert.match(detail, /from this institution/)
  assert.match(detail, /removeTeacher\(teacher\)/)
  assert.match(detail, /await confirmAction/)
  assert.match(reviewer, /Issue institutional access for/)
  assert.match(reviewer, /Approve and issue access/)
  assert.match(cases, /Mark this support case resolved/)
  assert.match(requests, /This enables teacher-only class operations/)
  assert.match(users, /if \(busy\) return/)
  assert.match(cases, /<FeedbackToast message=\{actionError\} tone="error"/)
  const toast = readFileSync(new URL('../src/components/FeedbackToast.jsx', import.meta.url), 'utf8')
  assert.match(toast, /role=\{tone === 'error' \? 'alert' : 'status'\}/)
})

test('public lesson motion respects both preferences and uses normalized SVG lengths', () => {
  const motion = readFileSync(new URL('../src/components/landing/lessonMotion.js', import.meta.url), 'utf8')
  const art = readFileSync(new URL('../src/components/landing/LessonArt.jsx', import.meta.url), 'utf8')
  assert.match(motion, /prefers-reduced-motion: reduce/)
  assert.match(motion, /root.dataset.reducedMotion === 'true'/)
  assert.match(motion, /\.interrupt\(\)/)
  assert.match(art, /pathLength="1"/)
  assert.doesNotMatch(art + motion, /getTotalLength/)
})

test('sample lesson keeps annotations visible and erases between point samples', async () => {
  const { boardView, readerView, touchesStroke } = await import('../src/components/landing/lessonGeometry.js')
  for (const [width, height, expanded] of [[390, 287, false], [1280, 400, false], [390, 780, true]]) {
    const [x, y, w, h] = boardView(width, height, expanded)
    assert.ok(x <= 408 && x + w >= 835 && y <= 39 && y + h >= 286)
    const stroke = { points: [[x, y], [x+w, y+h]], weight: 4 }
    const [left, top, span, tall] = readerView(width < 700, [stroke])
    assert.ok(left < x && top < y && left + span > x + w && top + tall > y + h)
    assert.ok(touchesStroke(stroke, [x+w/2, y+h/2]))
    assert.equal(touchesStroke(stroke, [x, y+h]), false)
  }
})

test('shared notebook combines search and local dates without changing source records', async () => {
  const { notebookResults } = await import('../src/lib/notebookLessons.js')
  const list = [
    { topic: 'Heights and distances', endedAt: '2026-12-18T10:00:00' },
    { topic: 'Right triangles', endedAt: '2026-12-18T09:00:00' },
    { topic: 'The tangent ratio', endedAt: '2026-12-17T10:00:00' },
  ]
  const results = (query, day) => notebookResults(list, item => item.topic, query, day)
  assert.deepEqual(results('', '').grouped.map(g => g.memories.length), [2, 1])
  assert.deepEqual(results('heights', '2026-12-18').visibleMemories, [list[0]])
  assert.deepEqual(results('heights', '2026-12-17').visibleMemories, [])
  assert.equal(list.length, 3)
})

test('staff-impact review requires explicit consequence copy', async () => {
  const { describeAdminImpact } = await import('../src/lib/adminImpactReview.js')
  assert.match(describeAdminImpact('remove-roster-member', { subject: 'Sita' }), /institutional seat/)
  assert.match(describeAdminImpact('institution-status', { subject: 'School', after: 'paused' }), /Pause School/)
  assert.match(describeAdminImpact('create-subscription', { subject: 'School', after: 'institution' }), /commercial and seat-access/)
  assert.match(describeAdminImpact('subscription-update', {
    subject: 'School', field: 'teacher_seats', before: 4, after: 2,
  }), /teacher seats for School from "4" to "2"/)
  assert.match(describeAdminImpact('class-moderation', { subject: 'Math', before: 'active', after: 'suspended' }), /stops active teaching sessions/)
  assert.throws(() => describeAdminImpact('unknown'), /Unknown admin action/)
})

test('admin audit does not misrepresent failed fetch as empty history', () => {
  const audit = readFileSync(new URL('../src/pages/AdminAuditPage.jsx', import.meta.url), 'utf8')
  const subs = readFileSync(new URL('../src/pages/AdminSubscriptionsPage.jsx', import.meta.url), 'utf8')
  const legacy = readFileSync(new URL('../src/pages/AdminSubscriptionsLegacyPage.jsx', import.meta.url), 'utf8')
  const classes = readFileSync(new URL('../src/pages/AdminClassesPage.jsx', import.meta.url), 'utf8')
  const users = readFileSync(new URL('../src/pages/AdminUsersPage.jsx', import.meta.url), 'utf8')
  assert.match(audit, /Could not verify the audit log/)
  assert.match(audit, /Retry audit log/)
  assert.match(audit, /loading \? \(/)
  assert.match(legacy, /describeAdminImpact\('create-subscription'/)
  assert.match(legacy, /describeAdminImpact\('institution-status'/)
  assert.match(legacy, /event\.currentTarget\.value = currentValue/)
  assert.match(subs, /Could not load institution records/)
  assert.match(subs, /Check your session or backend and retry/)
  assert.match(classes, /describeAdminImpact\('class-moderation'/)
  assert.match(users, /Account access change saved for/)
})

test('stylus cancellation and palm contacts cannot persist ghost ink', async () => {
  const { canStartInkPointer, shouldCommitInkStroke, inkStrokePath } =
    await import('../src/lib/inkStroke.js')
  assert.equal(canStartInkPointer({ pointerType: 'pen', isPrimary: true, button: 0 }), true)
  assert.equal(canStartInkPointer({ pointerType: 'touch', isPrimary: true, button: 0 }), true)
  assert.equal(canStartInkPointer({ pointerType: 'mouse', button: 0 }), true)
  assert.equal(canStartInkPointer({ pointerType: 'pen', isPrimary: false, button: 0 }), false)
  assert.equal(canStartInkPointer({ pointerType: 'touch', isPrimary: false, button: 0 }), false)
  assert.equal(canStartInkPointer({ pointerType: 'pen', isPrimary: true, button: 2 }), false)
  assert.equal(canStartInkPointer({ pointerType: 'mouse', button: 2 }), false)
  assert.equal(canStartInkPointer(null), false)

  assert.equal(shouldCommitInkStroke({ type: 'pointerup' }), true)
  for (const type of ['pointercancel', 'lostpointercapture', 'pointerleave', 'pointermove']) {
    assert.equal(shouldCommitInkStroke({ type }), false, type)
  }
  assert.equal(shouldCommitInkStroke(undefined), false)
  assert.match(inkStrokePath([{ x: 150, y: 220 }, { x: 460, y: 450 }]), /L 460 450$/)

  const teaching = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(teaching, /if \(!canStartInkPointer\(event\)\) return/)
  assert.match(teaching, /const committed = shouldCommitInkStroke\(event\)/)
  assert.match(teaching, /if \(committed && stroke\.points\.length > 0\)/)
  assert.match(teaching, /onPointerCancel=\{stopDrawing\}/)
  assert.match(teaching, /onLostPointerCapture=\{stopDrawing\}/)
  assert.match(teaching, /draft && draft\.pointerId === event\.pointerId/)
  assert.match(teaching, /event\.isPrimary !== false && \(event\.buttons & 1\) === 1/)
  assert.match(teaching, /if \(tool === 'eraser' && stageActive && shouldCommitInkStroke\(event\)\) \{[\s\S]*?onEraseCommit\(eraser\.edited\)/)
})


test('a reused lesson material order is editable without mutating past memory', async () => {
  const { moveSelectedLessonResource, resolveLessonReuseSelection } = await import('../src/lib/lessonReuse.js')
  const request = { classId: 'class-a', memoryId: 'memory-a', resourceIds: ['slide-2', 'slide-1', 'missing', 'slide-2'] }
  const resources = [{ id: 'slide-1' }, { id: 'slide-2' }]
  const selection = resolveLessonReuseSelection(request, 'class-a', resources)
  assert.deepEqual(selection.selectedIds, ['slide-2', 'slide-1'])
  assert.equal(selection.unavailableCount, 1)
  const reordered = moveSelectedLessonResource(selection.selectedIds, 'slide-1', 'up')
  assert.deepEqual(reordered, ['slide-1', 'slide-2'])
  assert.deepEqual(selection.selectedIds, ['slide-2', 'slide-1'])
  assert.deepEqual(request.resourceIds, ['slide-2', 'slide-1', 'missing', 'slide-2'])
  assert.strictEqual(moveSelectedLessonResource(reordered, 'slide-1', 'up'), reordered)
  assert.strictEqual(moveSelectedLessonResource(reordered, 'missing', 'up'), reordered)
  assert.deepEqual(moveSelectedLessonResource(reordered, 'slide-1', 'down'), ['slide-2', 'slide-1'])
  assert.strictEqual(moveSelectedLessonResource(reordered, 'slide-1', 'sideways'), reordered)
  const page = readFileSync(new URL('../src/pages/LivePreflightPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /Teaching material order/)
  assert.match(page, /aria-label="Selected material teaching order"/)
  assert.match(page, /moveSelectedLessonResource\(source, resourceId, direction\)/)
  assert.match(page, /const source = !wasEdited && !current\.length \? initialFallback : current/)
  assert.match(page, /const effectiveSelectedResources =/)
  assert.match(page, /resources: effectiveSelectedResources/)
  assert.match(page, /checked=\{effectiveSelectedResources\.includes\(resource\.id\)\}/)
})

test('Class Memory section and individual resource visit navigation support keyboard shortcuts', () => {
  const page = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(page, /function handleSectionKeyboard\(event\)/)
  assert.match(page, /function handleMomentKeyboard\(event\)/)
  assert.match(page, /onKeyDown=\{handleMomentKeyboard\}/)
  assert.match(page, /data-moment-index=\{momentIndex\}/)
  assert.match(page, /case 'ArrowRight'/)
  assert.match(page, /case 'ArrowLeft'/)
  assert.match(page, /case 'Home'/)
  assert.match(page, /case 'End'/)
  assert.match(page, /querySelectorAll\('button\[data-moment-index\]'\)\[index\]\?\.focus\(\)/)
  assert.match(page, /event\.stopPropagation\(\)/)
  assert.match(page, /if \(toolsDialogRef\.current\?\.open \|\| toolsHistoryRef\.current\?\.open \|\| viewOptionsRef\.current\?\.open\) return/)
})


test('teacher-authored moment notes are separate from immutable Class Memory and private', () => {
  const page = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/memoryBookmarksApi.js', import.meta.url), 'utf8')
  assert.match(page, /Teacher moment bookmarks/)
  assert.match(page, /teacherView && memory\?\.serverBacked && trace\.length/)
  assert.match(page, /saveTeacherMemoryBookmark\(memory\.id, activeMoment, topicLabel\.trim\(\)\)/)
  assert.match(page, /setActiveMoment\(bookmark\.moment_index\)/)
  assert.match(page, /Remove bookmark/)
  assert.match(api, /method: 'POST', csrf: true/)
  assert.match(api, /method: 'DELETE', csrf: true/)
})


test('bookmark writes do not update a different lesson after navigation', () => {
  const page = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /scopeRef\.current === scope && scope\.isActive\(getAuthRevision\(\), memoryKey\)/)
  assert.match(page, /scope\.invalidate\(\)\s*unsubscribe\(\)/)
  const save = page.slice(page.indexOf('async function saveTopicMarker()'), page.indexOf('async function deleteTopicMarker('))
  const remove = page.slice(page.indexOf('async function deleteTopicMarker('), page.indexOf('const classSubject ='))
  for (const [action, write] of [[save, 'await saveTeacherMemoryBookmark('], [remove, 'await removeTeacherMemoryBookmark(']]) {
    const captured = action.indexOf('const scope = scopeRef.current')
    const before = action.indexOf('if (!isCurrentScope(scope)) return')
    const sent = action.indexOf(write)
    const after = action.indexOf('if (!isCurrentScope(scope)) return', sent)
    const applied = action.indexOf('setTopicBookmarks(')
    assert.ok(captured >= 0 && captured < before && before < sent && sent < after && after < applied,
      'each write must capture its verification scope and check it before dispatch and before applying the response')
  }
  assert.match(page, /setTopicLabel\(''\)\s+setTopicBookmarks\(\[\]\)\s+setBookmarkError\(''\)\s+setBookmarkBusy\(false\)\s+setBookmarkLoading\(false\)\s+\}, \[memoryKey, verificationRevision, verifiedMemoryKey\]/)
})


test('server classroom ink waits for Django hydration before accepting strokes', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(
    live,
    /mode !== 'screen' && \(!serverBacked \|\| serverHydrated\) \? \(/,
    'the annotation layer must not accept input while persisted annotations are loading',
  )
  assert.match(live, /Restoring the lesson and saved handwriting from Django/)
  assert.match(live, /setServerHydrated\(true\)/)
})


test('class materials provide teacher-only rename with accurate save/error and authorized previews', () => {
  const page = readFileSync(new URL('../src/pages/ClassResourcesPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/classResourcesApi.js', import.meta.url), 'utf8')
  assert.match(api, /export async function renameServerClassResource/)
  assert.match(api, /method: 'PATCH', csrf: true, body: \{ name: trimmed \}/)
  assert.match(api, /upsertServerClassResource\(classId \|\| resource\.classId, resource\)/)
  assert.match(page, /canEdit \? \(/)
  assert.match(page, /onClick=\{\(\) => onRename\(item\)\}/)
  assert.match(page, /role="dialog" aria-modal="true" aria-label="Rename class material"/)
  assert.match(page, /\{renameError \? <p role="alert"/)
  assert.match(page, /resourceId=\{previewResource\.id\}/)
  assert.match(page, /onDocumentInfo=\{handlePreviewInfo\}/)
  assert.match(page, /aria-label="Close class material preview"/)
  assert.match(page, /item\.serverBacked && item\.type !== 'link'/)
})


test('Django-backed teaching navigation is disabled until the authoritative lesson is restored', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /const stageNavigationReady = !serverBacked \|\| serverHydrated/)
  assert.match(live, /navigationDisabled=\{!stageNavigationReady\}/)
  assert.match(live, /disabled=\{navigationDisabled\}/)
  assert.match(live, /function selectResource\(resourceId\) \{\s+\/\/[^\n]*\n[^\n]*\n\s+if \(serverBacked && !serverHydrated\) return/)
  assert.match(live, /function openWhiteboard\(boardId = activeBoardId\) \{\s+if \(serverBacked && !serverHydrated\) return/)
  assert.match(live, /disabled=\{navigationDisabled \|\| !materialsCount\}/)
  const presentAction = live.match(/const showPresentation = useCallback\(\(\) => \{([\s\S]*?)\n  \}, \[resources\.length\]\)/)?.[1]
  assert.ok(presentAction, 'Present callback must exist and track resource availability')
  assert.match(presentAction, /if \(!resources\.length\) return/)
  assert.match(live, /onPresent=\{\(\) => \{ if \(stageNavigationReady\) showPresentation\(\) \}\}/)
})


test('fast stage switches flush the latest departing ink and never show stale Saved state', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /latestDraftRef\.current\?\.annotations\?\.\[previous\.key\]/)
  assert.match(live, /saveAnnotationsWithRevision\(liveSessionId, departingTarget\)/)
  // Pen and eraser now share a per-target annotation snapshot editor.
  // Every committed edit updates the latest page-exit draft *synchronously*
  // and marks Django saving before the next debounce or stage navigation.
  const addStroke = live.match(/function addStroke\(stroke\) \{([\s\S]*?)\n  \}/)?.[1]
  assert.ok(addStroke, 'The teacher pen handler must exist')
  assert.match(addStroke, /commitAnnotationEdit\(\[\.\.\.before, stroke\]\)/)
  const edit = live.match(/function commitAnnotationEdit\(nextStrokes, key = currentAnnotationKey\) \{([\s\S]*?)\n  \}/)?.[1]
  assert.ok(edit, 'The shared pen/eraser snapshot editor must exist')
  assert.match(edit, /installAnnotationSnapshot\(key, nextStrokes\)/)
  const snapshot = live.match(/function installAnnotationSnapshot\(key, strokes\) \{([\s\S]*?)\n  \}/)?.[1]
  assert.ok(snapshot, 'The latest ink snapshot installer must exist')
  assert.match(snapshot, /annotationsRef\.current = next/)
  assert.match(snapshot, /latestDraftRef\.current\.annotations = next/)
  assert.match(snapshot, /setAnnotations\(next\)/)
  assert.match(snapshot, /if \(serverBacked\) \{/)
  assert.match(snapshot, /setMemorySaveState\(\(state\) => state === 'error' \? state : 'saving'\)/)
})


test('projector focus keeps save, exit and finish outside the drawing controls', () => {
  const dock = readFileSync(new URL('../src/components/BoardSessionDock.jsx', import.meta.url), 'utf8')
  assert.match(dock, /board-drawing-controls[^>]+ref=\{setDockTarget\}\s*\/>/)
  assert.match(dock, /board-session-actions[\s\S]*?\{saveIndicator\}[\s\S]*?aria-label="Exit presentation focus"[\s\S]*?onClick=\{onFinish\}/)
  assert.match(dock, /ref=\{focusExitButtonRef\}/)
  assert.match(dock, /disabled=\{!canFinish\}/)
})

test('projector focus reuses the same toolbar portal and writing frame', () => {
  const source = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.equal(source.match(/<BoardSessionDock/g)?.length, 1)
  assert.match(source, /createPortal\(toolbar, dockTarget\)/)
  assert.match(source, /boardDock=\{classroomTeaching\} dockTarget=\{dockTarget\}/)
  assert.match(source, /saveIndicator=\{<TeachingSaveIndicator state=\{memorySaveState\} compact \/>\}/)
  assert.match(source, /onToggleFollow: \(\) => setFollowEnabled/)
  assert.match(source, /classroomTeaching \? 'p-0 '/)
  // A single stage ref/layout fit is shared by normal and focus mode: no
  // independent slide zoom that would shift saved workspace-v2 ink.
  assert.doesNotMatch(source, /focusSlideZoom|transformSlideOnly/)
})

test('real uploaded PPTX in live projector is not capped at a 780px demo-card width', () => {
  const surface = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  const pptx = readFileSync(new URL('../src/components/ResourceDocumentSurface.jsx', import.meta.url), 'utf8')
  const projector = readFileSync(new URL('../tests/browser_projector_scaling.py', import.meta.url), 'utf8')
  assert.match(surface, /reading \|\| isServerResourceId\(snapshot\.resourceId\)/)
  assert.match(surface, /if \(snapshot\.format === 'resource-placeholder'/)
  assert.match(pptx, /data-pptx-slide/)
  assert.match(projector, /test_uploaded_pptx_uses_full_slide_frame_in_live_focus/)
  assert.match(projector, /rect\["width"\]\s*\/\s*bounds\["width"\]/)
  assert.match(projector, /count >= 3/)
  assert.match(projector, /deck\.width \/ stage\.width <= \.95/)
})

test('Windows stylus contact suppresses palms but preserves finger-only drawing', () => {
  const activity = { activePointerId: 23, lastSeen: 1000 }
  const pen = { pointerType: 'pen', pointerId: 23, isPrimary: true, button: 0 }
  const palm = { pointerType: 'touch', pointerId: 31, isPrimary: true, button: 0 }
  const finger = { pointerType: 'touch', pointerId: 47, isPrimary: true, button: 0 }
  assert.equal(ink.isPalmContactNearPen(pen, activity, 1010), false)
  assert.equal(ink.isPalmContactNearPen({ pointerType: 'mouse' }, activity, 1010), false)
  assert.equal(ink.isPalmContactNearPen(palm, activity, 1010), true,
    'a palm can be primary in a separate touch pointer stream')
  activity.activePointerId = null
  assert.equal(ink.isPalmContactNearPen(palm, activity, 1650), true)
  assert.equal(ink.isPalmContactNearPen(finger, activity, 1900), false,
    'intentional finger input should resume after the proximity window')
  assert.equal(ink.isPalmContactNearPen(finger, activity, 2000), false)
  assert.equal(ink.isPalmContactNearPen(finger, { lastSeen: 0 }, 2000), false)
  assert.equal(ink.isPalmContactNearPen(finger, null, 2000), false)

  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /onPointerEnter=\{observePen\}/)
  assert.match(live, /if \(isPalmContactNearPen\(event, penActivityRef\.current\)\) return/)
  assert.match(live, /const touch = draftRef\.current/)
  assert.match(live, /if \(touch\?\.pointerType === 'touch'\)/)
  assert.match(live, /event\.currentTarget\.releasePointerCapture\(touch\.pointerId\)/)
  assert.match(live, /onPointerCancel=\{stopDrawing\}/)
  assert.match(live, /onLostPointerCapture=\{stopDrawing\}/)
})


test('PDFs render as private PDF.js canvases without native Firefox or Chrome toolbar', () => {
  const surface = readFileSync(new URL('../src/components/ResourceDocumentSurface.jsx', import.meta.url), 'utf8')
  const renderer = readFileSync(new URL('../src/lib/pdfCanvasRenderer.js', import.meta.url), 'utf8')
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(packageJson.dependencies['pdfjs-dist'], '4.10.38')
  assert.match(renderer, /pdfjs-dist\/build\/pdf\.worker\.min\.mjs\?url/)
  assert.match(renderer, /GlobalWorkerOptions\.workerSrc = pdfWorkerUrl/)
  assert.match(renderer, /getDocument\(\{\s*url: fileUrl,\s*withCredentials: true,\s*isEvalSupported: false,\s*enableXfa: false,\s*\}\)/)
  assert.match(renderer, /if \(!userId\)/)
  assert.match(renderer, /MAX_CACHED_DOCUMENTS = 3/)
  const raster = readFileSync(new URL('../src/lib/pdfPageRaster.js', import.meta.url), 'utf8')
  assert.match(renderer, /renderPdfPageRaster as renderProtectedPdfPage/)
  assert.match(raster, /canvas\.width = width/)
  assert.match(raster, /width \* height > PDF_MAX_RASTER_PIXELS/)
  assert.match(surface, /<canvas[\s\S]*?aria-label=\{preview\.name \+ ' page ' \+ page\}/)
  assert.match(surface, /data-pdf-state=\{error \? 'error' : ready \? 'ready' : 'loading'\}/)
  assert.doesNotMatch(surface, /<iframe\b/, 'No nested browser PDF toolbar may be rendered')
  assert.doesNotMatch(surface, /toolbar=0/, 'Do not rely on unsupported PDF URL fragments')
})

test('institution lesson uses the actual student Class Memory reader with scoped material previews', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const overview = readFileSync(new URL('../src/pages/InstitutionPage.jsx', import.meta.url), 'utf8')
  const reader = readFileSync(new URL('../src/pages/InstitutionLessonReaderPage.jsx', import.meta.url), 'utf8')
  const shared = readFileSync(new URL('../src/components/StudentClassMemoryView.jsx', import.meta.url), 'utf8')
  const study = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const surface = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  const document = readFileSync(new URL('../src/components/ResourceDocumentSurface.jsx', import.meta.url), 'utf8')

  assert.match(app, /path="\/institutions\/:orgId\/memories\/:memoryId\/read"/)
  assert.match(overview, /View full Class Memory/)
  assert.match(reader, /<StudentClassMemoryView/)
  assert.match(reader, /rememberPosition=\{false\}/)
  assert.match(reader, /previewLoader=\{previewLoader\}/)
  assert.match(reader, /readerContext="Institution oversight · Read-only Class Memory"/)
  assert.doesNotMatch(reader, /teacherTools=/)
  assert.match(shared, /previewLoader=\{previewLoader\}/)
  assert.match(study, /<TeachingContextSurface[\s\S]*?previewLoader=\{previewLoader\}/)
  assert.match(surface, /<ResourceDocumentSurface[\s\S]*?previewLoader=\{previewLoader\}/)
  assert.match(document, /previewLoader\(resourceId, \{ refresh: retryCount > 0 \}\)/)
  assert.doesNotMatch(reader, /fetchServerMemory\(|hydrateClassMemories\(/,
    'Institution inspection must not bypass scoped permissions using the student endpoints')
})

test('institution workspace separates overview, people, and classes without exposing all forms by default', () => {
  const page = readFileSync(new URL('../src/pages/InstitutionPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /mode="study"/, 'institution area should not display generic class-creation header')
  assert.match(page, /id: 'overview', text: 'Overview'/)
  assert.match(page, /id: 'people', text: 'People'/)
  assert.match(page, /id: 'academics', text: 'Academics'/)
  assert.match(page, /activeTab === 'overview'/)
  assert.match(page, /activeTab === 'people'/)
  assert.match(page, /activeTab === 'classes'/)
  assert.match(page, /openModal\('create-person'\)/)
  assert.match(page, /openModal\('create-class'\)/)
  assert.match(page, /modal === 'invite-person'/)
  assert.match(page, /role="dialog" aria-modal="true"/)
  assert.match(page, /modal === 'credentials' && issued/)
  assert.match(page, /modal !== 'credentials' && event.target === event.currentTarget && event.button === 0/)
  assert.match(page, /event.currentTarget.getBoundingClientRect\(\)/)
  assert.match(page, /event.clientX < bounds.left \|\| event.clientX > bounds.right/)
  assert.match(page, /event.clientY < bounds.top \|\| event.clientY > bounds.bottom\) closeModal\(\)/)
  assert.match(page, /aria-label=\{'View full Class Memory: ' \+ item.title\}/)
  assert.match(page, /aria-label="Pending institution invitations"/)
})

test('workspace usability keeps advanced teacher controls optional and rosters focused', () => {
  const prep = readFileSync(new URL('../src/pages/LivePreflightPage.jsx', import.meta.url), 'utf8')
  const roster = readFileSync(new URL('../src/pages/ClassStudentsPage.jsx', import.meta.url), 'utf8')
  const home = readFileSync(new URL('../src/pages/WorkspaceHome.jsx', import.meta.url), 'utf8')
  const browser = readFileSync(new URL('./browser_teaching_vision.py', import.meta.url), 'utf8')
  assert.match(prep, /<details className="group border-t border-line px-5 py-3">/)
  assert.match(prep, /Teaching material order/)
  assert.match(prep, /Selected material teaching order/)
  assert.match(prep, /Teaching order: \{selectedInOrder\[0\]\.name\}/)
  assert.match(prep, /Checking class materials before teaching/)
  assert.match(prep, /moveResource\(resource.id, 'up'\)/)
  assert.match(prep, /moveResource\(resource.id, 'down'\)/)
  assert.match(browser, /get_by_text\("Teaching material order", exact=True\)\.click\(\)/)

  assert.match(roster, /<details className="group mt-4/)
  assert.match(roster, /Invite or add students/)
  assert.match(roster, /InvitePanel item=\{item\}/)
  assert.match(roster, /!institutionManaged && requests\.length > 0/)
  assert.match(roster, /readOnly=\{institutionManaged\}/)
  assert.match(roster, /No matching students/)
  assert.match(roster, /No students enrolled yet/)
  assert.match(roster, /Add your first student/)
  assert.match(roster, /rosterLoading \? 'Loading class roster/)
  assert.match(home, /workspace-greeting relative mb-4/)
  assert.match(home, /<FocusPanel focus=\{focus\}/)
})

test('saved teaching memory shows the real lesson before optional teacher tools', () => {
  const page = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  const reader = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(page, /const teacherTools = teacherView &&/)
  assert.match(page, /aria-label="Optional lesson actions"/)
  assert.match(reader, /<dialog ref=\{toolsDialogRef\}/)
  assert.match(reader, /teacherTools && <button/)
  assert.ok(reader.indexOf('aria-label="Saved teaching content"') < reader.indexOf('<dialog ref={toolsDialogRef}'))
  assert.match(page, /<summary[^>]*>[\s\S]*?Reuse lesson materials/)
  assert.match(page, /<summary[^>]*>[\s\S]*?Teaching bookmarks/)
  assert.match(page, /aria-label="Teacher moment bookmarks"/)
  assert.match(reader, /<TeachingContextSurface\s+key=\{String\(activeResourceId\) \+ ':' \+ displayPage\}\s+artifact=\{replayArtifact\}/)
  assert.match(reader, /const replayArtifact = capturedStep \? \{\.\.\.displayedArtifact, strokes: capturedStep\.strokes\} : displayedArtifact/)
  assert.match(reader, /replayCheckpoints\(selectedVersion\?\.session, selectedMoment\?\.entry\)/)
  assert.match(reader, /<MemoryWhiteboard board=\{displayedBoard\}/)
  assert.match(page, /saveTeacherMemoryBookmark\(memory\.id, activeMoment, topicLabel\.trim\(\)\)/)
})

test('material management separates viewing from changes and makes class attachment a single decision', () => {
  const library = readFileSync(new URL('../src/pages/LibraryPage.jsx', import.meta.url), 'utf8')
  const classResources = readFileSync(new URL('../src/pages/ClassResourcesPage.jsx', import.meta.url), 'utf8')

  assert.match(library, /Add to class/)
  assert.match(library, /Choose a class/)
  assert.match(library, /onShare\(selectedClass, visibility\)/)
  assert.match(library, /disabled=\{!selectedClass \|\| Boolean\(sharingClassId\)\}/)
  assert.match(library, /visibilityHint\(visibility\)/)
  assert.match(library, /const directory = useClassroomDirectory\(\)/)
  assert.match(library, /\[session\?\.userId, directory\.revision\]/)
  assert.match(library, /directoryStatus === 'loading'/)
  assert.match(library, /directoryStatus === 'error'/)
  assert.match(library, /<ClassroomLoadNotice directory=\{directory\} compact \/>/)
  assert.match(library, /useState\('teacher-private'\)/,
    'Do not silently change the conservative student access default')
  assert.match(classResources, /aria-label=\{'Manage ' \+ item\.name\}/)
  assert.match(classResources, /aria-expanded=\{manageOpen\}/)
  assert.match(classResources, /canEdit && manageOpen/)
  assert.match(classResources, /event\.currentTarget\.value = item\.visibility \|\| 'teacher-private'/)
  assert.match(classResources, /onVisibility\(item, requested\)/)
  assert.match(classResources, /onRename\(item\)/)
  assert.match(classResources, /onRemove\(item\)/)
  assert.match(classResources, /onPreview\(item\)/)
  assert.match(classResources, /Use in class/)
})

test('ported homepage text describes the supported in-person classroom workflow', () => {
  const page = readFileSync(new URL('../src/pages/PublicLandingPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /Teach with slides, PDFs and a whiteboard/)
  assert.match(page, /revisit your annotations in Class Notebook/)
  assert.match(page, /Teaching on a shared screen/)
  assert.doesNotMatch(page, /Teach in the room, online, or both/)
})

test('ported readability tokens and student material filters are present', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  const materials = readFileSync(new URL('../src/pages/SharedMaterialsPage.jsx', import.meta.url), 'utf8')
  const section = css.split('.ui-page {')[1]?.split('}')[0] || ''
  for (const token of ['--ui-text-meta: 13px', '--ui-text-label: 14px', '--ui-text-body: 15px']) {
    assert.ok(section.includes(token), 'Missing readable page token: ' + token)
  }
  assert.match(materials, /aria-label="Filter materials by class" value=\{selectedClass\}/)
  assert.match(materials, /aria-label="Filter materials by type" value=\{typeFilter\}/)
  assert.match(materials, /onClick=\{clearFilters\}/)
  assert.match(materials, /<div className="files-row" aria-disabled="true"/)
  assert.match(materials, /<Link className="files-row" to=\{materialHref\}/)
})

test('Security settings use authenticated server APIs and preserve failed logout', () => {
  const shell = readFileSync(new URL('../src/components/SettingsShell.jsx', import.meta.url), 'utf8')
  const settingsPage = readFileSync(new URL('../src/pages/SettingsPage.jsx', import.meta.url), 'utf8')
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const component = readFileSync(new URL('../src/components/SecuritySettings.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/authenticateApi.js', import.meta.url), 'utf8')
  const backend = readFileSync(new URL('../backend/authenticate/views.py', import.meta.url), 'utf8')
  assert.match(shell, /id: 'security', icon: KeyRound/)
  assert.match(app, /path="\/settings\/security" element=\{<RequireAuth>/)
  assert.match(settingsPage, /<SecuritySettings \/>/)
  assert.match(component, /authSource === 'django'/)
  assert.match(component, /await changeKakshyaPassword/)
  assert.match(component, /account\?\.pendingEmail\s*\? 'Password changed\. You are still signed in\. Request your email change again in Profile\.'/)
  assert.match(component, /await requestKakshya\('\/api\/auth\/logout\/'/)
  assert.match(component, /if \(!response\.ok\) throw new Error/)
  assert.match(component, /clearAuthenticatedSession\(\)/)
  assert.match(api, /'\/api\/auth\/change-password\/'/)
  const change = backend.split('class ChangePasswordView(')[1].split('\nclass ')[0]
  assert.match(change, /if not current_account_authority\(request.user, user\) or not user\.check_password\(current_password\):\s+return Response\(/)
  assert.match(change, /if user\.check_password\(new_password\):\s+return Response\([\s\S]*?status=status\.HTTP_400_BAD_REQUEST/)
  const verify = change.indexOf('if not current_account_authority(request.user, user) or not user.check_password(current_password)')
  const reuse = change.indexOf('if user.check_password(new_password)')
  const validate = change.indexOf('validate_password(new_password, user=user)')
  assert.ok(verify >= 0 && verify < reuse && reuse < validate && validate < change.indexOf('user.set_password(new_password)'))
})

test('stored Nepali preferences do not enable a retired language setting', () => {
  localStorage.setItem('kakshya:user-settings:v1', JSON.stringify({
    'account:anonymous': { locale: { language: 'ne', numerals: 'deva', timeFormat: '24' } },
  }))
  assert.equal(settings.getUserSettings('account').locale, undefined)
  assert.deepEqual(settings.getLocaleSettings('account'), {
    language: 'en', timeFormat: '12', numerals: 'latin',
  })
  settings.applyDocumentSettings('account')
  assert.equal(document.documentElement.lang, 'en')
  assert.equal(document.documentElement.dataset.numerals, 'latin')
})

test('Kakshya branding uses the supplied blue mark across shared navigation and loading', () => {
  const mark = readFileSync(new URL('../src/components/BrandMark.jsx', import.meta.url), 'utf8')
  const icon = readFileSync(new URL('../src/components/BrandIcon.jsx', import.meta.url), 'utf8')
  const loader = readFileSync(new URL('../src/components/SkeletonLoaders.jsx', import.meta.url), 'utf8')
  const status = readFileSync(new URL('../src/components/RouteStatusPanel.jsx', import.meta.url), 'utf8')
  const favicon = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8')
  const source = readFileSync(new URL('../public/brand/kakshya-symbol.svg', import.meta.url), 'utf8')
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const styles = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  assert.match(mark, /<BrandIcon/)
  assert.match(mark, /Kakshya/)
  assert.doesNotMatch(mark, /<svg/)
  assert.match(icon, /src="\/brand\/kakshya-symbol\.svg"/)
  assert.match(icon, /alt=""/)
  assert.match(loader, /<BrandIcon animated/)
  assert.match(status, /loading \? <BrandIcon animated/)
  assert.match(page, /rel="icon" type="image\/svg\+xml" href="\/favicon\.svg"/)
  assert.match(source, /linearGradient/)
  assert.match(source, /fill-rule="evenodd"/)
  assert.match(favicon, /linearGradient/)
  assert.doesNotMatch(favicon, /L16 7L6 12\.5/)
  assert.match(styles, /@keyframes kakshya-brand-breathe/)
  assert.match(styles, /prefers-reduced-motion: reduce/)
})

test('precise eraser clips only touched handwriting while retaining original content ink', async () => {
  const { eraseInkAlongSegment } = await import('../src/lib/annotationEraser.js')
  const owned = { id: 'long-letter', space: 'workspace-v2', width: 3, color: '#155EEF', tool: 'pen',
    points: [{ x: 0, y: 500 }, { x: 1000, y: 500 }] }
  const neighbor = { id: 'neighbor', space: 'workspace-v2',
    points: [{ x: 0, y: 620 }, { x: 1000, y: 620 }] }
  const originalInk = { id: 'document-ink', space: 'content',
    points: [{ x: 0, y: 500 }, { x: 1000, y: 500 }] }
  const source = [owned, neighbor, originalInk]
  const unchanged = eraseInkAlongSegment(source, { x: 100, y: 800 }, { x: 200, y: 800 })
  assert.equal(unchanged.changed, false)
  assert.equal(unchanged.strokes, source)
  const cut = eraseInkAlongSegment(source, { x: 500, y: 460 }, { x: 500, y: 540 }, { radius: 8 })
  assert.equal(cut.changed, true)
  assert.equal(cut.strokes.length, 4)
  assert.equal(cut.strokes[2], neighbor)
  assert.equal(cut.strokes[3], originalInk)
  for (const fragment of cut.strokes.slice(0, 2)) {
    assert.equal(fragment.space, owned.space)
    assert.equal(fragment.width, owned.width)
    assert.equal(fragment.color, owned.color)
    assert.equal(fragment.tool, owned.tool)
  }
  assert.ok(cut.strokes[0].points.some((point) => point.x < 300))
  assert.ok(cut.strokes[1].points.some((point) => point.x > 700))
})

test('precise eraser respects slider bounds, single-point marks and long legacy paths', async () => {
  const { eraseInkAlongSegment, normalizeEraserRadius, PRECISE_ERASER_RADIUS } =
    await import('../src/lib/annotationEraser.js')
  assert.equal(PRECISE_ERASER_RADIUS, 8)
  assert.equal(normalizeEraserRadius(''), 8)
  assert.equal(normalizeEraserRadius(0), 5)
  assert.equal(normalizeEraserRadius(100), 40)
  const dot = { id: 'dot', points: [{ x: 300, y: 300 }] }
  const removed = eraseInkAlongSegment([dot], { x: 300, y: 300 }, { x: 300, y: 300 }, { mode: 'whiteboard' })
  assert.equal(removed.changed, true)
  assert.equal(removed.strokes.length, 0)
  const huge = { id: 'huge', points: [{ x: -1000000, y: 500 }, { x: 1000000, y: 500 }] }
  const cut = eraseInkAlongSegment([huge], { x: 0, y: 480 }, { x: 0, y: 520 }, { mode: 'whiteboard' })
  assert.equal(cut.changed, true)
  assert.ok(cut.strokes.length >= 2)
  assert.ok(cut.strokes.reduce((count, stroke) => count + stroke.points.length, 0) < 200)
})

test('gesture eraser matches uncached cuts across successive mixed-space sweeps', async () => {
  const { createInkEraserGesture, eraseInkAlongSegment } = await import('../src/lib/annotationEraser.js')
  const source = Object.freeze(Array.from({ length: 24 }, (_, index) => Object.freeze({
    id: 'stroke-' + index, width: [3, 8, 32, undefined][index % 4],
    space: ['workspace-v2', 'workspace-v1', 'content', undefined][index % 4],
    tool: index % 2 ? 'highlight' : 'pen',
    color: '#155EEF',
    points: Object.freeze(Array.from({ length: 40 }, (_, j) => Object.freeze({
      x: -150 + j * 35, y: index * 36 + (j % 3) * 5,
    }))),
  })))
  for (const mode of ['resource', 'whiteboard']) {
    const erase = createInkEraserGesture()
    let actual = source, expected = source
    for (let i = 0; i < 30; i++) {
      const start = { x: (i * 97) % 1100 - 100, y: (i * 61) % 900 }
      const end = { x: start.x + 12, y: start.y + 80 }
      const options = { mode, radius: [5, 8, 40][i % 3] }
      const a = erase(actual, start, end, options)
      const b = eraseInkAlongSegment(expected, start, end, options)
      assert.deepEqual(a, b)
      if (!a.changed) assert.equal(a.strokes, actual)
      actual = a.strokes
      expected = b.strokes
    }
    if (mode === 'resource') {
      for (const stroke of source.filter((row) => row.space === 'content')) {
        assert.ok(actual.includes(stroke))
      }
    }
  }
})

test('gesture eraser skips rescanning distant immutable point arrays', async () => {
  const { createInkEraserGesture } = await import('../src/lib/annotationEraser.js')
  let reads = 0
  const points = Object.freeze(Array.from({ length: 2000 }, (_, i) => Object.freeze({
    get x() { reads++; return i / 3 },
    get y() { reads++; return 800 },
  })))
  const source = [{ id: 'distant', width: 5, points }]
  const erase = createInkEraserGesture()
  for (let i = 0; i < 25; i++) {
    const result = erase(source, { x: i, y: 10 }, { x: i + 1, y: 12 }, { mode: 'whiteboard' })
    assert.equal(result.changed, false)
    assert.equal(result.strokes, source)
  }
  assert.equal(reads, 4000, 'one normalization pass, not one pass per sweep')
  const fresh = createInkEraserGesture()
  fresh(source, { x: 0, y: 0 }, { x: 1, y: 1 }, { mode: 'whiteboard' })
  assert.equal(reads, 8000, 'fresh gestures own fresh caches')
})

test('gesture eraser rechecks new point arrays and current brush width, including edge contacts', async () => {
  const { createInkEraserGesture, eraseInkAlongSegment } = await import('../src/lib/annotationEraser.js')
  const erase = createInkEraserGesture()
  const options = { mode: 'whiteboard', radius: 5 }
  const at = { x: 0, y: 0 }
  const distant = { id: 'same-id', points: [{ x: 0, y: 100 }], width: 2 }
  assert.equal(erase([distant], at, at, options).changed, false)
  const boundary = { ...distant, points: [{ x: 0, y: 6 }] }
  assert.deepEqual(erase([boundary], at, at, options), eraseInkAlongSegment([boundary], at, at, options))
  assert.equal(erase([boundary], at, at, options).changed, true)
  const thin = { ...boundary, points: [{ x: 0, y: 15 }] }
  assert.equal(erase([thin], at, at, options).changed, false)
  const thick = { ...thin, width: 20 }
  assert.equal(erase([thick], at, at, options).changed, true)
})

test('gesture eraser preserves legacy numeric strings and malformed point behavior', async () => {
  const { createInkEraserGesture, eraseInkAlongSegment } = await import('../src/lib/annotationEraser.js')
  const erase = createInkEraserGesture()
  const source = [
    { id: 'legacy', points: [{ x: '-1000000', y: '0' }, { x: '1000000', y: '0' }] },
    { id: 'bad', points: [{ x: 'bad', y: 0 }] },
    { id: 'empty', points: [] },
    { id: 'null', points: [null] },
  ]
  for (const y of [500, 0, 0]) {
    const start = { x: 0, y }, end = { x: 0, y: y + 1 }
    const options = { mode: 'whiteboard' }
    const result = erase(source, start, end, options)
    assert.deepEqual(result, eraseInkAlongSegment(source, start, end, options))
    assert.ok(result.strokes.includes(source[1]))
    assert.ok(result.strokes.includes(source[2]))
    assert.ok(result.strokes.includes(source[3]))
  }
})

test('classroom eraser commits only completed gestures into one undoable snapshot', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /useLayoutEffect\(\(\) => \{/)
  assert.match(live, /\[tool, space, targetKey, eraserRadius, writingFrame\?\.viewBox, palmErase, stageActive\]/)
  assert.match(live, /if \(tool === 'eraser' && stageActive && shouldCommitInkStroke\(event\)\)/)
  assert.match(live, /if \(eraser\.changed\) onEraseCommit\(eraser\.edited\)/)
  assert.match(live, /erase: createInkEraserGesture\(\)/)
  assert.match(live, /draft\.erase\(draft\.edited, draft\.last, point,/)
  assert.match(live, /onPointerCancel=\{stopDrawing\}/)
  assert.match(live, /setEraserPreview\(null\)/)
  assert.match(live, /commitAnnotationEdit\(next\)/)
  assert.match(live, /history\.undo\[key\] = \[\.\.\.\(history\.undo\[key\] \|\| \[\]\), before\]\.slice\(-40\)/)
  assert.match(live, /annotationsRef\.current = next/)
  assert.match(live, /annotationTools: \{ penColor, highlightColor, penSize, highlightSize, eraserRadius \}/)
  assert.match(live, /aria-label="Eraser sizes"/)
  assert.match(live, /aria-label="Fine-tune eraser size"/)
  assert.match(live, /onEraseCommit=\{commitEraserGesture\}/)
  assert.match(live, /canRedo=\{Boolean\(annotationHistoryRef\.current\.redo/)
})

test('annotation editing retains legacy resource content and supports both editable workspace formats', async () => {
  const editing = await import('../src/lib/annotationEditing.js')
  const content = { id: 'content', space: 'document' }
  const v1 = { id: 'v1', space: 'workspace-v1' }
  const v2 = { id: 'v2', space: 'workspace-v2' }
  assert.deepEqual(editing.editableAnnotationStrokes([content, v1, v2], 'resource'), [v1, v2])
  assert.deepEqual(editing.retainedAnnotationStrokes([content, v1, v2], 'resource'), [content])
  assert.deepEqual(editing.editableAnnotationStrokes([content, v1, v2], 'whiteboard'), [content, v1, v2])
})

test('teacher palette and eraser options float without shrinking the writing stage', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const popover = readFileSync(new URL('../src/components/TeachingPopover.jsx', import.meta.url), 'utf8')
  const background = readFileSync(new URL('../src/components/WhiteboardBackgroundPicker.jsx', import.meta.url), 'utf8')
  assert.match(live, /<TeachingPopoverPanel id="live-ink-style-controls"/)
  assert.match(live, /data-popover-first type="range"/)
  assert.match(live, /aria-label="Fine-tune eraser size"/)
  assert.match(live, /aria-label="Eraser sizes"/)
  assert.doesNotMatch(live, /border-t border-line bg-\[#FBFCFE\] px-3 py-2/)
  assert.match(popover, /createPortal\(/)
  assert.match(popover, /position: relative|data-teaching-popover/)
  assert.match(popover, /className="fixed z-\[120\]/)
  assert.match(popover, /document\.addEventListener\('pointerdown', outside\)/)
  assert.match(popover, /document\.addEventListener\('keydown', escape, true\)/)
  assert.match(popover, /!\['Escape', 'Tab', '1', '2', '3', '4', '5'\]\.includes\(event\.key\)/)
  assert.match(popover, /panelRef\.current\?\.querySelector\('\[data-popover-first\]'\)\?\.focus\(\)/)
  assert.match(background, /whiteboardBackgroundStyle\(preset\.id\)/)
  assert.match(background, /grid grid-cols-2 gap-2/)
  assert.doesNotMatch(live, /<select\s+aria-label="Whiteboard background"/)
})

test('material and board switching stays explicit in desk, projector and focus mode', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const switcher = readFileSync(new URL('../src/components/TeachingSurfaceSwitcher.jsx', import.meta.url), 'utf8')
  const popover = readFileSync(new URL('../src/components/TeachingPopover.jsx', import.meta.url), 'utf8')
  assert.match(live, /id="teaching-materials-sidebar"/)
  assert.match(live, /aria-expanded=\{materialsOpen\}/)
  assert.match(live, /materialsCount=\{resources\.length\}/)
  assert.match(live, /No materials in this lesson/)
  assert.match(live, /<TeachingSurfaceSwitcher[\s\S]*?onSelectResource=\{onSelectResource\}/)
  assert.match(live, /<TeachingSurfaceSwitcher[\s\S]*?onSelectResource=\{selectResource\}/)
  assert.match(live, /triggerRef=\{focusMaterialSelectRef\}/)
  assert.match(switcher, /aria-pressed=\{active\}/)
  assert.match(switcher, /aria-expanded=\{popover\.open\}/)
  assert.match(switcher, /No materials selected/)
  assert.match(switcher, /boards\.length > 1/)
  assert.match(switcher, /Whiteboards/)
  assert.match(switcher, /onSelectResource\?\.\(id\)/)
  assert.match(switcher, /onSelectBoard\?\.\(id\)/)
  assert.match(popover, /onBlur=\{\(event\) => \{/)
  assert.match(live, /if \(serverBacked && !serverHydrated\) return/)
  assert.match(live, /annotationRevisionGuard\.isConflicted\(\)/)
})

test('desktop teaching navigation is not duplicated and fullscreen resources remain reachable', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const popover = readFileSync(new URL('../src/components/TeachingPopover.jsx', import.meta.url), 'utf8')
  const picker = readFileSync(new URL('../src/components/TeachingSurfaceSwitcher.jsx', import.meta.url), 'utf8')
  const toolbar = live.slice(live.indexOf('function PresenterToolbar('), live.indexOf('function ParticipantRail('))
  const header = live.slice(live.indexOf('function handleTeachingKeydown(event)'), live.indexOf('const stageAnnotationLayer ='))
  assert.match(toolbar, /hidden lg:block/)
  assert.match(toolbar, /lg:hidden/)
  assert.match(toolbar, /!focusMode/)
  assert.match(live, /id="teaching-materials-sidebar"/)
  assert.match(header, /focusMaterialSelectRef\.current\?\.click\(\)/)
  assert.match(live, /compact[\s\S]*?triggerRef=\{focusMaterialSelectRef\}[\s\S]*?onSelectResource=\{selectResource\}/)
  assert.match(live, /function selectResource\(resourceId\) \{[\s\S]*?if \(serverBacked && !serverHydrated\) return/)
  assert.match(popover, /document\.fullscreenElement \|\| document\.body/)
  assert.match(popover, /document\.addEventListener\('fullscreenchange', reposition\)/)
  assert.match(picker, /compact\s*\? 'Materials'/)
  assert.match(picker, /boards\.length > 1/)
  assert.match(picker, /onSelectResource\?\.\(id\)/)
  assert.match(picker, /onSelectBoard\?\.\(id\)/)
})

test('desktop presenter keeps one zoom control set while phones retain canvas fit actions', () => {
  const stage = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(stage, /absolute bottom-2 right-2 z-50[^"]*md:hidden/)
  assert.match(stage, />\s*Fit page\s*<\/button>/)
  assert.match(stage, />\s*Fit width\s*<\/button>/)
  assert.match(live, /aria-label="Reset zoom and fit presentation"/)
  assert.match(live, /aria-label="Fit document width"/)
})

test('teacher lesson sidebar is a calm grouped navigator with readable resources and compact board actions', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  const rail = live.slice(live.indexOf('function DeskRail({'), live.indexOf('function ResourceStage({'))
  assert.ok(rail.startsWith('function DeskRail({'), 'The lesson navigator should remain present')
  assert.match(rail, /id="teaching-materials-sidebar"/)
  assert.match(rail, /<h2[^>]*>Lesson content<\/h2>/)
  assert.match(rail, /aria-labelledby="teaching-desk-material-heading"/)
  assert.match(rail, /aria-labelledby="teaching-desk-board-heading"/)
  assert.match(rail, /\{resources\.map\(\(resource\) => \{/)
  assert.match(rail, /\{boards\.map\(\(board, boardIndex\) => \{/)
  assert.match(rail, /\.replace\(\/_\/g, ' '\)/)
  assert.match(rail, /line-clamp-2 break-words/)
  assert.match(rail, /title=\{fullName\}/)
  assert.match(rail, /aria-pressed=\{active\}/)
  assert.match(rail, /onClick=\{\(\) => onSelect\(resource\.id\)\}/)
  assert.match(rail, /onClick=\{\(\) => onWhiteboard\(board\.id\)\}/)
  assert.match(rail, /onClick=\{onAddResource\}/)
  assert.match(rail, /onClick=\{onAddWhiteboard\}/)
  assert.match(rail, /aria-label="Add lesson material"/)
  assert.match(rail, /aria-label="Create a whiteboard sheet"/)
  assert.match(rail, /whitespace-nowrap/)
  assert.match(rail, /isResourceEligibleForClassMemory\(resource\)/)
  assert.match(rail, /whiteboardBackgroundStyle\(board\.backgroundStyle \|\| 'grid'\)/)
  assert.match(rail, /disabled=\{navigationDisabled\}/)
  assert.match(live, /!classroomTeaching \? <DeskRail[\s\S]*?classroomTeaching && <BoardSessionDock/)
  assert.doesNotMatch(rail, /<div className="space-y-2">/)
  assert.doesNotMatch(rail, /\+ New sheet/)
})

test('managed teacher loads assigned classes only after required password change', () => {
  const auth = readFileSync(new URL('../src/pages/AuthPages.jsx', import.meta.url), 'utf8')
  const source = readFileSync(new URL('../src/lib/authenticateApi.js', import.meta.url), 'utf8')
  assert.ok(auth.includes('if (!result.session?.mustChangePassword) void refreshClassroomDirectory()'))
  const passwordChange = auth.slice(auth.indexOf('async function submit(event)', auth.indexOf('function ManagedPasswordChangePage')))
  assert.ok(passwordChange.includes('void refreshClassroomDirectory()'))
  assert.ok(passwordChange.indexOf('void refreshClassroomDirectory()') <
    passwordChange.indexOf("navigate('/app', { replace: true })"))
  assert.ok(source.includes('return { ok: true, session: acceptServerIdentity(payload) }'))
})

test('learner class requests stay account-scoped and separate from joined classes', () => {
  const api = readFileSync(new URL('../src/lib/classroomsApi.js', import.meta.url), 'utf8')
  const component = readFileSync(new URL('../src/components/ClassRequestList.jsx', import.meta.url), 'utf8')
  const unified = readFileSync(new URL('../src/pages/UnifiedClassesPage.jsx', import.meta.url), 'utf8')
  const student = readFileSync(new URL('../src/pages/StudentClassesPage.jsx', import.meta.url), 'utf8')

  assert.ok(api.includes("'/api/classes/join-requests/mine/'"))
  assert.ok(api.includes('!response.ok || !Array.isArray(payload)'))
  assert.ok(component.includes('getAuthSession()?.userId !== userId'))
  assert.ok(component.includes('requestVersion.current'))
  assert.ok(component.includes("directory?.status === 'ready'"))
  assert.ok(component.includes("room.membershipRole === 'student'"))
  assert.ok(component.includes("item.status === 'approved' && joinedIds.has(item.class_id)"))
  assert.ok(component.includes("role=\"alert\""))
  assert.ok(component.includes("Refresh requests"))
  assert.ok(component.includes("Refresh joined classes"))
  assert.ok(component.includes("Request again"))
  assert.ok(component.includes("Membership paused"))
  assert.ok(component.includes("document.addEventListener('visibilitychange', onVisibility)"))
  assert.ok(!component.includes('setInterval('))
  assert.ok(unified.includes('<ClassRequestList directory={directory}'))
  assert.ok(student.includes('<ClassRequestList directory={directory}'))
})

test('Class Memory deep links fetch only the scoped lesson, not entire saved history', () => {
  const page = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/teachingApi.js', import.meta.url), 'utf8')
  assert.equal((page.match(/await fetchServerMemory\(sessionId\)/g) || []).length, 1,
    'initial load and explicit retry share the same scoped verification effect')
  assert.match(page, /void verifySavedMemory\(\)/)
  assert.match(page, /setVerificationRevision\(value => value \+ 1\)/)
  assert.match(page, /if \(document\.visibilityState === 'visible'\) retryLoading\(\)/)
  assert.match(page, /\}, \[classId, sessionId, classItem\?\.serverBacked, memoryKey, authRevision, verificationRevision, isCurrentScope\]\)/)
  assert.doesNotMatch(page, /hydrateClassMemories\(/)
  assert.match(page, /detail\.memory\?\.classId === classId/)
  assert.match(page, /scopeRef\.current === scope && scope\.isActive\(getAuthRevision\(\), memoryKey\)/)
  assert.match(page, /if \(!isCurrentScope\(scope\)\) return\s*setVerifiedServerMemory\(authorizedMemory \|\| null\)/)
  assert.match(api, /if \(memory\?\.classId\) upsertServerClassMemory/)
})

test('teacher overview loads only authorized compact lesson metadata without a snapshot cache', async () => {
  auth.acceptServerIdentity({ id: 'summary-teacher', username: 'summary-owner',
    teaching_enabled: true, is_active: true })
  const originalFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return new Response(JSON.stringify({
      page: 1, has_more: true,
      results: [{
        id: 'summary-lesson-1', classroom_id: 'class-1',
        session_id: 'session-1', title: 'Saved geometry',
        created_at: '2026-11-03T08:00:00+00:00',
        snapshot: { annotations: [{ strokes: [{ secret: 'private ink' }] }] },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  try {
    const result = await teachingApi.fetchTeacherMemorySummaries('class-1')
    assert.equal(result.ok, true)
    assert.equal(result.hasMore, true)
    assert.deepEqual(requests, [
      '/api/classes/class-1/memories/?view=summary&page=1&limit=3',
    ])
    assert.deepEqual(result.memories, [{
      id: 'summary-lesson-1',
      classId: 'class-1',
      topic: 'Saved geometry',
      endedAt: '2026-11-03T08:00:00+00:00',
      serverBacked: true,
      summaryOnly: true,
    }])
    assert.equal(sessions.getClassMemories('class-1').length, 0,
      'A compact list must never replace a saved-replay cache')
    assert.doesNotMatch(JSON.stringify(result), /private ink/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('teacher summary rejects other-class and changed-account responses', async () => {
  auth.acceptServerIdentity({ id: 'summary-teacher', username: 'teacher',
    teaching_enabled: true, is_active: true })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({
    page: 1, has_more: false,
    results: [{ id: 'foreign', classroom_id: 'class-2',
      title: 'Do not show this', created_at: '2026-11-03T08:00:00Z' }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  try {
    const rejected = await teachingApi.fetchTeacherMemorySummaries('class-1')
    assert.equal(rejected.ok, false)
    assert.equal(rejected.memories, undefined)
    globalThis.fetch = () => new Promise((resolve) => {
      globalThis.completePendingTeacherHistory = () => resolve(new Response(
        JSON.stringify({ results: [] }), { status: 200,
          headers: { 'Content-Type': 'application/json' } },
      ))
    })
    const pending = teachingApi.fetchTeacherMemorySummaries('class-1')
    auth.acceptServerIdentity({ id: 'another-teacher', username: 'teacher-two',
      teaching_enabled: true, is_active: true })
    globalThis.completePendingTeacherHistory()
    const changed = await pending
    assert.equal(changed.ok, false)
    assert.match(changed.error, /account changed/)
  } finally {
    globalThis.fetch = originalFetch
    delete globalThis.completePendingTeacherHistory
  }
})

test('Library item management separates class detach from original file deletion', () => {
  const library = readFileSync(new URL('../src/pages/LibraryPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/libraryAssetsApi.js', import.meta.url), 'utf8')
  const server = readFileSync(new URL('../backend/classrooms/views.py', import.meta.url), 'utf8')
  const urls = readFileSync(new URL('../backend/classrooms/urls.py', import.meta.url), 'utf8')
  assert.match(library, /function ManageResourceModal\(/)
  assert.match(library, /aria-modal="true"/)
  assert.match(library, /remove this material from its classes first/i)
  assert.match(library, /deleteServerResource\(link\.classId, link\.resourceId\)/)
  assert.match(library, /deleteLibraryAsset\(item\.assetId\)/)
  assert.match(library, /const canDelete = !item\.serverAsset \|\| classCount === 0/)
  assert.match(library, /Permanently delete/)
  assert.match(library, /storageUsage\.used/)
  assert.match(api, /method: 'DELETE', csrf: true/)
  assert.match(api, /original_upload_bytes/)
  assert.match(server, /Resource\.objects\.filter\(asset=asset\)\.exists\(\)/)
  assert.match(server, /transaction\.on_commit\(/)
  assert.match(server, /ResourceAsset\.objects\.exclude\(pk=asset\.pk\)/)
  assert.match(urls, /library\/assets\/<uuid:asset_id>\//)
  assert.doesNotMatch(library, /window\.location\.href = .*delete/)
})

test('unified lesson reader preserves revisits and never uses another visit artifact as fallback', async () => {
  const {buildClassStudyNavigation, findStudyMomentArtifact}=await import('../src/lib/studentStudyNavigation.js')
  const first={id:'a',kind:'resource',resourceId:'deck',page:1,strokes:[]}
  const second={id:'b',kind:'resource',resourceId:'deck',page:1,strokes:[{id:'ink'}]}
  const artifact={momentId:'b',resourceId:'deck',page:1,strokes:[{id:'ink'}]}
  const memory={teachingTrace:[first,second],resourceArtifacts:[artifact]}
  assert.deepEqual(buildClassStudyNavigation(memory,'deck').moments.map(m=>m.label),['Page 1','Page 1 again'])
  assert.equal(findStudyMomentArtifact(memory,first),null)
  assert.equal(findStudyMomentArtifact(memory,second),artifact)
  assert.equal(findStudyMomentArtifact(memory,{...second,resourceId:'other'}),null)
  const legacy={resourceId:'deck',page:1,strokes:[]}
  assert.equal(findStudyMomentArtifact({...memory,resourceArtifacts:[artifact,legacy]},first),legacy)
})

test('annotated PDF and PPTX fit the same canonical material and ink crop', () => {
  const bounds = materialStage.replayMaterialBounds
  const stroke = {space:'workspace-v2',workspaceAspectRatio:16/9,points:[{x:260,y:420},{x:480,y:500}]}
  const memory = {resourceArtifacts:[{resourceId:'pdf',page:1,strokes:[stroke]}],teachingTrace:[]}
  const portrait = bounds(memory,'pdf',1,0.75,'pdf')
  assert.equal(portrait.pageWidth,'42.19%')
  assert.ok(portrait.xMin < 260 && portrait.xMax > 710 && portrait.yMin < 0 && portrait.yMax > 1000)
  const fitWidth = studyViewerSizing.studyFitPageWidth(1200,600,portrait.aspectRatio)
  const actualPageWidth = fitWidth * Number.parseFloat(portrait.pageWidth)*10/(portrait.xMax-portrait.xMin)
  assert.ok(actualPageWidth > 390, 'portrait should nearly fill available height, not double-fit')
  const wide = {space:'workspace-v2',workspaceAspectRatio:2.75,points:[{x:-200,y:200},{x:500,y:400}]}
  const slide = bounds({resourceArtifacts:[{resourceId:'slide',page:1,strokes:[wide]}]},'slide',1,16/9,'slides')
  assert.equal(slide.pageWidth,'100.00%')
  assert.ok(slide.xMin < -200 && slide.xMax > 1000)
  assert.ok(slide.aspectRatio < 2.4, 'unused original gutters should not force a smaller slide')
  const differentPage = bounds(memory,'pdf',2,16/9,'pdf')
  assert.equal(differentPage.pageWidth,'100.00%')
  assert.ok(differentPage.aspectRatio > 1.7)
  assert.equal(bounds({resourceArtifacts:[]},'pdf',1,0.75,'pdf'),null)
  const before=JSON.stringify(memory)
  bounds(memory,'pdf',1,0.75,'pdf')
  assert.equal(JSON.stringify(memory),before)
  const pageTwo={...memory,teachingTrace:[{resourceId:'pdf',page:2,strokes:[wide]}]}
  assert.deepEqual(bounds(pageTwo,'pdf',1,0.75,'pdf'),portrait)
})

test('saved stage ink outside the original slide is visible inside the shared crop', () => {
  const surface = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  const reader = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const stage = readFileSync(new URL('../src/components/PresentationWorkspace.jsx', import.meta.url), 'utf8')
  assert.match(surface, /viewBox="0 0 1000 1000" className="z-20 overflow-visible"/)
  assert.match(surface, /pageWidth=\{pageWidth\}/)
  assert.match(reader, /stableReaderBounds=\{materialBounds\}/)
  assert.match(reader, /documentAspects\[String\(activeResourceId\) \+ ':' \+ displayPage\]/)
  assert.match(stage, /\) : !readerMode && !boardPresentation \? \(/)
})

test('checkpoint replay preserves visit bookmarks and uses frozen ink for sequential navigation', () => {
  const reader = readFileSync(new URL('../src/components/StudentStudyWorkspace.jsx', import.meta.url), 'utf8')
  const route = readFileSync(new URL('../src/components/StudentClassMemoryView.jsx', import.meta.url), 'utf8')
  assert.match(route, /searchParams.get\('checkpoint'\) \?\? 'final'/)
  assert.match(route, /const studyTarget = hasValidDeepLink \? 'moment:' \+ Number\(requestedMoment\) : localStudyTarget/)
  assert.match(route, /moment: key.slice\(7\), checkpoint: String\(checkpoint\)/)
  assert.doesNotMatch(reader, /aria-label="Lesson replay mode"|aria-label="Lesson navigation mode"|historyMode/)
  assert.match(reader, /aria-label="Saved views of this section"/)
  assert.match(route, /params.delete\('view'\)/)
  assert.match(reader, /navigateStep\(next\)/)
  assert.match(reader, /navigateStep\(previous\)/)
  assert.match(reader, /firstWrittenReplayStep\(replaySequence,nextWritten\)/)
})

test('teaching timer renders preserve annotation list identity and metadata callbacks', () => {
  const live = readFileSync(new URL('../src/pages/LiveTeachingPage.jsx', import.meta.url), 'utf8')
  assert.match(live, /const workspaceStrokes = useMemo\(\(\) =>[\s\S]*?editableAnnotationStrokes\(currentStrokes, mode\)[\s\S]*?\[mode, currentStrokes\]\)/)
  assert.match(live, /const legacyContentStrokes = useMemo\(\(\) =>[\s\S]*?retainedAnnotationStrokes\(currentStrokes, mode\)[\s\S]*?\[mode, currentStrokes\]\)/)
  const handle = live.slice(live.indexOf('const handleDocumentInfo = useCallback'), live.indexOf('function lowerHand'))
  assert.match(handle, /setDocumentRatios\(\(current\)/)
  assert.match(handle, /setResources\(\(current\)/)
  assert.match(handle, /setPositions\(\(current\)/)
  assert.match(handle, /\}, \[\]\)/)
  assert.match(live, /const handleInfo = useCallback\(\(info\) =>/)
  assert.match(live, /\[resource\?\.id, documentKey, page, onDocumentInfo\]/)
})

test('document metadata callbacks remain page and resource scoped across teaching surfaces', () => {
  const context = readFileSync(new URL('../src/components/TeachingContextSurface.jsx', import.meta.url), 'utf8')
  const board = readFileSync(new URL('../src/components/BoardTeacherResourceStage.jsx', import.meta.url), 'utf8')
  const doc = readFileSync(new URL('../src/components/ResourceDocumentSurface.jsx', import.meta.url), 'utf8')
  assert.match(context, /const handleDocumentInfo = useCallback\(\(info\) =>/)
  assert.match(context, /\[onDocumentInfo, snapshot\.resourceId, snapshot\.page\]/)
  assert.match(context, /const workspaceStrokes = useMemo\(\(\) => editableAnnotationStrokes\(annotationStrokes, 'resource'\), \[annotationStrokes\]\)/)
  assert.match(context, /const contentStrokes = useMemo\(\(\) => retainedAnnotationStrokes\(annotationStrokes, 'resource'\), \[annotationStrokes\]\)/)
  assert.match(board, /const handleDocumentInfo = useCallback\([\s\S]*?\[onInfo, page\]/)
  assert.match(board, /onDocumentInfo=\{handleDocumentInfo\}/)
  // Do not suppress actual changes to the callback, resource, loader or info.
  assert.match(doc, /\[info, onDocumentInfo\]/)
  assert.match(doc, /\[resourceId, retryCount, previewLoader\]/)
})

test('pure slide and saved ink presentation are memoized without memoizing authorization loaders', () => {
  const doc = readFileSync(new URL('../src/components/ResourceDocumentSurface.jsx', import.meta.url), 'utf8')
  const ink = readFileSync(new URL('../src/components/ClassMemoryCanvas.jsx', import.meta.url), 'utf8')
  assert.match(doc, /const PptxSlide = memo\(function PptxSlide\(\{ preview, page \}\)/)
  assert.match(doc, /<PptxSlide preview=\{preview\} page=\{resolvedPage\}/)
  assert.match(doc, /export function ResourceDocumentSurface\(/)
  assert.match(doc, /function PdfSurface\(/)
  assert.match(ink, /export const TeachingTraceOverlay = memo\(function TeachingTraceOverlay/)
  assert.match(ink, /d=\{inkStrokePath\(stroke\.points, stroke\.space\)\}/)
})

test('PDF raster budget preserves ordinary resolution and limits tall or high-DPI pages', async () => {
  const { pdfRasterScale, PDF_MAX_RASTER_WIDTH, PDF_MAX_RASTER_HEIGHT, PDF_MAX_RASTER_PIXELS } =
    await import('../src/lib/pdfPageRaster.js')
  assert.equal(pdfRasterScale({ width: 800, height: 600 }, 800, 1), 1)
  assert.equal(pdfRasterScale({ width: 800, height: 600 }, 800, 4), 2)
  for (const base of [
    { width: 800, height: 600 }, { width: 612, height: 792 },
    { width: 50, height: 1000000 }, { width: 1000000, height: 50 },
    { width: 800, height: 1600 }, { width: 4000, height: 4000 },
  ]) {
    const scale = pdfRasterScale(base, 10000, 4)
    const w = Math.max(1, Math.floor(base.width * scale))
    const h = Math.max(1, Math.floor(base.height * scale))
    assert.ok(w <= PDF_MAX_RASTER_WIDTH)
    assert.ok(h <= PDF_MAX_RASTER_HEIGHT)
    assert.ok(w * h <= PDF_MAX_RASTER_PIXELS)
  }
  for (const base of [{ width: 0, height: 10 }, { width: 10, height: Infinity },
    { width: NaN, height: 10 }]) {
    assert.throws(() => pdfRasterScale(base, 100, 1), /geometry/)
  }
})

test('superseded PDF getPage resolution never touches the canvas or starts a task', async () => {
  const { renderPdfPageRaster } = await import('../src/lib/pdfPageRaster.js')
  let resolvePage, current = true, allocations = 0, renders = 0
  const pdf = { getPage: () => new Promise(resolve => { resolvePage = resolve }) }
  const canvas = {
    set width(value) { allocations++ },
    set height(value) { allocations++ },
    getContext() { throw new Error('obsolete canvas access') },
  }
  const pending = renderPdfPageRaster(pdf, 1, canvas, 1000, 2, () => { renders++ }, () => current)
  current = false
  resolvePage({ getViewport() { throw new Error('obsolete geometry access') } })
  assert.equal(await pending, null)
  assert.equal(allocations, 0)
  assert.equal(renders, 0)
  assert.equal(await renderPdfPageRaster({ getPage() { throw new Error('obsolete getPage') } },
    1, canvas, 100, 1, null, () => false), null)
})

test('PDF raster forwards exact task and returns no ready result after cancellation', async () => {
  const { renderPdfPageRaster } = await import('../src/lib/pdfPageRaster.js')
  let resolveRender, started, current = true
  const task = { promise: new Promise(resolve => { resolveRender = resolve }) }
  const ready = new Promise(resolve => { started = resolve })
  const canvas = { getContext: () => ({}) }
  const pdf = { getPage: async () => ({
    getViewport: ({ scale }) => ({ width: 800 * scale, height: 600 * scale }),
    render: ({ viewport }) => {
      assert.equal(viewport.width, 1600)
      assert.equal(viewport.height, 1200)
      return task
    },
  }) }
  const pending = renderPdfPageRaster(pdf, 1, canvas, 800, 2, (value) => {
    assert.equal(value, task)
    started()
  }, () => current)
  await ready
  assert.deepEqual([canvas.width, canvas.height], [1600, 1200])
  current = false
  resolveRender()
  assert.equal(await pending, null)
})

test('PDF raster rejects invalid actual viewport before allocating canvas', async () => {
  const { renderPdfPageRaster } = await import('../src/lib/pdfPageRaster.js')
  const canvas = { set width(value) { throw new Error('allocated') } }
  const pdf = { getPage: async () => ({
    getViewport: ({ scale }) => scale === 1
      ? { width: 800, height: 600 } : { width: 999999, height: 999999 },
  }) }
  await assert.rejects(renderPdfPageRaster(pdf, 1, canvas, 1600, 1), /raster budget/)
})

test('PDF surface cancels only its own render generation and checks late imports', () => {
  const surface = readFileSync(new URL('../src/components/ResourceDocumentSurface.jsx', import.meta.url), 'utf8')
  assert.match(surface, /useLayoutEffect\(\(\) => \{\s*if \(!document \|\| !width\)/)
  assert.match(surface, /await import\('\.\.\/lib\/pdfCanvasRenderer\.js'\)\s*if \(!active\) return/)
  assert.match(surface, /previous\.cancel\(\)\s*await previous\.promise\.catch/)
  assert.match(surface, /ownedTask = task\s*pendingRenderRef\.current = task/)
  assert.match(surface, /\(\) => active,\s*\)/)
  assert.match(surface, /if \(ownedTask && pendingRenderRef\.current === ownedTask\) pendingRenderRef\.current = null/)
  assert.match(surface, /active = false\s*ownedTask\?\.cancel\(\)/)
})

test('manual recovery reserves its queue position before waiting for an earlier save', async () => {
  const queue = asyncWriteQueue.createAsyncWriteQueue()
  const order = []
  let releasePrior
  const priorGate = new Promise(resolve => { releasePrior = resolve })
  const prior = queue.enqueue(async () => {
    await priorGate
    order.push('prior')
  })
  const recovery = teachingSaveRetry.retryTeachingSaves({
    sessionId: 'lesson-a', queue, moments: [{ clientKey: 'visit' }],
    annotationTargets: [{ kind: 'whiteboard', boardId: 'board-a', strokes: [{ id: 'older' }] }],
    stage: { page: 1 },
    appendMoment: async () => { order.push('retry-history'); return { ok: true } },
    saveAnnotation: async () => { order.push('retry-ink'); return { ok: true } },
    saveStage: async () => { order.push('retry-stage'); return { ok: true } },
    isConflicted: () => false,
  })
  const later = queue.enqueue(() => { order.push('newer-autosave') })
  releasePrior()
  await prior
  assert.equal((await recovery).ok, true)
  await later
  assert.deepEqual(order, ['prior', 'retry-history', 'retry-ink', 'retry-stage', 'newer-autosave'])
})

test('new ink and stage autosaves cannot interleave with a recovery snapshot', async () => {
  const queue = asyncWriteQueue.createAsyncWriteQueue()
  const order = []
  const server = { ink: '', page: 0 }
  let releaseHistory, signalHistory
  const historyGate = new Promise(resolve => { releaseHistory = resolve })
  const historyStarted = new Promise(resolve => { signalHistory = resolve })
  const recovery = teachingSaveRetry.retryTeachingSaves({
    sessionId: 'lesson-a', queue, moments: [{ clientKey: 'visit' }],
    annotationTargets: [{ kind: 'whiteboard', strokes: [{ id: 'old' }] }],
    stage: { page: 1 },
    appendMoment: async () => {
      order.push('history-start')
      signalHistory()
      await historyGate
      order.push('history-end')
      return { ok: true }
    },
    saveAnnotation: async (_, target) => {
      server.ink = target.strokes[0].id
      order.push('retry-ink')
      return { ok: true }
    },
    saveStage: async (_, stage) => {
      server.page = stage.page
      order.push('retry-stage')
      return { ok: true }
    },
    isConflicted: () => false,
  })
  await historyStarted
  const ink = queue.enqueue(() => { server.ink = 'new'; order.push('new-ink') })
  const stage = queue.enqueue(() => { server.page = 2; order.push('new-stage') })
  releaseHistory()
  assert.equal((await recovery).ok, true)
  await Promise.all([ink, stage])
  assert.deepEqual(order, ['history-start', 'history-end', 'retry-ink', 'retry-stage', 'new-ink', 'new-stage'])
  assert.deepEqual(server, { ink: 'new', page: 2 })
})

test('recovery checks conflicts after preceding queue operations before any write', async () => {
  const queue = asyncWriteQueue.createAsyncWriteQueue()
  let conflicted = false, writes = 0
  const prior = queue.enqueue(() => { conflicted = true })
  const recovery = teachingSaveRetry.retryTeachingSaves({
    sessionId: 'lesson-a', queue, moments: [{ clientKey: 'visit' }],
    annotationTargets: [{ kind: 'whiteboard', strokes: [] }],
    stage: { page: 1 },
    appendMoment: async () => { writes++; return { ok: true } },
    saveAnnotation: async () => { writes++; return { ok: true } },
    saveStage: async () => { writes++; return { ok: true } },
    isConflicted: () => conflicted,
  })
  await prior
  const result = await recovery
  assert.equal(result.ok, false)
  assert.equal(result.conflict, true)
  assert.equal(writes, 0)
})

test('failed recovery releases the queue but never continues its own later phases', async () => {
  const queue = asyncWriteQueue.createAsyncWriteQueue()
  const order = []
  const recovery = teachingSaveRetry.retryTeachingSaves({
    sessionId: 'lesson-a', queue, moments: [{ clientKey: 'visit' }],
    annotationTargets: [{ kind: 'whiteboard', strokes: [] }],
    stage: { page: 1 },
    appendMoment: async () => { order.push('history'); return { ok: true } },
    saveAnnotation: async () => { order.push('ink'); throw new Error('connection lost') },
    saveStage: async () => { order.push('stage'); return { ok: true } },
    isConflicted: () => false,
  })
  const later = queue.enqueue(() => { order.push('later') })
  assert.equal((await recovery).ok, false)
  await later
  assert.deepEqual(order, ['history', 'ink', 'later'])
})

test('runtime benchmark draft model compares detached previews and counts array-copy work', async () => {
  const { draftWorkload } = await import('../scripts/keop_runtime_benchmark.mjs')
  const work = draftWorkload(32)
  const a = work.reference(), b = work.candidate()
  work.verify(a, b)
  assert.equal(b.points.length, 32)
  assert.equal(b.previews.length, 4)
  assert.equal(a.copiedPointSlots, 496)
  assert.equal(b.copiedPointSlots, 80)
})

test('runtime benchmark includes actual eraser intersections as well as distant ink', async () => {
  const { eraserWorkload } = await import('../scripts/keop_runtime_benchmark.mjs')
  for (const mixed of [false, true]) {
    const work = eraserWorkload(10, mixed)
    const a = work.reference(), b = work.candidate()
    work.verify(a, b)
    assert.equal(b.changedSweeps > 0, mixed)
  }
})

test('runtime benchmark suppresses sparse percentiles and rejects invalid timings', async () => {
  const { timingSummary } = await import('../scripts/keop_runtime_benchmark.mjs')
  assert.equal(timingSummary([1, 2]).p95_ms, null)
  const values = Array.from({ length: 20 }, (_, i) => 20 - i)
  assert.deepEqual(timingSummary(values), { samples: 20, min_ms: 1, max_ms: 20, p50_ms: 10, p95_ms: 19 })
  assert.equal(values[0], 20)
  assert.throws(() => timingSummary([NaN]))
  assert.throws(() => timingSummary([-1]))
  assert.throws(() => timingSummary([]))
})

test('runtime benchmark raster matrix includes bounded extreme dimensions', async () => {
  const { rasterAcceptance } = await import('../scripts/keop_runtime_benchmark.mjs')
  const rows = rasterAcceptance()
  assert.equal(rows.length, 5)
  assert.equal(rows[0].nominal_rgba_bytes, 800 * 600 * 4)
  assert.ok(rows.every(row => row.raster_width <= 2800 && row.raster_height <= 4096 &&
    row.pixels <= 8000000 && row.nominal_rgba_bytes <= 32000000))
})

test('personal PDF cache owner includes the verified auth revision, not just account ID', async () => {
  const { personalPdfOwner } = await import('../src/lib/protectedPdfCache.js')
  const session = { authSource: 'django', userId: 'same-account' }
  assert.notEqual(personalPdfOwner(session, 2), personalPdfOwner(session, 3))
  assert.equal(personalPdfOwner(null, 3), '')
  assert.equal(personalPdfOwner({ ...session, authSource: 'demo' }, 3), '')
  assert.equal(personalPdfOwner(session, -1), '')
})

test('personal PDF cache invalidation destroys pending tasks and rejects obsolete resolutions', async () => {
  const { createProtectedPdfCache } = await import('../src/lib/protectedPdfCache.js')
  let current = 'personal:1:same-account'
  const tasks = []
  const cache = createProtectedPdfCache({
    ownerIsCurrent: owner => owner === current,
    load: () => {
      let resolve
      const promise = new Promise(done => { resolve = done })
      const task = { promise, resolve, destroyed: 0, destroy() { this.destroyed++ } }
      tasks.push(task)
      return task
    },
  })
  const old = cache.open('file', current)
  const rejected = assert.rejects(old, /verification changed/)
  assert.equal(cache.open('file', current), old)
  current = 'personal:2:same-account'
  cache.invalidatePersonal()
  assert.equal(tasks[0].destroyed, 1)
  const fresh = cache.open('file', current)
  await assert.rejects(cache.open('file', 'personal:1:same-account'), /verification changed/)
  assert.equal(tasks.length, 2)
  tasks[0].resolve({ old: true })
  await rejected
  tasks[1].resolve({ new: true })
  assert.deepEqual(await fresh, { new: true })
  assert.equal(cache.open('file', current), fresh)
  assert.equal(tasks[1].destroyed, 0)
})

test('PDF cache retains three-document LRU and clears only the matching owner', async () => {
  const { createProtectedPdfCache } = await import('../src/lib/protectedPdfCache.js')
  const destroyed = []
  const cache = createProtectedPdfCache({
    ownerIsCurrent: () => true,
    load: url => ({ promise: Promise.resolve({ url }), destroy: () => destroyed.push(url) }),
  })
  const owner = 'board:turn-a'
  await cache.open('a', owner)
  await cache.open('b', owner)
  await cache.open('c', owner)
  await cache.open('a', owner)
  await cache.open('d', owner)
  assert.deepEqual(destroyed, ['b'])
  cache.invalidatePersonal()
  cache.forget('board:turn-b')
  assert.deepEqual(destroyed, ['b'])
  cache.forget(owner)
  assert.deepEqual(destroyed, ['b', 'c', 'a', 'd'])
})

test('PDF cache failed or explicitly invalidated task cannot remove a newer entry', async () => {
  const { createProtectedPdfCache } = await import('../src/lib/protectedPdfCache.js')
  const tasks = []
  const cache = createProtectedPdfCache({
    ownerIsCurrent: () => true,
    load: () => {
      let resolve, reject
      const promise = new Promise((a, b) => { resolve = a; reject = b })
      const task = { promise, resolve, reject, destroyed: 0, destroy() { this.destroyed++ } }
      tasks.push(task)
      return task
    },
  })
  const owner = 'personal:1:account'
  const old = cache.open('file', owner)
  const oldFailure = assert.rejects(old, /failed/)
  cache.invalidate('file', owner)
  const fresh = cache.open('file', owner)
  tasks[0].reject(new Error('failed'))
  await oldFailure
  tasks[1].resolve({ fresh: true })
  assert.deepEqual(await fresh, { fresh: true })
  assert.equal(cache.open('file', owner), fresh)
  assert.equal(tasks[0].destroyed, 1)
  assert.equal(tasks[1].destroyed, 0)
  const bad = cache.open('another', owner)
  const badFailure = assert.rejects(bad, /failed/)
  tasks[2].reject(new Error('failed'))
  await badFailure
  assert.equal(tasks[2].destroyed, 1)
  const retry = cache.open('another', owner)
  tasks[3].resolve({ recovered: true })
  assert.deepEqual(await retry, { recovered: true })
})

test('document surface resets by authenticated revision and resource, leaving page changes intact', () => {
  const surface = readFileSync(new URL('../src/components/ResourceDocumentSurface.jsx', import.meta.url), 'utf8')
  const renderer = readFileSync(new URL('../src/lib/pdfCanvasRenderer.js', import.meta.url), 'utf8')
  assert.match(surface, /useSyncExternalStore\(subscribeToAuthChanges, getAuthRevision, getAuthRevision\)/)
  assert.match(surface, /props\.pdfOwnerKey \|\| personalPdfOwner\(getAuthSession\(\), authRevision\)/)
  assert.match(surface, /key=\{JSON\.stringify\(\[ownerKey, props\.resourceId\]\)\}/)
  assert.match(surface, /const userId = pdfOwnerKey/)
  assert.match(renderer, /subscribeToAuthChanges\(\(\) => cache\.invalidatePersonal\(\)\)/)
  assert.match(renderer, /ownerKey === personalPdfOwner\(getAuthSession\(\), getAuthRevision\(\)\)/)
  assert.match(renderer, /boardFile !== userId\.startsWith\('board:'\)/)
})

test('Library quota receipts require exact safe nonnegative integers and consistent remaining bytes', () => {
  const valid = { original_upload_bytes: 80, original_upload_quota_bytes: 100,
    original_upload_remaining_bytes: 20, asset_count: 2 }
  assert.deepEqual(libraryAssets.normalizeLibraryStorageUsage(valid), { used: 80, quota: 100, remaining: 20, count: 2 })
  for (const change of [
    { original_upload_bytes: null }, { original_upload_bytes: '80' },
    { original_upload_bytes: -1 }, { original_upload_quota_bytes: 0 },
    { original_upload_remaining_bytes: 21 }, { asset_count: 1.5 },
    { asset_count: Number.MAX_SAFE_INTEGER + 1 }, { asset_count: undefined },
  ]) assert.equal(libraryAssets.normalizeLibraryStorageUsage({ ...valid, ...change }), null)
  assert.deepEqual(libraryAssets.normalizeLibraryStorageUsage({
    ...valid, original_upload_bytes: 120, original_upload_remaining_bytes: 0,
  }), { used: 120, quota: 100, remaining: 0, count: 2 })
})

test('Library quota warnings are advisory at exact 80 and 100 percent boundaries', () => {
  assert.equal(libraryAssets.libraryQuotaWarning(null), '')
  assert.equal(libraryAssets.libraryQuotaWarning({ used: 79, quota: 100 }), '')
  assert.match(libraryAssets.libraryQuotaWarning({ used: 80, quota: 100 }), /Approaching/)
  assert.match(libraryAssets.libraryQuotaWarning({ used: 100, quota: 100 }), /budget reached/)
  assert.match(libraryAssets.libraryQuotaWarning({ used: 101, quota: 100 }), /budget reached/)
})

test('Library usage refresh fences superseded reads and refreshes even failed mutations', () => {
  const page = readFileSync(new URL('../src/pages/LibraryPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /const request = storageUsageRequest.current/)
  assert.match(page, /request !== storageUsageRequest.current/)
  assert.match(page, /setStorageUsage\(result.ok \? result.usage : null\)/)
  assert.match(page, /if \(item.serverAsset\) void refreshOriginalStorageUsage\(\)/)
  assert.match(page, /uploadLock.current = false\s+setUploading\(false\)[\s\S]*?void refreshOriginalStorageUsage\(\)/)
  assert.match(page, /Original upload usage unavailable/)
  assert.match(page, /Excludes generated PDFs, lesson history, backups and bandwidth/)
})

test('busy live saves replace only waiting snapshots and keep ordered page boundaries', async () => {
  const queue = asyncWriteQueue.createAsyncWriteQueue()
  const order = []
  let release
  const gate = new Promise(resolve => { release = resolve })
  const first = queue.enqueueLatest('lesson/ink/page1', async () => {
    order.push('in-flight')
    await gate
  })
  await Promise.resolve()
  const intermediate = queue.enqueueLatest('lesson/ink/page1', () => order.push('obsolete'))
  queue.enqueueLatest('lesson/stage/page1', () => order.push('stage'))
  const newest = queue.enqueueLatest('lesson/ink/page1', () => order.push('latest ink'))
  assert.equal(intermediate, newest)
  queue.enqueue(() => order.push('new visit'))
  queue.enqueueLatest('lesson/ink/page1', () => order.push('returned'))
  const drained = queue.drain()
  queue.enqueueLatest('lesson/ink/page1', () => order.push('after drain'))
  release()
  await Promise.all([first, drained, queue.drain()])
  assert.deepEqual(order, ['in-flight', 'latest ink', 'stage', 'new visit', 'returned', 'after drain'])
})

test('a failed snapshot is reported and does not block a later retry', async () => {
  const queue = asyncWriteQueue.createAsyncWriteQueue()
  const failure = queue.enqueueLatest('ink', () => { throw new Error('offline') })
  const retry = queue.enqueue(() => 'confirmed')
  await assert.rejects(failure, /offline/)
  assert.equal(await retry, 'confirmed')
})
