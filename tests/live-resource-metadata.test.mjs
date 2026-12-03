import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeLiveResourceMetadata } from '../src/lib/liveResourceMetadata.js'

const directory = { id: 'resource', assetId: 'asset', classId: 'class', ownerUserId: 'teacher', kind: 'pdf', total: 1, visibility: 'teacher-private' }

test('late authorized resource listing preserves the preview-confirmed document pagination', () => {
  const preview = { ...directory, total: 2, pageCount: 2 }
  const merged = mergeLiveResourceMetadata(preview, { ...directory, name: 'Updated display name' })
  assert.equal(merged.total, 2)
  assert.equal(merged.pageCount, 2)
  assert.equal(merged.name, 'Updated display name')
  assert.equal(merged.visibility, 'teacher-private')
  assert.equal(mergeLiveResourceMetadata(preview, { ...directory, total: 3, pageCount: 3 }).total, 3)
})

test('changed attachment or authority never inherits old preview pagination', () => {
  const preview = { ...directory, total: 2, pageCount: 2 }
  for (const change of [{ assetId: 'other' }, { classId: 'other' }, { ownerUserId: 'other' }, { kind: 'slides' }, { assetId: '' }, { id: 'other' }]) {
    const merged = mergeLiveResourceMetadata(preview, { ...directory, ...change })
    assert.equal(merged.total, 1)
    assert.equal(merged.pageCount, undefined)
  }
})
