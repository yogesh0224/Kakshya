import test from 'node:test'
import assert from 'node:assert/strict'
import { isAllowedProtectedPdfUrl } from '../src/lib/protectedPdfUrls.js'

test('converted decks use only authorized relative PDF locations', () => {
  const a = '11111111-1111-4111-8111-111111111111'
  const b = '22222222-2222-4222-8222-222222222222'
  const c = '33333333-3333-4333-8333-333333333333'
  const classPdf = '/api/resources/' + a + '/rendered/'
  const institutionPdf = '/api/institutions/' + b + '/memories/' +
    c + '/resources/' + a + '/rendered/'
  assert.equal(isAllowedProtectedPdfUrl(classPdf), true)
  assert.equal(isAllowedProtectedPdfUrl(institutionPdf), true)
  assert.equal(isAllowedProtectedPdfUrl(classPdf + '?other=1'), false)
  assert.equal(isAllowedProtectedPdfUrl(institutionPdf + '#page=1'), false)
})
