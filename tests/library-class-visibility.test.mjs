import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeLibraryAsset } from '../src/lib/libraryAssetsApi.js'

const asset = (links) => ({
  id: 'asset-001',
  original_name: 'lecture.pdf',
  kind: 'pdf',
  class_links: links,
  classes: ['Biology'],
  class_ids: ['class-001'],
})

test('owner-scoped links preserve per-class visibility without exposing file paths', () => {
  const result = normalizeLibraryAsset(asset([
    { class_id: 'class-001', resource_id: 'resource-001',
      class_name: 'Biology', visibility: 'teacher-private',
      storage_key: 'private/should-not-appear.pdf' },
    { class_id: 'class-002', resource_id: 'resource-002',
      class_name: 'History', visibility: 'class-visible' },
    { class_id: 'class-003', resource_id: 'resource-003',
      class_name: 'Chemistry', visibility: 'present-only' },
  ]))
  assert.deepEqual(result.classLinks, [
    { classId: 'class-001', resourceId: 'resource-001',
      className: 'Biology', visibility: 'teacher-private' },
    { classId: 'class-002', resourceId: 'resource-002',
      className: 'History', visibility: 'class-visible' },
    { classId: 'class-003', resourceId: 'resource-003',
      className: 'Chemistry', visibility: 'present-only' },
  ])
  assert.equal(JSON.stringify(result).includes('should-not-appear'), false)
})

test('older servers omit visibility safely without guessing student access', () => {
  const result = normalizeLibraryAsset(asset([
    { class_id: 'class-001', resource_id: 'resource-001', class_name: 'Biology' },
    { class_id: '', resource_id: '', class_name: 'Invalid' },
  ]))
  assert.equal(result.classLinks.length, 1)
  assert.equal(result.classLinks[0].visibility, '')
})

test('Library Manage modal shows visibility using central permission wording', () => {
  const page = readFileSync(new URL('../src/pages/LibraryPage.jsx', import.meta.url), 'utf8')
  assert.match(page, /resourceVisibilityOptions\.find\(\(option\) => option\.value === link\.visibility\)/)
  assert.match(page, /Visibility unavailable/)
  assert.match(page, /Remove from class/)
  assert.match(page, /Delete from Library/)
})

test('unknown and malformed visibility is never represented as a valid permission', () => {
  const result = normalizeLibraryAsset(asset([
    { class_id: 'class-001', resource_id: 'resource-001', visibility: 'public' },
    { class_id: 'class-002', resource_id: 'resource-002', visibility: { label: 'Shared' } },
  ]))
  assert.deepEqual(result.classLinks.map(link => link.visibility), ['', ''])
})
