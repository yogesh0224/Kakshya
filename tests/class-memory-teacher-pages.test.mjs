import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeTeacherMemoryPage } from '../src/lib/teacherMemoryPage.js'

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
  assert.match(notebook, /: hydrateClassMemories\(classId\)/)
  assert.match(notebook, /teacherPages\.classId === classId \? teacherPages\.items : \[\]/)
  assert.match(notebook, /Load older lessons/)
  assert.match(notebook, /Full replay and writing load only after opening this lesson/)
  assert.match(api, /getAuthSession\(\)\?\.userId !== accountId/)
  assert.match(api, /normalizeTeacherMemoryPage\(payload, classId, page, limit\)/)
})
