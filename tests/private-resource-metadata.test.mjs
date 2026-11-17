import test from 'node:test'
import assert from 'node:assert/strict'

const { normalizeServerResource } = await import('../src/lib/classResourcesApi.js')

test('resource normalization never retains raw bucket object keys from an older server', () => {
  const resource = normalizeServerResource({
    id: 'resource-123',
    classroom_id: 'class-321',
    uploaded_by_id: 'teacher-456',
    asset_id: 'asset-789',
    name: 'Shared worksheet',
    kind: 'pdf',
    visibility: 'class-visible',
    storage_key: 'resource-assets/teacher-456/private-worksheet.pdf',
    download_url: '/api/resources/resource-123/file/',
  })

  assert.equal(resource.storageKey, '')
  assert.equal(resource.storage_key, '')
  assert.equal(resource.downloadUrl, '/api/resources/resource-123/file/')
  assert.equal(resource.assetId, 'asset-789')
  assert.equal(resource.visibility, 'class-visible')
})

test('legacy source storage paths remain unusable on the frontend', () => {
  const resource = normalizeServerResource({
    id: 'resource-legacy',
    name: 'Legacy document',
    kind: 'pdf',
    storage_key: 'legacy-uploads/secret-document.pdf',
    download_url: '',
  })
  assert.equal(resource.storageKey, '')
  assert.equal(resource.storage_key, '')
  assert.equal(resource.downloadUrl, '')
})
