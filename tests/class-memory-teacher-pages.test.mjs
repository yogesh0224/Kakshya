import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeTeacherMemoryPage } from '../src/lib/teacherMemoryPage.js'

import { normalizeStudentMemoryIndex, memoryMomentCount } from '../src/lib/studentMemoryIndex.js'

function sample(id = 'memory-1') {
  return {
    id, classroom_id: 'class-1', session_id: 'session-1',
    title: 'Database normalization', created_at: '2026-11-18T05:00:00Z',
    snapshot: { annotations: [{ strokes: ['private ink'] }] },
    trace: [{ kind: 'resource', url: 'private file' }],
  }
}
function page(items = [sample()], hasMore = false, number = 1) {
  return { results: items, page: number, has_more: hasMore, next_page: hasMore ? number + 1 : null }
}
test('teacher summary pages retain only display fields, never inline saved ink', () => {
  const data = normalizeTeacherMemoryPage(page(), 'class-1')
  assert.deepEqual(data, {
    memories: [{
      id: 'memory-1', classId: 'class-1',
      topic: 'Database normalization', endedAt: '2026-11-18T05:00:00Z',
      serverBacked: true, summaryOnly: true,
    }],
    page: 1, hasMore: false,
  })
  assert.equal(JSON.stringify(data).includes('private ink'), false)
  assert.equal(JSON.stringify(data).includes('private file'), false)
})
test('teacher paging validates page position and continuation', () => {
  const next = normalizeTeacherMemoryPage(page([sample('memory-2')], false, 2), 'class-1', 2, 20)
  assert.equal(next?.page, 2)
  assert.equal(next?.memories[0].id, 'memory-2')
  assert.equal(normalizeTeacherMemoryPage(page([sample('memory-1')], true, 1), 'class-1')?.hasMore, true)
  assert.equal(normalizeTeacherMemoryPage(page([sample('memory-1')], false, 3), 'class-1', 2), null)
})
test('never accept cross-class records, duplicates, or unbounded lists', () => {
  assert.equal(normalizeTeacherMemoryPage(page([{ ...sample(), classroom_id: 'foreign-class' }]), 'class-1'), null)
  assert.equal(normalizeTeacherMemoryPage(page([sample('repeat'), sample('repeat')]), 'class-1'), null)
  assert.equal(normalizeTeacherMemoryPage(page([sample(), sample('memory-2')]), 'class-1', 1, 1), null)
  assert.equal(normalizeTeacherMemoryPage(page(), 'class-1', 1, 51), null)
})
test('reject malformed paging metadata and missing core fields', () => {
  assert.equal(normalizeTeacherMemoryPage({ ...page(), next_page: 2 }, 'class-1'), null)
  assert.equal(normalizeTeacherMemoryPage({ ...page(), has_more: 'yes' }, 'class-1'), null)
  assert.equal(normalizeTeacherMemoryPage({ ...page([sample()], true), next_page: null }, 'class-1'), null)
  assert.equal(normalizeTeacherMemoryPage(page([{ ...sample(), title: null }]), 'class-1'), null)
  assert.equal(normalizeTeacherMemoryPage(page([{ ...sample(), created_at: null }]), 'class-1'), null)
})
test('teacher notebook uses verified paged records but student histories retain their own path', () => {
  const notebook = readFileSync(new URL('../src/pages/ClassNotebookPage.jsx', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../src/lib/teachingApi.js', import.meta.url), 'utf8')
  assert.match(notebook, /teacherServerHistory[\s\S]*fetchTeacherMemorySummaryPage\(classId\)/)
  assert.match(notebook, /: fetchStudentMemoryIndex\(classId\)/)
  assert.match(notebook, /teacherPages\.classId === classId && teacherPages\.accountId === accountId \? teacherPages\.items : \[\]/)
  assert.match(notebook, /Load older lessons/)
  assert.match(notebook, /Full replay and writing load only after opening this lesson/)
  assert.match(api, /getAuthSession\(\)\?\.userId !== accountId/)
  assert.match(api, /normalizeTeacherMemoryPage\(payload, classId, page, limit\)/)
})

test('student index retains metadata only and supports resume counts', () => {
  const row = { id: 'm', classroom_id: 'c', title: 'Lesson', created_at: '2026-11-18T05:00:00Z',
    started_at: '2026-11-18T04:00:00Z', ended_at: '2026-11-18T05:00:00Z', moment_count: 3,
    snapshot: { strokes: ['private ink'] } }
  const payload = { scope: 'all', results: [row] }
  const data = normalizeStudentMemoryIndex(payload, 'c')
  assert.equal(memoryMomentCount(data[0]), 3)
  assert.equal(data[0].durationSeconds, 3600)
  assert.equal(JSON.stringify(data).includes('private ink'), false)
  assert.equal(data[0].teachingTrace, undefined)
  assert.equal(normalizeStudentMemoryIndex(payload, 'other'), null)
  assert.equal(normalizeStudentMemoryIndex({ ...payload, results: [row, row] }, 'c'), null)
  assert.equal(normalizeStudentMemoryIndex({ ...payload, results: [{ ...row, moment_count: 0 }] }, 'c'), null)
  assert.equal(normalizeStudentMemoryIndex({ ...payload, scope: 'latest', results: [row, { ...row, id: 'x' }, { ...row, id: 'y' }] }, 'c', 'latest'), null)
  assert.equal(memoryMomentCount({ teachingTrace: [{ kind: 'screen' }, { kind: 'whiteboard' }] }), 1)
})

test('teacher notebook fences rapid paging, account changes and revoked membership', () => {
  const notebook = readFileSync(new URL('../src/pages/ClassNotebookPage.jsx', import.meta.url), 'utf8')
  assert.match(notebook, /moreRequestRef\.current !== null/)
  assert.match(notebook, /moreRequestRef\.current = token/)
  assert.match(notebook, /moreRequestRef\.current !== token \|\| historyRequestRef\.current !== requestId/)
  assert.match(notebook, /previous\.accountId !== accountId/)
  assert.match(notebook, /\[401, 403, 404\]\.includes\(result\.status\)/)
  assert.match(notebook, /teacherServerHistory \? teacherPages\.accountId === accountId : studentIndex\.accountId === accountId/)
})


test('student memory metadata shares replay visibility without constructing replay payloads', () => {
  const access = readFileSync(new URL('../backend/teaching/access.py', import.meta.url), 'utf8')
  const views = readFileSync(new URL('../backend/teaching/views.py', import.meta.url), 'utf8')
  const fields = access.slice(access.indexOf('def student_memory_index_fields('), access.indexOf('def _project_saved_memory('))
  assert.match(fields, /count = sum\(1 for _ in _visible_saved_trace\(source, visible\)\)/)
  assert.match(fields, /if not count:\s*return None/)
  assert.doesNotMatch(fields, /source\.get\("(?:annotations|whiteboards)"\)/)
  assert.match(access, /trace = list\(_visible_saved_trace\(source, visible\)\)/)
  const index = views.slice(views.indexOf('def student_memory_index('), views.indexOf('class ClassMemoryListView('))
  assert.match(index, /allowed = batched_saved_memory_resource_ids\(batch, membership\)/)
  assert.match(index, /metadata = student_memory_index_fields\(memory, allowed\)/)
  assert.doesNotMatch(index, /projected_memory_snapshot_for_member/)
})


test('member replay scopes read and bookmark responses to account, route and verification lifetime', async () => {
  const { createInstitutionRequestScope } = await import('../src/lib/institutionRequestScope.js')
  const old = createInstitutionRequestScope(5, 'class:memory')
  const pending = old.beginRead()
  old.invalidate()
  const reopened = createInstitutionRequestScope(5, 'class:memory')
  assert.equal(old.isActive(5, 'class:memory'), false)
  assert.equal(old.isLatestRead(pending), false)
  assert.equal(reopened.isActive(5, 'class:memory'), true)
  assert.equal(reopened.isActive(6, 'class:memory'), false)
  const source = readFileSync(new URL('../src/pages/ClassMemoryPage.jsx', import.meta.url), 'utf8')
  assert.match(source, /key=\{JSON\.stringify\(\[revision, classId, sessionId, props\.audience/)
  assert.match(source, /scopeRef\.current === scope && scope\.isActive\(getAuthRevision\(\), memoryKey\)/)
  assert.match(source, /if \(!isCurrentScope\(scope\)\) return\s*setVerifiedServerMemory/)
  assert.match(source, /scope\.invalidate\(\)\s*unsubscribe\(\)/)
  assert.match(source, /document\.addEventListener\('visibilitychange', recheck\)/)
  assert.match(source, /scopeRef\.current\?\.invalidate\(\)[\s\S]*?setVerifiedServerMemory\(null\)/)
  assert.match(source, /await fetchResourcePreview\(resourceId, \{ refresh: true \}\)\s*if \(!isCurrentScope\(scope\)\) return stale/)
  assert.match(source, /institutionAccessRequiresRecheck\(result.status, \{ includeMissing: false \}\)/)
  assert.match(source, /previewLoader=\{classItem.serverBacked \? previewLoader : undefined\}/)
  const api = readFileSync(new URL('../src/lib/resourcePreviewApi.js', import.meta.url), 'utf8')
  assert.match(api, /status: response.status,\s*notFound: response.status === 404/)
})

test('teacher and student histories show the same optional deadline without carrying ink', () => {
  const lesson = { ...sample(), expires_at: '2026-11-25T05:00:00Z', started_at: '', ended_at: '', moment_count: 1 }
  const teacher = normalizeTeacherMemoryPage(page([lesson]), 'class-1').memories[0]
  const student = normalizeStudentMemoryIndex({ scope: 'all', results: [lesson] }, 'class-1')[0]
  for (const row of [teacher, student]) {
    assert.equal(row.expiresAt, lesson.expires_at)
    assert.equal(row.snapshot, undefined)
  }
})
